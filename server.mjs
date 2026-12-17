import http from 'node:http';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {existsSync,createReadStream,statSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {resolve,join,dirname} from 'node:path';
import {pickTitle,withWorkTitle} from './public/music.js';
const root=new URL('./public/',import.meta.url);
const projectDir=resolve(fileURLToPath(new URL('.',import.meta.url)));
const assets={'/':'index.html','/style.css':'style.css','/app.js':'app.js','/music.js':'music.js','/engraving.js':'engraving.js','/updates.js':'updates.js','/mxl.js':'mxl.js','/solfa-logo.png':'solfa-logo.png','/sw.js':'sw.js','/manifest.webmanifest':'manifest.webmanifest','/icon-1024.png':'icon-1024.png','/favicon.png':'favicon.png','/splash.mp4':'splash.mp4','/fonts/outfit-latin.woff2':'fonts/outfit-latin.woff2','/fonts/inter-latin.woff2':'fonts/inter-latin.woff2','/licenses/AGPL-3.0.txt':'licenses/AGPL-3.0.txt','/licenses/Apache-2.0.txt':'licenses/Apache-2.0.txt','/fonts/OFL-Inter.txt':'fonts/OFL-Inter.txt','/fonts/OFL-Outfit.txt':'fonts/OFL-Outfit.txt','/vendor/pdfjs/pdf.mjs':'vendor/pdfjs/pdf.mjs','/vendor/pdfjs/pdf.worker.mjs':'vendor/pdfjs/pdf.worker.mjs'};
const mime={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'text/javascript; charset=utf-8',mjs:'text/javascript; charset=utf-8',svg:'image/svg+xml',png:'image/png',mp4:'video/mp4',woff2:'font/woff2',json:'application/json; charset=utf-8',webmanifest:'application/manifest+json; charset=utf-8',md:'text/markdown; charset=utf-8',txt:'text/plain; charset=utf-8',wasm:'application/wasm',onnx:'application/octet-stream',tflite:'application/octet-stream',whl:'application/octet-stream',zip:'application/zip',jpeg:'image/jpeg'};
// Browser score-reader experiment (omr-web/ plus the files fetched into .omr-web/ by
// npm run setup:omr-web). Served with the same local/LAN-only checks as the app.
const labFiles={'/omr-lab/':join(projectDir,'omr-web','index.html'),'/omr-lab/lab.js':join(projectDir,'omr-web','lab.js'),'/omr-lab/worker.js':join(projectDir,'omr-web','worker.js'),'/omr-lab/py-bundle.json':join(projectDir,'.omr-web','py-bundle.json'),'/omr-lab/sample.jpeg':join(projectDir,'trombone-score.jpeg')};
export function labFile(path){
  if(labFiles[path])return labFiles[path];
  // LiteRT's wasm glue, loaded with importScripts, looks for its .wasm beside the worker.
  const glue=/^\/omr-lab\/(litert_wasm(?:_compat)?_internal\.wasm)$/.exec(path);
  if(glue)return join(projectDir,'.omr-web','vendor','litert',glue[1]);
  const match=/^\/omr-lab\/((?:vendor\/(?:pyodide|litert|ort)|models)\/[A-Za-z0-9_-][A-Za-z0-9._-]*)$/.exec(path);
  return match?join(projectDir,'.omr-web',...match[1].split('/')):null;
}
function serveLab(path,res,json){
  const file=labFile(path);
  let size;try{size=file&&statSync(file).isFile()?statSync(file).size:0;}catch{size=0;}
  if(!size)return json(404,{error:path.startsWith('/omr-lab/vendor/')||path.startsWith('/omr-lab/models/')?'Run npm.cmd run setup:omr-web first.':'Not found.'});
  const pinned=/\/omr-lab\/(vendor|models)\//.test(path);
  res.writeHead(200,{'Content-Type':mime[file.split('.').at(-1)]||'application/octet-stream','Content-Length':size,'Cache-Control':pinned?'max-age=604800':'no-cache'});
  createReadStream(file).on('error',()=>res.destroy()).pipe(res);
}
export function createServer({env=process.env}={}){
  const bindHost=env.HOST||'127.0.0.1';
  if(bindHost!=='127.0.0.1'&&!isPrivateLanIpv4(bindHost))throw new Error('HOST must be 127.0.0.1 or a private LAN IPv4 address.');
  const defaultHomrCommand=process.platform==='win32'?join(projectDir,'.venv-homr','Scripts','homr.exe'):join(projectDir,'.venv-homr','bin','homr');
  const homrCommand=env.HOMR_COMMAND||defaultHomrCommand,homrConfigured=existsSync(homrCommand);
  // The runner calls the same homr but keeps the text above the staff, so the title can be chosen properly.
  const homrPython=join(dirname(homrCommand),process.platform==='win32'?'python.exe':'python'),homrRunner=join(projectDir,'lib','homr_runner.py'),useRunner=existsSync(homrPython)&&existsSync(homrRunner);
  const frameAncestors=env.NODE_ENV==='production'?"'none'":"'self' vscode-webview: vscode-file: http://localhost:* http://127.0.0.1:*";
  let active=false, localActive=false, attempts=[];
  return http.createServer(async(req,res)=>{
    const json=(status,data)=>{if(res.destroyed)return;res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',`default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self'; media-src 'self' blob:; frame-src 'self' blob:; object-src 'none'; frame-ancestors ${frameAncestors}; base-uri 'none'; form-action 'self'`);
    const port=req.socket.localPort;
    const hosts=new Set([`localhost:${port}`,`127.0.0.1:${port}`]);
    if(bindHost!=='127.0.0.1')hosts.add(`${bindHost}:${port}`);
    if(!hosts.has(req.headers.host)) return json(403,{error:'Only local or private LAN access is allowed.'});
    if(req.headers.origin&&!new Set([...hosts].map(host=>`http://${host}`)).has(req.headers.origin))return json(403,{error:'Origin not allowed.'});
    const path=new URL(req.url,'http://localhost').pathname;
    if(req.method==='GET'&&path==='/api/local-omr/status')return json(200,{available:homrConfigured,message:homrConfigured?'Ready to transcribe.':'Transcription is not set up. Import MusicXML or set up local transcription.'});
    if(req.method==='POST'&&path==='/api/local-omr'){
      if(!homrConfigured)return json(503,{error:'Homr is not installed. Run npm.cmd run setup:homr and restart Solfa Studio; no cloud service was used.'});
      if(req.headers['content-type']!=='application/json')return json(415,{error:'Expected JSON.'});
      if(localActive)return json(429,{error:'A local score analysis is already running.'});
      localActive=true;let workdir,localChild;
      const requestController=new AbortController(),cancelIfDisconnected=()=>{if(!res.writableEnded)requestController.abort();};res.on('close',cancelIfDisconnected);
      try{
        let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>52_000_000)return json(413,{error:'Choose up to 8 score pages, with each page under 5 MB.'});}
        let body;try{body=JSON.parse(raw);}catch{return json(400,{error:'Invalid file data.'});}
        if(!body||!Array.isArray(body.images)||!body.images.length||body.images.length>8)return json(400,{error:'Choose up to 8 score pages.'});
        workdir=await mkdtemp(join(tmpdir(),'solfa-homr-'));const musicXmlPages=[],logs=[];
        for(let index=0;index<body.images.length;index++){
          const image=body.images[index];if(!image||typeof image.data!=='string'||!['image/png','image/jpeg'].includes(image.mimeType))return json(400,{error:`Score page ${index+1} must be a PNG or JPEG image.`});
          const match=/^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/.exec(image.data);
          if(!match||match[1]!==image.mimeType)return json(400,{error:`Score page ${index+1} is invalid.`});
          const bytes=Buffer.from(match[2],'base64');if(!bytes.length||bytes.length>5_000_000)return json(413,{error:`Score page ${index+1} must be smaller than 5 MB.`});
          const valid=image.mimeType==='image/png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
          if(!valid)return json(400,{error:`Score page ${index+1} content does not match its type.`});
          const extension=image.mimeType==='image/png'?'png':'jpg',pageName=`page-${String(index+1).padStart(2,'0')}.${extension}`,input=join(workdir,pageName),output=join(workdir,`${pageName.slice(0,-extension.length-1)}.musicxml`);
          await writeFile(input,bytes);
          const log=await new Promise((resolve,reject)=>{
            const child=localChild=spawn(useRunner?homrPython:homrCommand,useRunner?[homrRunner,input]:[input],{cwd:workdir,windowsHide:true,stdio:['ignore','pipe','pipe']});let outputLog='';
            const timer=setTimeout(()=>{child.kill();reject(new Error(`homr took too long on page ${index+1}. Try a smaller image or fewer pages.`));},900000);
            if(requestController.signal.aborted)child.kill();requestController.signal.addEventListener('abort',()=>child.kill(),{once:true});
            for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{outputLog=(outputLog+chunk.toString()).slice(-8000);});
            child.on('error',error=>{clearTimeout(timer);reject(error.code==='ENOENT'?new Error('Could not start homr. Run npm.cmd run setup:homr, or check HOMR_COMMAND in .env.'):new Error('Could not start homr. Check the local homr installation.'));});
            child.on('close',code=>{clearTimeout(timer);if(requestController.signal.aborted)reject(new Error('Local analysis cancelled because the browser connection closed.'));else if(code!==0){const detail=outputLog.trim().slice(-2600);reject(new Error(`Homr could not read page ${index+1} (exit ${code}).${detail?`\n${detail}`:''}`));}else resolve(outputLog);});
          });
          if(!existsSync(output))throw new Error(`Homr finished page ${index+1} but did not export MusicXML.`);
          let musicXml=await readFile(output,'utf8');
          if(useRunner&&index===0){let found={};try{found=JSON.parse(await readFile(join(workdir,`${pageName.slice(0,-extension.length-1)}.title.json`),'utf8'));}catch{}musicXml=withWorkTitle(musicXml,pickTitle(found.lines,found.width));}
          musicXmlPages.push(musicXml);logs.push(log);
        }
        return json(200,{musicXml:combineHomrPages(musicXmlPages),filename:'homr-score.musicxml',pageCount:musicXmlPages.length,log:logs.map(log=>log.slice(-500)).join('\n')});
      }catch(error){return json(422,{error:error.message?.slice(0,3600)||'Homr could not read this score.'});}
      finally{res.off('close',cancelIfDisconnected);if(localChild&&!localChild.killed)localChild.kill();if(workdir)await rm(workdir,{recursive:true,force:true}).catch(()=>{});localActive=false;}
    }
    if(req.method==='GET'&&path==='/omr-lab'){res.writeHead(301,{Location:'/omr-lab/'});return res.end();}
    if(req.method==='GET'&&path.startsWith('/omr-lab/'))return serveLab(path,res,json);
    if(req.method!=='GET'||!assets[path])return json(404,{error:'Not found.'});
    try{const name=assets[path];const data=await readFile(new URL(name,root));res.writeHead(200,{'Content-Type':mime[name.split('.').at(-1)],'Cache-Control':'no-cache'});res.end(data);}catch{json(500,{error:'Could not load the application.'});}
  });
}
function combineHomrPages(pages){
  if(pages.length===1)return pages[0];
  let ordinal=0;
  const parsed=pages.map((xml,index)=>{
    const partMatch=/<part\s+id=(['"])(.*?)\1[^>]*>/.exec(xml),partEnd=xml.lastIndexOf('</part>');
    if(!partMatch||partEnd<partMatch.index)throw new Error(`homr returned invalid MusicXML for page ${index+1}.`);
    const partOpeningEnd=partMatch.index+partMatch[0].length,body=xml.slice(partOpeningEnd,partEnd),measures=[...body.matchAll(/<measure\b[^>]*>[\s\S]*?<\/measure>/g)];
    if(!measures.length)throw new Error(`homr returned no measures for page ${index+1}.`);
    return {xml,partEnd,partOpeningEnd,measures:measures.map(match=>match[0].replace(/(<measure\b[^>]*\bnumber=['"])[^'"]+(['"])/,`$1${++ordinal}$2`))};
  });
  const first=parsed[0];
  return `${first.xml.slice(0,first.partOpeningEnd)}\n${parsed.flatMap(page=>page.measures).join('\n')}\n${first.xml.slice(first.partEnd)}`;
}
function isPrivateLanIpv4(address){
  const octets=address.split('.').map(Number);
  if(octets.length!==4||octets.some((value,index)=>!/^\d{1,3}$/.test(address.split('.')[index])||value<0||value>255))return false;
  return octets[0]===10||octets[0]===192&&octets[1]===168||octets[0]===172&&octets[1]>=16&&octets[1]<=31;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const port=Number(process.env.PORT||3100);
  if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('PORT must be between 1024 and 65535.');
  const server=createServer();server.requestTimeout=140000;
  server.on('error',error=>{console.error(error.code==='EADDRINUSE'?'Port is already in use. Set a different PORT in .env.':'Could not start Solfa Studio.');process.exitCode=1;});
  const host=process.env.HOST||'127.0.0.1';
  server.listen(port,host,()=>console.log(`Solfa Studio is ready at http://${host}:${port}`));
}
