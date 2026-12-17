// Prepares the in-browser score reader experiment (the OMR lab) in .omr-web/.
// Downloads Pyodide, the Python packages, ONNX Runtime Web and homr's models
// (CC BY-SA 4.0, by the homr contributors, https://github.com/liebharc/homr); checks every file against a pinned SHA-256; and builds a
// web copy of the Android reader's Python code (see build-omr-web-python.mjs).
// Nothing here is served publicly: server.mjs only serves it on 127.0.0.1 or a
// private LAN address, like the rest of the prototype.
import {createHash} from 'node:crypto';
import {mkdir,writeFile,readFile,stat} from 'node:fs/promises';
import {inflateRawSync} from 'node:zlib';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildPythonBundle} from './build-omr-web-python.mjs';

const project=join(dirname(fileURLToPath(import.meta.url)),'..');
const out=join(project,'.omr-web');
const PYODIDE='https://cdn.jsdelivr.net/pyodide/v0.28.3/full/';
const NPM='https://cdn.jsdelivr.net/npm/';
const MODELS='https://github.com/liebharc/homr/releases/download/onnx_checkpoints/';

// [saved path, url, sha256 of the downloaded file]
const files=[
  ['vendor/pyodide/pyodide.js',PYODIDE+'pyodide.js','24a458425dcb4ea9836eb5ce26701d18cb769374e2b79247602ba605bf093278'],
  ['vendor/pyodide/pyodide.asm.js',PYODIDE+'pyodide.asm.js','b22e5831eade9ff10e6fe2c811c68688cd91f10154377b4f80debcf5bafa1e56'],
  ['vendor/pyodide/pyodide.asm.wasm',PYODIDE+'pyodide.asm.wasm','5effb6a1a6cc4a1a85bec4622701aa797c031e1de923cbbaf2ad47abdc4ab325'],
  ['vendor/pyodide/python_stdlib.zip',PYODIDE+'python_stdlib.zip','71fee17f88a6260ec8c9c7c063533ee59c021fdc88a1ce76247378d3c4a35f4c'],
  ['vendor/pyodide/pyodide-lock.json',PYODIDE+'pyodide-lock.json','f6e6f42f451f42affbbcddb00e8c9a3278dcbf399f57aab9f3f568839a7ff4a6'],
  ['vendor/pyodide/musicxml-1.4-py3-none-any.whl','https://files.pythonhosted.org/packages/50/35/1e0f741f6484815a8ce28f7d1268b48ab33d954e596b8e292493c6e0f539/musicxml-1.4-py3-none-any.whl','d055293ba6aeee2714e2c1ae21f0a5fb18e01109a15d3605ac5222b4cea48803'],
  ['vendor/ort/ort.wasm.min.mjs',NPM+'onnxruntime-web@1.23.2/dist/ort.wasm.min.mjs','69751720f611e37d1ce2fa3c6ebaa80f949014752636c5f8887a63d40feadcc7'],
  ['vendor/ort/ort.webgpu.min.mjs',NPM+'onnxruntime-web@1.23.2/dist/ort.webgpu.min.mjs','8ae8f1340dd86f8aaa5acc0fd5ec2f42ae874ffd7c9cd804281b73fd177c9864'],
  ['vendor/ort/ort-wasm-simd-threaded.asyncify.mjs',NPM+'onnxruntime-web@1.23.2/dist/ort-wasm-simd-threaded.asyncify.mjs','249b4dc791f081d33bd11760bfd669fe85f97289e679bbeb291b874272125dff'],
  ['vendor/ort/ort-wasm-simd-threaded.asyncify.wasm',NPM+'onnxruntime-web@1.23.2/dist/ort-wasm-simd-threaded.asyncify.wasm','babec0bbddb6d3082623b99b7e1391b75e0729bcca076ff8424d7753af97fada'],
  ['vendor/ort/ort-wasm-simd-threaded.mjs',NPM+'onnxruntime-web@1.23.2/dist/ort-wasm-simd-threaded.mjs','90a557d15c02bac4504d95b67f431d8594635ed2a0a62a7f2cd83d090ff91d3e'],
  ['vendor/ort/ort-wasm-simd-threaded.wasm',NPM+'onnxruntime-web@1.23.2/dist/ort-wasm-simd-threaded.wasm','45eaee27761ad883742a8d4b8fce1538d60ce43b51adf1726fafccc59b8c1a15'],
];
// [saved name, published archive, SHA-256 GitHub lists for it]. The encoder and decoder must be the same version.
const T='pytorch_model_396-f6feedb42ff90087d898b0941a55d040fa6b2903',S='segnet_308-3296ccd40960f90ca6ab9c035cca945675d30a0f';
const models=[
  ['segnet_308_fp16',`${S}_fp16`,'8d05a37fe76829673bc9def0a7caf168e5860aa4d1a8f7ac1b6123aa69fe3d82'],
  ['segnet_308',S,'1d4277354a8397a6830ef1279232e6d989c2d254b7451525e53ff3d3754b1f70'],
  ['encoder_396_fp16',`encoder_${T}_fp16`,'8101368dfea57aafb4979cd7480aa5425164896e99c8eca31ab0a4235a8f1a4f'],
  ['encoder_396',`encoder_${T}`,'9d9bc44da68c1180c85173d739edb2d703d90c0dbbdfadc9ebf6636685a5489b'],
  ['decoder_396',`decoder_${T}`,'0a2f023e1ecf41f5f969f2ed4ef80c050ce29a4996c6655056cf36c6104677e8'],
];
const PYODIDE_WHEELS=['numpy','opencv-python','typing-extensions'];

