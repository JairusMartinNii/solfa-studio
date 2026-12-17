// Prepares the in-browser score reader experiment (the OMR lab) in .omr-web/.
// Downloads Pyodide, the Python packages, LiteRT.js, ONNX Runtime Web and the
// Andromr v1.0 models; checks every file against a pinned SHA-256; and builds a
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
const MODELS='https://github.com/aicelen/Andromr/releases/download/v1.0/';

// [saved path, url, sha256 of the downloaded file]
const files=[
  ['vendor/pyodide/pyodide.js',PYODIDE+'pyodide.js','24a458425dcb4ea9836eb5ce26701d18cb769374e2b79247602ba605bf093278'],
  ['vendor/pyodide/pyodide.asm.js',PYODIDE+'pyodide.asm.js','b22e5831eade9ff10e6fe2c811c68688cd91f10154377b4f80debcf5bafa1e56'],
  ['vendor/pyodide/pyodide.asm.wasm',PYODIDE+'pyodide.asm.wasm','5effb6a1a6cc4a1a85bec4622701aa797c031e1de923cbbaf2ad47abdc4ab325'],
  ['vendor/pyodide/python_stdlib.zip',PYODIDE+'python_stdlib.zip','71fee17f88a6260ec8c9c7c063533ee59c021fdc88a1ce76247378d3c4a35f4c'],
  ['vendor/pyodide/pyodide-lock.json',PYODIDE+'pyodide-lock.json','f6e6f42f451f42affbbcddb00e8c9a3278dcbf399f57aab9f3f568839a7ff4a6'],
  ['vendor/pyodide/musicxml-1.4-py3-none-any.whl','https://files.pythonhosted.org/packages/50/35/1e0f741f6484815a8ce28f7d1268b48ab33d954e596b8e292493c6e0f539/musicxml-1.4-py3-none-any.whl','d055293ba6aeee2714e2c1ae21f0a5fb18e01109a15d3605ac5222b4cea48803'],
  ['vendor/litert/index.js',NPM+'@litertjs/core@2.6.0/dist/index.js','97c795831e67310055fa4c10d3d27e2756cf9b204d1f53852d2a1296b09f0971'],
  ['vendor/litert/wasm-utils.js',NPM+'@litertjs/wasm-utils@2.6.0/dist/index.js','e0e20bc28ab001ac732cf40d15b6eebd24fb0deaeb95eeba5100f51eebf015f2'],
  ['vendor/litert/litert_wasm_internal.js',NPM+'@litertjs/core@2.6.0/wasm/litert_wasm_internal.js','43bc8c66b43e04630337c90edcea16b133a9f543d008e496a1550d3a229bc9ac'],
  ['vendor/litert/litert_wasm_internal.wasm',NPM+'@litertjs/core@2.6.0/wasm/litert_wasm_internal.wasm','13db768de5c7a087517e46a0172c81102a7983bd159e6e47b0a0b933bae60014'],
  ['vendor/litert/litert_wasm_compat_internal.js',NPM+'@litertjs/core@2.6.0/wasm/litert_wasm_compat_internal.js','cffb7bebb9411e2160d711ccff00c3921b0031a66a692f58c25ce8204b7ec541'],
  ['vendor/litert/litert_wasm_compat_internal.wasm',NPM+'@litertjs/core@2.6.0/wasm/litert_wasm_compat_internal.wasm','4190033238e53ec86b832bad4649851ad111025c226c1688cfae20e1f8fe8926'],
  ['vendor/ort/ort.wasm.min.mjs',NPM+'onnxruntime-web@1.23.2/dist/ort.wasm.min.mjs','69751720f611e37d1ce2fa3c6ebaa80f949014752636c5f8887a63d40feadcc7'],
  ['vendor/ort/ort-wasm-simd-threaded.mjs',NPM+'onnxruntime-web@1.23.2/dist/ort-wasm-simd-threaded.mjs','90a557d15c02bac4504d95b67f431d8594635ed2a0a62a7f2cd83d090ff91d3e'],
  ['vendor/ort/ort-wasm-simd-threaded.wasm',NPM+'onnxruntime-web@1.23.2/dist/ort-wasm-simd-threaded.wasm','45eaee27761ad883742a8d4b8fce1538d60ce43b51adf1726fafccc59b8c1a15'],
];
// Hashes published in the Android app (android/app/src/main/python/globals.py).
const models=[
  ['segnet_308_int8','2c7ba2ad87a20f11b5122ce76cb244167ba67c2d0be962ac55f746f6ef03f377','.tflite'],
  ['encoder_414_int8','69e2c54bf46bb8d48ee23bd8e8b90edb0da699c79a3ec118b310177ae6c48332','.tflite'],
  ['decoder_414_int8','1d0c29a5be7b52a35dc6a1d1d43282e95ce1297e8de656540eecd3ee99201060','.onnx'],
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
  let data=await fetchChecked(url,hash,rel);
  // Module workers cannot use import maps, so point LiteRT at its helper by path.
  if(rel==='vendor/litert/index.js'){
    const text=data.toString('utf8');
    if(!text.includes('from "@litertjs/wasm-utils"'))throw new Error('LiteRT.js changed its imports; update setup-omr-web.mjs.');
    data=Buffer.from(text.replace('from "@litertjs/wasm-utils"','from "./wasm-utils.js"'));
  }
  await save(rel,data);
}
const lock=JSON.parse(await readFile(join(out,'vendor/pyodide/pyodide-lock.json'),'utf8'));
for(const name of PYODIDE_WHEELS){
  const pkg=lock.packages[name];if(!pkg)throw new Error(`Pyodide has no ${name} package.`);
  const rel=`vendor/pyodide/${pkg.file_name}`;
  if(!await exists(join(out,rel)))await save(rel,await fetchChecked(PYODIDE+pkg.file_name,pkg.sha256,pkg.file_name));
}
for(const [name,hash,ext] of models){
  if(await exists(join(out,'models',name+ext)))continue;
  console.log(`  downloading ${name}.zip`);
  const entries=unzipSingle(await fetchChecked(`${MODELS}${name}.zip`,hash,name+'.zip'));
  const model=entries.find(entry=>entry.name.endsWith(ext));
  if(!model)throw new Error(`${name}.zip has no ${ext} file.`);
  await save(join('models',name+ext),model.data);
}
await buildPythonBundle(project,join(out,'py-bundle.json'));
console.log('Done. Start Solfa Studio and open /omr-lab/ to try reading a score in the browser.');
