// Builds the static web version (used on iPhones) into dist-web/: npm.cmd run build:web
import {createHash} from 'node:crypto';
import {copyFileSync,cpSync,existsSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildPythonBundle} from './build-omr-web-python.mjs';
const root=resolve(fileURLToPath(new URL('..',import.meta.url))),out=join(root,'dist-web'),page=join(out,'index.html');
rmSync(out,{recursive:true,force:true});cpSync(join(root,'public'),out,{recursive:true});
let html=readFileSync(page,'utf8');
const swap=(from,to)=>{if(html.split(from).length!==2)throw new Error(`index.html changed: ${from}`);html=html.replace(from,to);};
swap('<html lang="en">','<html lang="en" data-host="web">');
swap('width=device-width,initial-scale=1">','width=device-width,initial-scale=1,viewport-fit=cover">');
// GitHub Pages cannot send headers, so the page carries the same content policy the local server sends.
const policy=`<meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self'; media-src 'self' blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'">`;
swap('<meta charset="UTF-8">',`<meta charset="UTF-8">${policy}`);
writeFileSync(page,html);writeFileSync(join(out,'.nojekyll'),'');
// The download page at /get/. Its buttons name the version in package.json, so release that version before putting the site online.
cpSync(join(root,'web','get'),join(out,'get'),{recursive:true});
const getPage=join(out,'get','index.html'),{version}=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
writeFileSync(getPage,readFileSync(getPage,'utf8').replaceAll('{{VERSION}}',version).replace('<meta charset="UTF-8">',`<meta charset="UTF-8">${policy}`));
// The score reader: the same files the test page uses, listed with their hashes so phones can check each download.
const lab=join(root,'.omr-web'),reader=join(out,'reader');
if(!existsSync(join(lab,'models','decoder_396.onnx')))throw new Error('Run npm.cmd run setup:omr-web first.');
mkdirSync(reader);await buildPythonBundle(root,join(reader,'py-bundle.json'));
copyFileSync(join(root,'omr-web','worker.js'),join(reader,'worker.js'));
for(const folder of ['vendor/ort','vendor/pyodide','models'])cpSync(join(lab,folder),join(reader,folder),{recursive:true});
const types={js:'text/javascript',mjs:'text/javascript',json:'application/json',wasm:'application/wasm'};
// Phones with a usable graphics chip get the compact models; the others get the full ones for the processor.
const setOf=path=>/webgpu|asyncify|_fp16/.test(path)?'gpu':/vendor\/ort|models\/(segnet|encoder)/.test(path)?'cpu':'all';
const files=readdirSync(reader,{recursive:true,withFileTypes:true}).filter(entry=>entry.isFile()).map(entry=>{
  const path=join(entry.parentPath,entry.name),name=path.slice(out.length+1).replaceAll('\\','/'),data=readFileSync(path);
  return {path:name,size:data.length,sha256:createHash('sha256').update(data).digest('hex'),type:types[name.split('.').at(-1)]||'application/octet-stream',set:setOf(name)};
}).sort((a,b)=>a.size-b.size);
writeFileSync(join(out,'reader.json'),JSON.stringify({files}));
const worker=join(out,'sw.js'),code=readFileSync(worker,'utf8');
if(!code.includes('const ISOLATE = false;')||!code.includes("const ASSETS = ['./', "))throw new Error('sw.js changed.');
writeFileSync(worker,code.replace('const ISOLATE = false;','const ISOLATE = true;').replace("const ASSETS = ['./', ","const ASSETS = ['./', 'reader.json', "));
const total=set=>Math.ceil(files.filter(file=>file.set==='all'||file.set===set).reduce((sum,file)=>sum+file.size,0)/1e6);
console.log(`Score reader download: ${total('gpu')} MB with a graphics chip, ${total('cpu')} MB without.`);
console.log(`Web version written to ${out}`);