const sha=data=>createHash('sha256').update(data).digest('hex');
async function exists(path){try{await stat(path);return true;}catch{return false;}}
async function fetchChecked(url,expected,label){
  const response=await fetch(url,{redirect:'follow'});
  if(!response.ok)throw new Error(`${label}: download failed (${response.status}).`);
  const data=Buffer.from(await response.arrayBuffer()),hash=sha(data);
  if(expected&&hash!==expected)throw new Error(`${label}: checksum mismatch (got ${hash}).`);
  if(!expected)console.log(`  ${label} sha256 ${hash}`);
  return data;
}
async function save(rel,data){const path=join(out,rel);await mkdir(dirname(path),{recursive:true});await writeFile(path,data);}

// Minimal reader for the single-file, deflate-compressed model archives.
function unzipSingle(zip){
  const eocd=zip.lastIndexOf(Buffer.from([0x50,0x4b,0x05,0x06]));
  if(eocd<0)throw new Error('Not a zip archive.');
  const cd=zip.readUInt32LE(eocd+16),entries=[];let at=cd;
  for(let i=0,n=zip.readUInt16LE(eocd+10);i<n;i++){
    const method=zip.readUInt16LE(at+10),packed=zip.readUInt32LE(at+20),size=zip.readUInt32LE(at+24),nameLen=zip.readUInt16LE(at+28),extra=zip.readUInt16LE(at+30),comment=zip.readUInt16LE(at+32),local=zip.readUInt32LE(at+42);
    const name=zip.toString('utf8',at+46,at+46+nameLen);at+=46+nameLen+extra+comment;
    if(name.endsWith('/'))continue;
    const start=local+30+zip.readUInt16LE(local+26)+zip.readUInt16LE(local+28),raw=zip.subarray(start,start+packed);
    const data=method===0?raw:method===8?inflateRawSync(raw):null;
    if(!data||data.length!==size)throw new Error(`Could not extract ${name}.`);
    entries.push({name,data});
  }
  return entries;
}

console.log('Preparing the in-browser score reader in .omr-web/');
for(const [rel,url,hash] of files){
  if(await exists(join(out,rel)))continue;
  const data=await fetchChecked(url,hash,rel);
  await save(rel,data);
}
const lock=JSON.parse(await readFile(join(out,'vendor/pyodide/pyodide-lock.json'),'utf8'));
for(const name of PYODIDE_WHEELS){
  const pkg=lock.packages[name];if(!pkg)throw new Error(`Pyodide has no ${name} package.`);
  const rel=`vendor/pyodide/${pkg.file_name}`;
  if(!await exists(join(out,rel)))await save(rel,await fetchChecked(PYODIDE+pkg.file_name,pkg.sha256,pkg.file_name));
}
for(const [name,archive,hash] of models){
  const rel=join('models',`${name}.onnx`);if(await exists(join(out,rel)))continue;
  console.log(`  downloading ${name}`);
  const model=unzipSingle(await fetchChecked(`${MODELS}${archive}.zip`,hash,name)).find(entry=>entry.name.endsWith('.onnx'));
  if(!model)throw new Error(`${archive}.zip has no .onnx file.`);
  await save(rel,model.data);
}
await buildPythonBundle(project,join(out,'py-bundle.json'));
console.log('Done. Start Solfa Studio and open /omr-lab/ to try reading a score in the browser.');
