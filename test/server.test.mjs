import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer} from '../server.mjs';

async function getCsp(nodeEnv) {
  const server=createServer({env:{HOST:'127.0.0.1',NODE_ENV:nodeEnv}});
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,'127.0.0.1',resolve);
  });
  try {
    const response=await fetch(`http://127.0.0.1:${server.address().port}/`);
    assert.equal(response.status,200);
    return response.headers.get('content-security-policy');
  } finally {
    await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  }
}

test('development CSP permits mobile preview webviews to frame the app',async()=>{
  const csp=await getCsp('development');
  assert.match(csp,/frame-ancestors 'self' vscode-webview: vscode-file: http:\/\/localhost:\* http:\/\/127\.0\.0\.1:\*/);
});

test('production CSP continues to deny framing',async()=>{
  const csp=await getCsp('production');
  assert.match(csp,/frame-ancestors 'none'/);
});

test('the browser reader lab only serves its own files', async()=>{
  const {labFile}=await import('../server.mjs');
  const project=fileURLToPath(new URL('..',import.meta.url)).length;
  const rel=path=>labFile(path)?.slice(project).replaceAll(String.fromCharCode(92),'/');
  assert.equal(rel('/omr-lab/'),'omr-web/index.html');
  assert.equal(rel('/omr-lab/models/decoder_414_int8.onnx'),'.omr-web/models/decoder_414_int8.onnx');
  assert.equal(rel('/omr-lab/litert_wasm_internal.wasm'),'.omr-web/vendor/litert/litert_wasm_internal.wasm');
  for(const path of ['/omr-lab/models/..','/omr-lab/models/.env','/omr-lab/models/a/b','/omr-lab/vendor/other/x.js','/omr-lab/../.env','/omr-lab/server.mjs'])
    assert.equal(labFile(path),null,path);
});

test('every licence opened from the terms dialog is served and cached offline',async()=>{
  const read=name=>readFile(new URL(`../public/${name}`,import.meta.url),'utf8');
  const paths=[...(await read('index.html')).matchAll(/data-license="([^"]+)"/g)].map(match=>match[1]),worker=await read('sw.js');
  assert.ok(paths.length>=4);
  const server=createServer({env:{HOST:'127.0.0.1'}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    for(const path of paths){
      const response=await fetch(`http://127.0.0.1:${server.address().port}/${path}`);
      assert.equal(response.status,200,path);
      assert.match(response.headers.get('content-type'),/text\/plain/);
      assert.match(await response.text(),/license/i);
      assert.ok(worker.includes(`'${path}'`),path);
    }
  }finally{await new Promise(resolve=>server.close(resolve));}
});
