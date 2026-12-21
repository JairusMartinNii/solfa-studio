import test from 'node:test';
import assert from 'node:assert/strict';
import {REPO,androidUpdate,newerVersion} from '../public/updates.js';

test('versions are compared as numbers, and odd ones are never newer',()=>{
  assert.equal(newerVersion('v0.10.0','0.9.9'),true);
  assert.equal(newerVersion('1.0.0','0.9.9'),true);
  for(const [candidate,current] of [['0.2.0','0.2.0'],['0.1.9','0.2.0'],['0.3.0-beta','0.2.0'],['','0.2.0'],[undefined,'0.2.0'],['0.3.0','']])assert.equal(newerVersion(candidate,current),false,`${candidate} / ${current}`);
});

test('Android is only offered a newer APK from our own releases',()=>{
  const url=`https://github.com/${REPO}/releases/download/v0.3.0/Solfa-Studio-0.3.0.apk`;
  const release=(link,name='Solfa-Studio-0.3.0.apk')=>({tag_name:'v0.3.0',assets:[{name:'latest.yml',browser_download_url:link},{name,size:5,browser_download_url:link}]});
  assert.deepEqual(androidUpdate(release(url),'0.2.0'),{version:'0.3.0',size:5,url});
  const digest='a'.repeat(64);
  assert.deepEqual(androidUpdate({tag_name:'v0.3.0',assets:[{name:'Solfa-Studio-0.3.0.apk',size:5,browser_download_url:url,digest:`sha256:${digest}`}]},'0.2.0'),{version:'0.3.0',size:5,url,sha256:digest});
  assert.equal(androidUpdate(release(url),'0.3.0'),null);
  assert.equal(androidUpdate(release('https://example.com/a.apk'),'0.2.0'),null);
  assert.equal(androidUpdate(release(url,'Setup.exe'),'0.2.0'),null);
  assert.equal(androidUpdate({message:'Not Found'},'0.2.0'),null);
});
