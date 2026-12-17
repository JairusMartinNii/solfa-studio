'use strict';
const $=id=>document.getElementById(id);
const worker=new Worker('worker.js');
const seconds=ms=>`${(ms/1000).toFixed(1)} s`;
const mb=bytes=>`${(bytes/1048576).toFixed(0)} MB`;
let image=null,loaded=false,startedAt=0,timer=0;

// If the browser kills the page mid-read (usually out of memory on phones), say so on reload.
const CRASH_KEY='omr-lab-reading';
try{
  const crashed=sessionStorage.getItem(CRASH_KEY);
  if(crashed){sessionStorage.removeItem(CRASH_KEY);$('read-status').textContent=`The browser reloaded this page while it was ${crashed}. It most likely ran out of memory.`;$('read-status').classList.add('error');}
}catch{}
const mark=what=>{try{what?sessionStorage.setItem(CRASH_KEY,what):sessionStorage.removeItem(CRASH_KEY);}catch{}};

function row(list,label,value){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=value;list.append(dt,dd);}
function log(line){const pre=$('log');pre.textContent=(pre.textContent+line+'\n').slice(-20000);}
function tick(element,prefix){clearInterval(timer);startedAt=performance.now();timer=setInterval(()=>{element.dataset.elapsed=seconds(performance.now()-startedAt);element.textContent=`${prefix()} · ${element.dataset.elapsed}`;},250);}

const device=$('device');
row(device,'Browser',(navigator.userAgent.match(/(iPhone|iPad|Android|Windows|Mac OS X)[^;)]*/)||[navigator.platform])[0]);
row(device,'Processor cores',navigator.hardwareConcurrency||'unknown');
if(navigator.deviceMemory)row(device,'Memory (approx.)',`${navigator.deviceMemory} GB`);
row(device,'Secure page',window.isSecureContext?'yes':'no: slow mode only');
row(device,'Several cores',window.crossOriginIsolated?'allowed':'not allowed');
row(device,'Graphics chip',navigator.gpu?'available':'not available');
row(device,'System',(navigator.userAgent.match(/OS ([\d_]+)/)||navigator.userAgent.match(/Version\/([\d.]+)/)||[])[1]?.replaceAll('_','.')||'unknown');

let stage='',download='';
$('load').addEventListener('click',()=>{
  $('load').disabled=true;$('load-status').classList.remove('error');stage='Starting';
  tick($('load-status'),()=>download||stage);mark('loading the reader');
  $('processor-only').disabled=true;
  worker.postMessage({type:'load',processorOnly:$('processor-only').checked});
});

async function useBlob(blob,name){
  const bitmap=await createImageBitmap(blob);
  // The reader scales pages to 1920 px wide; keep a little more than that and no more.
  const scale=Math.min(1,2400/bitmap.width),canvas=document.createElement('canvas');
  canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
  const prepared=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.92));
  image={bytes:await prepared.arrayBuffer(),name:name.replace(/\.[^.]+$/,'')+'.jpg'};
  $('preview').src=URL.createObjectURL(prepared);$('preview').classList.remove('hidden');
  $('file-status').textContent=`${canvas.width} × ${canvas.height} px · ${mb(prepared.size)}`;
  $('read').disabled=!loaded;
}
$('file').addEventListener('change',event=>{const file=event.target.files[0];if(file)useBlob(file,file.name).catch(error=>{$('file-status').textContent=`Could not open that image: ${error.message}`;});});
$('sample').addEventListener('click',async()=>{
  const response=await fetch('sample.jpeg');
  if(!response.ok){$('file-status').textContent='The sample score is not on this PC.';return;}
  useBlob(await response.blob(),'trombone-score.jpeg');
});

let staffs=0,tiles=0;
$('read').addEventListener('click',()=>{
  if(!image)return;
  $('read').disabled=true;$('results').classList.add('hidden');$('output').classList.add('hidden');$('read-status').classList.remove('error');
  staffs=0;tiles=0;stage='Finding the staff lines';
  tick($('read-status'),()=>stage);mark('reading the score');
  worker.postMessage({type:'transcribe',bytes:image.bytes.slice(0),name:image.name});
});

worker.onmessage=({data})=>{
  switch(data.type){
    case 'stage':stage=data.text;download='';break;
    case 'download':download=`Downloading ${data.label} ${mb(data.received)}${data.total?` of ${mb(data.total)}`:''}`;if(data.total)$('load-bar').style.width=`${Math.round(100*data.received/data.total)}%`;if(data.received===data.total)download='';break;
    case 'log':log(data.line);break;
    case 'tile':tiles=data.count;stage=`Finding staff lines and notes · tile ${tiles}`;break;
    case 'staff':staffs=data.index;stage=`Reading staff line ${staffs+1} (line ${staffs} took ${seconds(data.encoderMs+data.decoderMs)})`;break;
    case 'loaded':{
      clearInterval(timer);mark(null);loaded=true;$('load-bar').style.width='100%';
      const t=data.timings;$('load-status').textContent=`Reader ready in ${seconds(t.python+t.models)}, using ${data.mode} (models ${seconds(t.models)}, Python ${seconds(t.python)}).`;
      $('read').disabled=!image;break;
    }
    case 'done':{
      clearInterval(timer);mark(null);$('read').disabled=false;
      const notes=(data.musicXml.match(/<note[\s>]/g)||[]).length,measures=(data.musicXml.match(/<measure[\s>]/g)||[]).length;
      $('read-status').textContent=`Finished in ${seconds(data.totalMs)}: ${notes} notes in ${measures} bars.`;
      const list=$('results');list.replaceChildren();
      row(list,'Total time',seconds(data.totalMs));row(list,'Using',data.mode);
      row(list,'Finding staffs and notes',`${seconds(data.segnetMs)} (${data.tiles} tiles)`);
      data.staffs.forEach((staff,i)=>row(list,`Staff line ${i+1}`,`${seconds(staff.encoderMs+staff.decoderMs)} (look ${seconds(staff.encoderMs)}, write ${seconds(staff.decoderMs)}) · ${staff.steps} symbols`));
      for(const [name,mb] of Object.entries(data.memory))row(list,`${name} memory`,`${mb} MB`);
      list.classList.remove('hidden');
      window.lastMusicXml=data.musicXml;$('download').href=URL.createObjectURL(new Blob([data.musicXml],{type:'application/vnd.recordare.musicxml+xml'}));$('output').classList.remove('hidden');
      log(`Finished: ${notes} notes, ${measures} measures.`);break;
    }
    case 'error':{
      clearInterval(timer);mark(null);
      const target=loaded?$('read-status'):$('load-status');target.textContent=`Stopped while ${stage.toLowerCase()||'working'}: ${data.message}`;log(`Memory: ${JSON.stringify(data.memory)}`);target.classList.add('error');log(data.message);
      $('load').disabled=loaded;$('read').disabled=!(loaded&&image);break;
    }
  }
};
worker.onerror=event=>{clearInterval(timer);mark(null);$('load-status').textContent=`The reader could not start: ${event.message||'unknown error'}`;$('load-status').classList.add('error');};
