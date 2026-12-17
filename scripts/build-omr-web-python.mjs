// Builds a browser copy of the Android score reader's Python code for Pyodide.
// The Android code is the source of truth; this only makes the calls that reach a
// model asynchronous so Python can wait for LiteRT.js / ONNX Runtime Web in the
// browser, and adds a "web" platform next to "android". Every patch must match
// exactly once, so a change upstream fails the build instead of silently breaking.
import {readdir,readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname,join,relative,sep} from 'node:path';

const asyncDef=(name)=>[`def ${name}(`,`async def ${name}(`];
const PATCHES={
  'homr/main.py':[
    asyncDef('get_predictions'),['    result = extract(','    result = await extract('],
    asyncDef('load_and_preprocess_predictions'),['    predictions = get_predictions(','    predictions = await get_predictions('],
    asyncDef('detect_staffs_in_image'),['    predictions, debug = load_and_preprocess_predictions(','    predictions, debug = await load_and_preprocess_predictions('],
    asyncDef('process_image'),['multi_staffs, image, debug = detect_staffs_in_image(','multi_staffs, image, debug = await detect_staffs_in_image('],['        result_staffs = parse_staffs(','        result_staffs = await parse_staffs('],
    ['def homr(path, output_path):','async def homr(path, output_path):'],['    out_path = process_image(','    out_path = await process_image('],
  ],
  'homr/staff_parsing.py':[
    asyncDef('parse_staff_image'),['    result = parse_staff_tromr(','    result = await parse_staff_tromr('],
    asyncDef('parse_staffs'),['result_staff = parse_staff_image(','result_staff = await parse_staff_image('],
  ],
  'homr/staff_parsing_tromr.py':[
    asyncDef('parse_staff_tromr'),['    return predict_best(','    return await predict_best('],
    asyncDef('predict_best'),['    result = inference.predict(org_image)','    result = await inference.predict(org_image)'],
  ],
  'homr/transformer/staff2score.py':[
    ['    def predict(self, image: NDArray)','    async def predict(self, image: NDArray)'],['        out = self.model.run(x)','        out = await self.model.run(x)'],
  ],
  'homr/segmentation/inference_segnet.py':[
    ['platform = "android"','platform = "web"'],
    ['else:\n    from homr.inference_engine.tflite_model import TensorFlowModel',
     'elif platform == "web":\n    from omr_web_bridge import run_segnet\nelse:\n    from homr.inference_engine.tflite_model import TensorFlowModel'],
    ['        else:\n            self.segnet = TensorFlowModel(segnet_path_tflite)',
     '        elif platform == "web":\n            self.segnet = "web"\n        else:\n            self.segnet = TensorFlowModel(segnet_path_tflite)'],
    ['    def run(self, image) -> NDArray:\n','    async def run(self, image) -> NDArray:\n        if platform == "web":\n            return await run_segnet(image)\n'],
    asyncDef('inference'),['            output = segnet.run(hop)','            output = await segnet.run(hop)'],
    asyncDef('extract'),['staff, symbols, stems_rests, notehead, clefs_keys = inference(','staff, symbols, stems_rests, notehead, clefs_keys = await inference('],
  ],
  'homr/transformer/tromr.py':[
    ['platform = "android"','platform = "web"'],
    ['else:\n    from homr.transformer.decoder_inference import get_decoder',
     'elif platform == "web":\n    from omr_web_bridge import run_tromr\nelse:\n    from homr.transformer.decoder_inference import get_decoder'],
    ['        else:\n            model = TromrDesktop(config=config)',
     '        elif platform == "web":\n            model = TromrWeb(config=config)\n        else:\n            model = TromrDesktop(config=config)'],
  ],
};
// Appended to tromr.py: the Android wrapper with the Java model swapped for the browser bridge.
const TROMR_WEB=`

class TromrWeb(TromrAndroid):
    """TromrAndroid with Staff2Score.java replaced by the browser bridge (same token layout)."""

    def __init__(self, config: Config):
        self.config = config
        self.num_threads = appdata.threads
        self.inv_rhythm_vocab = {v: k for k, v in config.rhythm_vocab.items()}
        self.inv_pitch_vocab = {v: k for k, v in config.pitch_vocab.items()}
        self.inv_lift_vocab = {v: k for k, v in config.lift_vocab.items()}
        self.inv_articulation_vocab = {v: k for k, v in config.articulation_vocab.items()}
        self.inv_position_vocab = {v: k for k, v in config.position_vocab.items()}
        self.inv_slur_vocab = {v: k for k, v in config.slur_vocab.items()}
        self.model = None

    async def run(self, image: NDArray):
        tokens = await run_tromr(image, self.config.max_seq_len)
        symbols: list[EncodedSymbol] = []
        for i in range(self.config.max_seq_len):
            rhythm = tokens[0][i] - 1
            if rhythm in (-1, self.config.eos_token):
                break
            symbols.append(EncodedSymbol(
                rhythm=detokenize_single(rhythm, self.inv_rhythm_vocab),
                lift=detokenize_single(tokens[1][i] - 1, self.inv_lift_vocab),
                pitch=detokenize_single(tokens[2][i] - 1, self.inv_pitch_vocab),
                articulation=detokenize_single(tokens[3][i] - 1, self.inv_articulation_vocab),
                position=detokenize_single(tokens[4][i] - 1, self.inv_position_vocab),
                slur=detokenize_single(tokens[5][i] - 1, self.inv_slur_vocab),
                coordinates=None,
            ))
        return symbols

    def unload_model(self):
        pass
`;
// Python side of the bridge. The worker defines omrSegnet / omrTromr on its global scope.
const BRIDGE=`"""Connects the reader to the browser's model runtimes (defined in omr-web/worker.js)."""
import js
import numpy as np


def _to_js(array):
    array = np.ascontiguousarray(array, dtype=np.float32)
    buffer = js.Float32Array.new(array.size)
    buffer.assign(array.ravel())
    return buffer


async def run_segnet(image):
    height, width = image.shape[2], image.shape[3]
    result = await js.omrSegnet(_to_js(image), height, width)
    return np.frombuffer(result.to_bytes(), dtype=np.int32).astype(np.int64).reshape((1, height, width))


async def run_tromr(image, max_seq_len):
    result = await js.omrTromr(_to_js(image), image.shape[2], image.shape[3], max_seq_len)
    return np.frombuffer(result.to_bytes(), dtype=np.int32).astype(np.int64).reshape((6, max_seq_len))
`;
const ENTRY=`"""Browser entry point for the score reader."""
import os
import globals


def configure(root):
    globals.APP_STORAGE = os.path.join(root, "homr")
    globals.MODEL_STORAGE = os.path.join(globals.APP_STORAGE, "models")
    globals.IMAGE_PATH = os.path.join(globals.APP_STORAGE, "images")
    globals.XML_PATH = os.path.join(globals.APP_STORAGE, "musicxml")
    for path in (globals.MODEL_STORAGE, globals.IMAGE_PATH, globals.XML_PATH):
        os.makedirs(path, exist_ok=True)


async def transcribe(image_path):
    from homr.main import homr

    output_path = image_path + ".musicxml"
    try:
        await homr(image_path, output_path)
        with open(output_path, encoding="utf-8") as result:
            return result.read()
    finally:
        if os.path.exists(output_path):
            os.remove(output_path)
`;
// download_utils imports requests at module level; the browser never downloads through Python.
const REQUESTS_STUB=`def get(*args, **kwargs):
    raise RuntimeError("Downloads are handled by the browser, not Python.")
`;

