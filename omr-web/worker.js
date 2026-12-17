// Browser score reader (experiment). A classic worker because LiteRT.js loads its
// wasm glue with importScripts. Python (Pyodide) runs the Android reader's code;
// the three models run in LiteRT.js (segmentation, encoder) and ONNX Runtime Web
// (decoder). The photo never leaves this worker.
'use strict';
const base=new URL('./',self.location.href);
const at=path=>new URL(path,base).href;
const now=()=>performance.now();
const post=(type,data={})=>self.postMessage({type,...data});
let pyodide,litert,ort,segnet,encoder,decoder,omr,loading;
let run=null; // per-transcription counters

async function fetchBytes(path,label){
  const response=await fetch(at(path));
  if(!response.ok)throw new Error(`Could not load ${label} (${response.status}).`);
  const total=Number(response.headers.get('Content-Length'))||0,reader=response.body.getReader(),parts=[];let received=0;
  for(;;){const {done,value}=await reader.read();if(done)break;parts.push(value);received+=value.length;post('download',{label,received,total});}
  const bytes=new Uint8Array(received);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
  return bytes;
}

async function load(){
  const timings={};let t=now();
  post('stage',{text:'Starting Python'});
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

  post('stage',{text:'Loading model runtimes'});
  litert=await import(at('vendor/litert/index.js'));
  await litert.loadLiteRt(at('vendor/litert/'));
  ort=await import(at('vendor/ort/ort.wasm.min.mjs'));
  ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;ort.env.wasm.wasmPaths=at('vendor/ort/');
  timings.runtimes=now()-t;t=now();

  post('stage',{text:'Loading the three models'});
  const segnetBytes=await fetchBytes('models/segnet_308_int8.tflite','segmentation model');
  segnet=await litert.loadAndCompile(segnetBytes,{accelerator:'wasm'});
  const encoderBytes=await fetchBytes('models/encoder_414_int8.tflite','encoder model');
  encoder=await litert.loadAndCompile(encoderBytes,{accelerator:'wasm'});
  const decoderBytes=await fetchBytes('models/decoder_414_int8.onnx','decoder model');
  decoder=await ort.InferenceSession.create(decoderBytes,{executionProviders:['wasm'],graphOptimizationLevel:'all'});
  timings.models=now()-t;
  const shapes={segnetIn:segnet.getInputDetails().map(d=>[...d.shape]),segnetOut:segnet.getOutputDetails().map(d=>[d.dtype,...d.shape]),encoderIn:encoder.getInputDetails().map(d=>[...d.shape]),encoderOut:encoder.getOutputDetails().map(d=>[...d.shape]),decoderIn:decoder.inputNames.length};
  post('loaded',{timings,shapes,heapMb:heapMb()});
}
const heapMb=()=>Math.round((pyodide?._module?.HEAP8?.length||0)/1048576);

async function readTensor(tensor){
  const local=tensor.accelerator==='wasm'?tensor:await tensor.moveTo('wasm');
  const data=local.toTypedArray().slice();
  if(local!==tensor)local.delete();tensor.delete();
  return data;
}

// Called from Python (omr_web_bridge.run_segnet) for each 320×320 tile.
self.omrSegnet=async(data,height,width)=>{
  const t=now(),input=new litert.Tensor(data,[1,3,height,width]);
  const [output]=await segnet.run([input]);input.delete();
  const raw=await readTensor(output);
  const labels=raw instanceof Int32Array?raw:Int32Array.from(raw,Number);
  run.tiles++;run.segnetMs+=now()-t;post('tile',{count:run.tiles,ms:now()-t});
  return labels;
};

// Called from Python (omr_web_bridge.run_tromr) for each staff. Port of Staff2Score.java.
const LAYERS=32,HEADS=8,HEAD_DIM=64;
const int64=value=>new ort.Tensor('int64',BigInt64Array.of(BigInt(value)),[1,1]);
self.omrTromr=async(data,height,width,maxLen)=>{
  const t0=now(),input=new litert.Tensor(data,[1,1,height,width]);
  const [output]=await encoder.run([input]);input.delete();
  const contextData=Float32Array.from(await readTensor(output));
  const encoderMs=now()-t0,t1=now();
  const context=new ort.Tensor('float32',contextData,[1,contextData.length/512,512]),emptyContext=new ort.Tensor('float32',new Float32Array(0),[1,0,512]);
  let cache=Array.from({length:LAYERS},()=>new ort.Tensor('float32',new Float32Array(0),[1,HEADS,0,HEAD_DIM]));
  const tokens=new Int32Array(6*maxLen);
  let rhythm=1,pitch=0,lift=0,articulation=0,slur=0,steps=0;
  for(let step=0;step<maxLen;step++){
    const feeds={context:step===0?context:emptyContext,lifts:int64(lift),pitchs:int64(pitch),rhythms:int64(rhythm),articulations:int64(articulation),slurs:int64(slur),cache_len:new ort.Tensor('int64',BigInt64Array.of(BigInt(step)),[1])};
    cache.forEach((tensor,i)=>{feeds[`cache_in${i}`]=tensor;});
    const result=await decoder.run(feeds);
    const value=name=>Number(result[name].data[0]);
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
  post('staff',{index:run.staffs.length,encoderMs,decoderMs:now()-t1,steps,heapMb:heapMb()});
  return tokens;
};

async function transcribe(bytes,name){
  run={tiles:0,segnetMs:0,staffs:[]};
  const t=now(),ext=/\.png$/i.test(name)?'png':'jpg',path=`/home/pyodide/data/score.${ext}`;
  pyodide.FS.writeFile(path,bytes);
  try{
    post('stage',{text:'Reading the score'});
    const musicXml=await omr.transcribe(path);
    post('done',{musicXml,totalMs:now()-t,tiles:run.tiles,segnetMs:run.segnetMs,staffs:run.staffs,heapMb:heapMb()});
  }finally{try{pyodide.FS.unlink(path);}catch{}}
}

self.onmessage=async({data})=>{
  try{
    if(data.type==='load'){loading||=load();await loading;}
    else if(data.type==='transcribe'){if(!loading)throw new Error('Load the reader first.');await loading;await transcribe(new Uint8Array(data.bytes),data.name);}
  }catch(error){
    if(data.type==='load')loading=null;
    post('error',{message:String(error?.message||error).slice(-3000)});
  }
};
