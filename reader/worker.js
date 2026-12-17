// Browser score reader (experiment). Python (Pyodide) runs the Android reader's code;
// homr's three models run in ONNX Runtime Web: finding and looking at the staffs on the
// graphics chip (WebGPU) when there is one, everything else on the processor, with several
// cores when the page is cross-origin isolated. The photo never leaves this worker.
'use strict';
const base=new URL('./',self.location.href);
const at=path=>new URL(path,base).href;
const now=()=>performance.now();
const post=(type,data={})=>self.postMessage({type,...data});
let pyodide,ort,segnet,encoder,decoder,omr,loading;
const setup={gpu:false,threads:1,strict:false}; // strict: never quietly fetch the large processor models instead
let run=null; // per-transcription counters

// ONNX Runtime reserves 4 GB of shared memory, its declared maximum. iPhones refuse that
// ("RangeError: Out of memory"), so cap the reservation; the decoder uses far less.
// Every engine's memory is also tracked, so the page can show what a phone has to find.
const ORT_MAX_PAGES=16384; // 1 GB
const memories={};let loadingEngine='';
const NativeMemory=WebAssembly.Memory;
WebAssembly.Memory=function(options){
  const reserve=maximum=>new NativeMemory({...options,maximum});
  let memory;
  if(options.shared&&options.maximum>ORT_MAX_PAGES){
    for(let pages=ORT_MAX_PAGES;!memory;pages/=2){try{memory=reserve(pages);}catch(error){if(pages<=4096)throw error;post('log',{line:`This device refused ${pages/16} MB; trying ${pages/32} MB.`});}}
  }else memory=new NativeMemory(options);
  if(loadingEngine&&options.maximum>1)memories[loadingEngine]=memory;
  return memory;
};
WebAssembly.Memory.prototype=NativeMemory.prototype;
const megabytes=memory=>Math.round(memory.buffer.byteLength/1048576);
const memoryUse=()=>Object.fromEntries(Object.entries(memories).map(([name,memory])=>[name,megabytes(memory)]));

async function fetchBytes(path,label){
  const response=await fetch(at(path));
  if(!response.ok)throw new Error(`Could not load ${label} (${response.status}).`);
  const total=Number(response.headers.get('Content-Length'))||0,reader=response.body.getReader(),parts=[];let received=0;
  for(;;){const {done,value}=await reader.read();if(done)break;parts.push(value);received+=value.length;post('download',{label,received,total});}
  const bytes=new Uint8Array(received);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
  return bytes;
}

