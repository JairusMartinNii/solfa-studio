// The score reader of the hosted web version (iPhone). It answers the same calls as the Android plugin, so the
// rest of the app does not need to know which one it is using. The reader itself is omr-web/worker.js, published
// under reader/ by scripts/build-web.mjs. Scores are read inside the worker and never leave the device.
const CACHE='solfa-reader',CPU_KEY='solfa-reader-processor',READING_KEY='solfa-reading',ISOLATED_KEY='solfa-isolated',RESUME_KEY='solfa-reader-resume';
const IDLE_MS=15_000; // The models need about half a gigabyte, so let go of them soon after reading.
const stored=(store,key)=>{try{return store.getItem(key);}catch{return null;}};
const remember=(store,key,value)=>{try{value===null?store.removeItem(key):store.setItem(key,value);}catch{}};
const address=path=>new URL(path,document.baseURI).href;

export const filesFor=(files,gpu)=>files.filter(file=>file.set==='all'||file.set===(gpu?'gpu':'cpu'));
export const megabytes=files=>Math.ceil(files.reduce((sum,file)=>sum+file.size,0)/1e6);

async function hasGpu(){
  if(stored(localStorage,CPU_KEY))return false;
  try{return Boolean((await navigator.gpu?.requestAdapter({powerPreference:'high-performance'}))?.features.has('shader-f16'));}catch{return false;}
}
const supported=()=>typeof WebAssembly==='object'&&typeof Worker==='function'&&'caches' in window&&Boolean(crypto.subtle)&&'serviceWorker' in navigator;

