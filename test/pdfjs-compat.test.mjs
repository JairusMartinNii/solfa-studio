import assert from 'node:assert/strict';
import {test} from 'node:test';
import {installPdfJsCompatibility} from '../public/vendor/pdfjs/compat.mjs';

test('PDF.js compatibility fills missing Map and Uint8Array helpers',()=>{
  const names=[[Map.prototype,'getOrInsert'],[Map.prototype,'getOrInsertComputed'],[Uint8Array.prototype,'toHex']];
  const original=names.map(([prototype,name])=>Object.getOwnPropertyDescriptor(prototype,name));
  try{
    for(const [prototype,name] of names)delete prototype[name];
    installPdfJsCompatibility();
    const map=new Map();
    assert.equal(map.getOrInsert('first',3),3);
    assert.equal(map.getOrInsert('first',4),3);
    let calls=0;
    assert.equal(map.getOrInsertComputed('second',key=>{calls++;return `${key}-value`;}),'second-value');
    assert.equal(map.getOrInsertComputed('second',()=>{calls++;return 'wrong';}),'second-value');
    assert.equal(calls,1);
    map.set('undefined',undefined);
    assert.equal(map.getOrInsert('undefined','wrong'),undefined);
    assert.equal(new Uint8Array([0,15,16,255]).toHex(),'000f10ff');
  }finally{
    for(let index=0;index<names.length;index++){
      const [prototype,name]=names[index],descriptor=original[index];
      if(descriptor)Object.defineProperty(prototype,name,descriptor);
      else delete prototype[name];
    }
  }
});