// Compact (fp16) models for the graphics chip, full ones for the processor.
const SEGNET='models/segnet_308',ENCODER='models/encoder_396',DECODER='models/decoder_396.onnx';
async function openModel(path,label){
  if(setup.gpu)try{
    const session=await ort.InferenceSession.create(await fetchBytes(`${path}_fp16.onnx`,label),{executionProviders:['webgpu'],graphOptimizationLevel:'all'});
    return {session,fp16:true};
  }catch(error){
    if(setup.strict)throw Object.assign(new Error(`${label}: ${error?.message||error}`),{code:'gpu'});
    post('log',{line:`${label} could not use the graphics chip: ${error?.message||error}`});
  }
  return {session:await ort.InferenceSession.create(await fetchBytes(`${path}.onnx`,label),{executionProviders:['wasm'],graphOptimizationLevel:'all'}),fp16:false};
}
async function findGpu(){
  try{
    const adapter=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});
    if(!adapter){post('log',{line:'No graphics chip access in this browser.'});return false;}
    post('log',{line:`Graphics: ${adapter.info?.vendor||''} ${adapter.info?.architecture||''}, half precision: ${adapter.features.has('shader-f16')}`});
    return adapter.features.has('shader-f16');
  }catch(error){post('log',{line:`Graphics check failed: ${error?.message||error}`});return false;}
}
async function load({processorOnly,strict}){
  setup.strict=Boolean(strict);
  const timings={};let t=now();
  // The models go first, while the most memory is free.
  post('stage',{text:'Loading the note models'});
  setup.gpu=!processorOnly&&await findGpu();
  setup.threads=self.crossOriginIsolated?Math.min(4,navigator.hardwareConcurrency||1):1;
  loadingEngine='Models';
  ort=await import(at(setup.gpu?'vendor/ort/ort.webgpu.min.mjs':'vendor/ort/ort.wasm.min.mjs'));
  ort.env.wasm.numThreads=setup.threads;ort.env.wasm.proxy=false;ort.env.wasm.wasmPaths=at('vendor/ort/');
  decoder=await ort.InferenceSession.create(await fetchBytes(DECODER,'note model'),{executionProviders:['wasm'],graphOptimizationLevel:'all'});
  segnet=await openModel(SEGNET,'Staff finder');encoder=await openModel(ENCODER,'Staff reader');
  timings.models=now()-t;t=now();

  post('stage',{text:'Starting Python'});loadingEngine='Python';
  importScripts(at('vendor/pyodide/pyodide.js'));
  pyodide=await self.loadPyodide({indexURL:at('vendor/pyodide/'),stdout:line=>post('log',{line}),stderr:line=>post('log',{line})});
  post('stage',{text:'Loading NumPy and OpenCV'});
  await pyodide.loadPackage(['numpy','opencv-python','typing-extensions'],{messageCallback:()=>{}});
  pyodide.unpackArchive(await fetchBytes('vendor/pyodide/musicxml-1.4-py3-none-any.whl','musicxml'),'wheel');
  const bundle=await (await fetch(at('py-bundle.json'))).json(),root='/home/pyodide/omr';
  for(const [name,text] of Object.entries(bundle)){const path=`${root}/${name}`;pyodide.FS.mkdirTree(path.slice(0,path.lastIndexOf('/')));pyodide.FS.writeFile(path,text);}
  pyodide.runPython(`import sys\nsys.path.insert(0, ${JSON.stringify(root)})`);
  omr=pyodide.pyimport('omr_web');omr.configure('/home/pyodide/data');
  timings.python=now()-t;t=now();

  loadingEngine='';
  post('loaded',{timings,memory:memoryUse(),mode:mode()});
}
const mode=()=>`${segnet.fp16&&encoder.fp16?'graphics chip':segnet.fp16||encoder.fp16?'part graphics chip':'processor'} + ${setup.threads} core${setup.threads>1?'s':''}`;

// Half-precision conversion: not every browser has Float16Array yet.
const f32=new Float32Array(1),u32=new Uint32Array(f32.buffer);
function toHalf(value){
  f32[0]=value;const x=u32[0],sign=(x>>>16)&0x8000,exponent=((x>>>23)&255)-112,fraction=x&0x7fffff;
  if(exponent>=31)return sign|0x7c00;
  if(exponent<=0)return exponent<-10?sign:sign|((fraction|0x800000)>>(14-exponent));
  return sign|(exponent<<10)|(fraction>>13);
}
function fromHalf(h){
  const exponent=(h>>10)&31,fraction=h&1023,sign=h&0x8000?-1:1;
  return exponent===0?sign*fraction*2**-24:exponent===31?(fraction?NaN:sign*Infinity):sign*(1+fraction/1024)*2**(exponent-15);
}
const HALF=new Float32Array(65536);for(let i=0;i<65536;i++)HALF[i]=fromHalf(i);
const bits=data=>new Uint16Array(data.buffer,data.byteOffset,data.length);
async function runModel({session,fp16},data,dims){
  const input=fp16?new ort.Tensor('float16',Uint16Array.from(data,toHalf),dims):new ort.Tensor('float32',data,dims);
  const {output}=await session.run({input}),raw=output.data;
  const result=fp16?Float32Array.from(bits(raw),h=>HALF[h]):Float32Array.from(raw);
  output.dispose?.();return {data:result,dims:output.dims};
}

