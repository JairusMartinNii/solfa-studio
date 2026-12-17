import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {readFile} from 'node:fs/promises';
import {isMxl,readMusicXmlFile,readMxl} from '../public/mxl.js';

function zip(files){
  const locals=[],central=[];let offset=0;
  for(const [name,content,store] of files){
    const label=Buffer.from(name),raw=Buffer.from(content),data=store?raw:deflateRawSync(raw),local=Buffer.alloc(30),entry=Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);local.writeUInt16LE(label.length,26);
    entry.writeUInt32LE(0x02014b50);entry.writeUInt16LE(store?0:8,10);entry.writeUInt32LE(data.length,20);entry.writeUInt32LE(raw.length,24);entry.writeUInt16LE(label.length,28);entry.writeUInt32LE(offset,42);
    locals.push(local,label,data);central.push(entry,label);offset+=30+label.length+data.length;
  }
  const directory=Buffer.concat(central),end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(files.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
  return new Uint8Array(Buffer.concat([...locals,directory,end]));
}
const container='<container><rootfiles><rootfile full-path="part.xml"/></rootfiles></container>';

test('compressed MusicXML opens the score its container names',async()=>{
  const bytes=zip([['META-INF/container.xml',container,true],['other.xml','<wrong/>'],['part.xml','<score-partwise>é</score-partwise>']]);
  assert.ok(isMxl(bytes));
  assert.equal(await readMxl(bytes),'<score-partwise>é</score-partwise>');
  assert.equal(await readMusicXmlFile(new Blob([bytes])),'<score-partwise>é</score-partwise>');
});
test('plain MusicXML, including UTF-16, is read as text',async()=>{
  assert.equal(await readMusicXmlFile(new Blob(['<a>é</a>'])),'<a>é</a>');
  assert.equal(await readMusicXmlFile(new Blob([Buffer.from('\ufeff<a/>','utf16le')])),'<a/>');
});
test('damaged, empty and oversized archives are refused with a clear message',async()=>{
  const good=zip([['part.xml','<a/>'.repeat(500)]]);
  await assert.rejects(readMxl(good.slice(0,-30)),/damaged/);
  const corrupt=good.slice();corrupt.fill(0xff,38,60);await assert.rejects(readMxl(corrupt),/damaged/);
  await assert.rejects(readMxl(zip([['readme.txt','hi']])),/No score/);
  await assert.rejects(readMxl(zip([['part.xml',Buffer.alloc(10_000_001,97)]])),/too large/);
});
test('addresses in the web files are relative, so the site works under a sub-path',async()=>{
  const read=name=>readFile(new URL(`../public/${name}`,import.meta.url),'utf8');
  assert.doesNotMatch(await read('index.html'),/(?:href|src|data-license)="\//);
  assert.doesNotMatch(await read('sw.js'),/ASSETS = .*'\//);
  assert.doesNotMatch(await read('manifest.webmanifest'),/": "\//);
  assert.deepEqual([...(await read('app.js')).matchAll(/(?:fetch|import|register)\('\/[^']*/g)].map(match=>match[0]).filter(call=>!call.includes('/api/')),[]);
});