export function createWebReader(){
  let gpu=null,missing=[],progress={},worker=null,waiting=null,loaded=false,idle=0;
  async function plan(){
    const response=await fetch('reader.json');if(!response.ok)throw new Error('The score reader list could not be loaded.');
    gpu=await hasGpu();
    const cache=await caches.open(CACHE),needed=filesFor((await response.json()).files,gpu);missing=[];
    for(const file of needed)if((await cache.match(address(file.path)))?.headers.get('x-sha256')!==file.sha256)missing.push(file);
    return {cache,needed};
  }
  async function getStatus(){
    if(!supported())return {available:false,modelsReady:false,message:'This browser cannot read photos or PDFs. Update your phone, or open a MusicXML file instead.'};
    await plan();
    return {available:true,modelsReady:!missing.length,downloadMb:megabytes(missing),message:missing.length?'To read photos and PDFs, download the score reader once. Use Wi-Fi if you can.':'Ready to transcribe offline.'};
  }
  async function downloadModels(){
    // Ask the browser not to clear the reader when space runs low.
    navigator.storage?.persist?.().catch(()=>{});
    const {cache,needed}=await plan(),total=missing.reduce((sum,file)=>sum+file.size,0);let before=0;
    progress={percent:0,completed:0,total:missing.length,completedBytes:0,totalBytes:total,model:'Score reader',state:'downloading'};
    for(const file of missing){
      const response=await fetch(`${address(file.path)}?download`,{cache:'no-store'});
      if(!response.ok)throw new Error('the download server is busy. Try again in a few minutes');
      const bytes=new Uint8Array(file.size),reader=response.body.getReader();let at=0;
      for(;;){
        const {done,value}=await reader.read();if(done)break;
        if(at+value.length>bytes.length)throw new Error('a file has changed. Try again in a few minutes');
        bytes.set(value,at);at+=value.length;
        progress={...progress,completedBytes:before+at,percent:Math.floor((before+at)/total*100)};
      }
      const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(byte=>byte.toString(16).padStart(2,'0')).join('');
      if(hash!==file.sha256)throw new Error('a file arrived damaged or has changed. Try again in a few minutes');
      try{
        await cache.put(address(file.path),new Response(bytes,{headers:{'Content-Type':file.type,'Content-Length':String(file.size),'x-sha256':hash,'Cross-Origin-Embedder-Policy':'require-corp','Cross-Origin-Resource-Policy':'same-origin'}}));
      }catch(error){throw new Error(error?.name==='QuotaExceededError'?'there is not enough free space on this device':error?.message||'the file could not be saved');}
      before+=file.size;progress={...progress,completed:progress.completed+1};
    }
    // Drop files an older reader used, or the set this device does not need.
    const keep=new Set(needed.map(file=>address(file.path)));
    for(const request of await cache.keys())if(!keep.has(request.url))await cache.delete(request);
    return getStatus();
  }
  function close(){clearTimeout(idle);worker?.terminate();worker=null;loaded=false;waiting=null;remember(sessionStorage,READING_KEY,null);}
  function ask(message,transfer,answer){
    return new Promise((resolve,reject)=>{waiting={resolve,reject,answer};worker.postMessage(message,transfer);});
  }
  function start(){
    worker=new Worker(address('reader/worker.js'));
    worker.onmessage=({data})=>{
      if(!waiting)return;
      if(data.type===waiting.answer){const {resolve}=waiting;waiting=null;resolve(data);}
      else if(data.type==='error'){const {reject}=waiting;waiting=null;reject(Object.assign(new Error(data.message),{code:data.code}));}
    };
    worker.onerror=event=>{const job=waiting;waiting=null;job?.reject(new Error(event.message||'The score reader could not start.'));};
  }
  async function transcribe({data}){
    clearTimeout(idle);
    const bytes=decode(data);
    let lock=null;try{lock=await navigator.wakeLock?.request('screen');}catch{} // A locked screen would pause the reading.
    remember(sessionStorage,READING_KEY,'1');
    try{
      if(!worker)start();
      if(!loaded){await ask({type:'load',processorOnly:!gpu,strict:true},[],'loaded');loaded=true;}
      const {musicXml}=await ask({type:'transcribe',bytes,name:'score.jpg'},[bytes],'done');
      return {musicXml};
    }catch(error){
      close();
      if(error.code==='gpu'){
        remember(localStorage,CPU_KEY,'1');
        throw Object.assign(new Error('This device could not read the score on its graphics chip. It can use the processor instead, after one more download.'),{recheck:true});
      }
      if(/out of memory|allocat|memory access/i.test(error.message))throw new Error('This device ran out of memory. Close other apps and tabs, or crop to fewer lines, then try again.');
      if(/No staffs found/i.test(error.message))throw new Error('No music staves were found. Crop close to the music, or take a clearer photo in good light.');
      const last=error.message.trim().split('\n').at(-1).replace(/^\w+(?:Error|Exception):\s*/,'');
      throw new Error(`The score could not be read: ${last}`);
    }finally{
      remember(sessionStorage,READING_KEY,null);lock?.release().catch(()=>{});
      if(worker)idle=setTimeout(close,IDLE_MS);
    }
  }
  return {getStatus,downloadModels,getDownloadProgress:async()=>progress,transcribe,cancel:close};
}
// The content policy does not allow fetching data: addresses, so decode them here.
function decode(dataUrl){
  const binary=atob(dataUrl.slice(dataUrl.indexOf(',')+1)),bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  return bytes.buffer;
}
// When a phone runs out of memory it reloads the page without a word; say what happened.
export function readingWasInterrupted(){
  const was=stored(sessionStorage,READING_KEY);remember(sessionStorage,READING_KEY,null);return Boolean(was);
}
// Several processor cores need a page served with isolation headers. GitHub Pages cannot send them, so sw.js adds
// them, which takes one reload the first time. Only do that while the app is untouched.
export function isolatePage(untouched){
  if(self.crossOriginIsolated||!('serviceWorker' in navigator)||stored(sessionStorage,ISOLATED_KEY))return;
  const opened=Date.now(),timer=setInterval(async()=>{
    if(Date.now()-opened>10_000){clearInterval(timer);return;}
    if(!untouched()||!await canIsolate()||!untouched())return;
    clearInterval(timer);reloadIsolated();
  },500);
}
// False while the service worker of an older version is still in charge: reloading then would change nothing.
async function canIsolate(){
  if(!navigator.serviceWorker?.controller)return false;
  try{return (await fetch('manifest.webmanifest',{cache:'no-store'})).headers.has('Cross-Origin-Embedder-Policy');}catch{return false;}
}
// Called as the splash ends: true means the page is reloading, so the splash should stay up and hide it.
export async function isolateBehindSplash(){
  if(self.crossOriginIsolated||stored(sessionStorage,ISOLATED_KEY)||!await canIsolate())return false;
  reloadIsolated();return true;
}
function reloadIsolated(){remember(sessionStorage,ISOLATED_KEY,'1');location.reload();}
// Called when the download starts. True means the page is reloading and the download continues afterwards.
export async function reloadBeforeDownload(){
  remember(sessionStorage,RESUME_KEY,'1');
  if(await isolateBehindSplash())return true;
  remember(sessionStorage,RESUME_KEY,null);return false;
}
export function resumeDownload(){const resume=stored(sessionStorage,RESUME_KEY);remember(sessionStorage,RESUME_KEY,null);return Boolean(resume);}