// Called from Python (omr_web_bridge.run_segnet) for each 320×320 tile.
self.omrSegnet=async(data,height,width)=>{
  const t=now(),{data:scores,dims}=await runModel(segnet,data,[1,3,height,width]);
  // The best of the six classes for every pixel.
  const size=height*width,labels=new Int32Array(size);
  for(let i=0;i<size;i++){let best=0;for(let c=1;c<dims[1];c++)if(scores[c*size+i]>scores[best*size+i])best=c;labels[i]=best;}
  run.tiles++;run.segnetMs+=now()-t;post('tile',{count:run.tiles,ms:now()-t});
  return labels;
};

// Called from Python (omr_web_bridge.run_tromr) for each staff. Port of Staff2Score.java.
const LAYERS=32,HEADS=8,HEAD_DIM=64;
const int64=value=>new ort.Tensor('int64',BigInt64Array.of(BigInt(value)),[1,1]);
self.omrTromr=async(data,height,width,maxLen)=>{
  const t0=now(),{data:contextData}=await runModel(encoder,data,[1,1,height,width]);
  const encoderMs=now()-t0,t1=now();
  const context=new ort.Tensor('float32',contextData,[1,contextData.length/512,512]),restContext=new ort.Tensor('float32',contextData.slice(0,512),[1,1,512]);
  let cache=Array.from({length:LAYERS},()=>new ort.Tensor('float32',new Float32Array(0),[1,HEADS,0,HEAD_DIM]));
  const tokens=new Int32Array(6*maxLen);
  let rhythm=1,pitch=0,lift=0,articulation=0,slur=0,steps=0;
  for(let step=0;step<maxLen;step++){
    const feeds={context:step===0?context:restContext,lifts:int64(lift),pitchs:int64(pitch),rhythms:int64(rhythm),articulations:int64(articulation),slurs:int64(slur),cache_len:new ort.Tensor('int64',BigInt64Array.of(BigInt(step)),[1])};
    cache.forEach((tensor,i)=>{feeds[`cache_in${i}`]=tensor;});
    const result=await decoder.run(feeds);
    const value=name=>{const scores=result[name].data;let best=0;for(let i=1;i<scores.length;i++)if(scores[i]>scores[best])best=i;return best;};
    rhythm=value('out_rhythms');lift=value('out_lifts');pitch=value('out_pitchs');articulation=value('out_articulations');slur=value('out_slurs');
    const position=value('out_positions');
    // +1 so an unwritten slot (0) marks the end, exactly like the Java version.
    tokens[step]=rhythm+1;tokens[maxLen+step]=lift+1;tokens[2*maxLen+step]=pitch+1;tokens[3*maxLen+step]=articulation+1;tokens[4*maxLen+step]=position+1;tokens[5*maxLen+step]=slur+1;
    steps=step+1;
    cache.forEach(tensor=>tensor.dispose?.());
    if(rhythm===2)break;
    cache=Array.from({length:LAYERS},(_,i)=>result[`cache_out${i}`]);
  }
  run.staffs.push({encoderMs,decoderMs:now()-t1,steps});
  post('staff',{index:run.staffs.length,encoderMs,decoderMs:now()-t1,steps});
  return tokens;
};

async function transcribe(bytes,name){
  run={tiles:0,segnetMs:0,staffs:[]};
  const t=now(),ext=/\.png$/i.test(name)?'png':'jpg',path=`/home/pyodide/data/score.${ext}`;
  pyodide.FS.writeFile(path,bytes);
  try{
    post('stage',{text:'Reading the score'});
    const musicXml=await omr.transcribe(path);
    post('done',{musicXml,totalMs:now()-t,tiles:run.tiles,segnetMs:run.segnetMs,staffs:run.staffs,memory:memoryUse(),mode:mode()});
  }finally{try{pyodide.FS.unlink(path);}catch{}}
}

self.onmessage=async({data})=>{
  try{
    if(data.type==='load'){loading||=load(data);await loading;}
    else if(data.type==='transcribe'){if(!loading)throw new Error('Load the reader first.');await loading;await transcribe(new Uint8Array(data.bytes),data.name);}
  }catch(error){
    if(data.type==='load')loading=null;
    post('error',{message:String(error?.message||error).slice(-3000),code:error?.code,memory:memoryUse()});
  }
};
