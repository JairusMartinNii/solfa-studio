import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {filesFor,megabytes} from '../public/webreader.js';

const files=[{path:'worker.js',size:1e6,set:'all'},{path:'small.onnx',size:2e6,set:'gpu'},{path:'large.onnx',size:4.1e6,set:'cpu'}];
test('each phone downloads only the reader files it needs',()=>{
  assert.deepEqual(filesFor(files,true).map(file=>file.path),['worker.js','small.onnx']);
  assert.deepEqual(filesFor(files,false).map(file=>file.path),['worker.js','large.onnx']);
  assert.equal(megabytes(filesFor(files,false)),6);
});
test('only the hosted build turns on the isolation headers',()=>{
  assert.match(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),/const ISOLATE = false;/);
});