async function walk(dir){
  const found=[];
  for(const entry of await readdir(dir,{withFileTypes:true})){
    const path=join(dir,entry.name);
    if(entry.isDirectory()){if(entry.name!=='__pycache__')found.push(...await walk(path));}
    else if(/\.(py|json)$/.test(entry.name))found.push(path);
  }
  return found;
}
function patch(name,text,edits){
  for(const [from,to] of edits){
    const count=text.split(from).length-1;
    if(count!==1)throw new Error(`${name}: expected one match for ${JSON.stringify(from.slice(0,60))}, found ${count}. The Android reader changed; update build-omr-web-python.mjs.`);
    text=text.replace(from,()=>to);
  }
  return text;
}
export async function buildPythonBundle(project,target){
  const source=join(project,'android','app','src','main','python'),bundle={};
  for(const path of await walk(source)){
    const name=relative(source,path).split(sep).join('/');
    if(name==='solfa_omr.py')continue;
    let text=(await readFile(path,'utf8')).replace(/\r\n/g,'\n');
    if(PATCHES[name])text=patch(name,text,PATCHES[name]);
    if(name==='homr/transformer/tromr.py')text+=TROMR_WEB;
    bundle[name]=text;
  }
  const missing=Object.keys(PATCHES).filter(name=>!bundle[name]);
  if(missing.length)throw new Error(`Missing reader files: ${missing.join(', ')}`);
  Object.assign(bundle,{'omr_web_bridge.py':BRIDGE,'omr_web.py':ENTRY,'requests.py':REQUESTS_STUB});
  await mkdir(dirname(target),{recursive:true});
  await writeFile(target,JSON.stringify(bundle));
  console.log(`  built ${Object.keys(bundle).length} Python files for the browser`);
  return bundle;
}
