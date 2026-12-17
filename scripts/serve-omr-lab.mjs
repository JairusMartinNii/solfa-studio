// Serves the score reader test page to a phone on the same private Wi-Fi over https, which browsers
// require before they allow the graphics chip and several processor cores: npm.cmd run lab -- <this PC's Wi-Fi address>
import https from 'node:https';
import {execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from '../server.mjs';
const root=resolve(fileURLToPath(new URL('..',import.meta.url))),host=process.argv[2]||'',PORT=3143;
const app=createServer({env:{HOST:host}}).listeners('request')[0]; // refuses anything but a private address
const folder=join(root,'.omr-web','cert'),key=join(folder,`${host}.key`),cert=join(folder,`${host}.crt`);
if(!existsSync(cert)){
  mkdirSync(folder,{recursive:true});
  const bundled='C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe',openssl=existsSync(bundled)?bundled:'openssl';
  execFileSync(openssl,['req','-x509','-newkey','rsa:2048','-nodes','-days','90','-keyout',key,'-out',cert,'-subj','/CN=Solfa Studio test','-addext',`subjectAltName=IP:${host}`,'-addext','extendedKeyUsage=serverAuth'],{stdio:'ignore'});
}
const allowed=/^\/(omr-lab(\/.*)?|fonts\/[a-z-]+\.woff2|favicon\.png)$/;
https.createServer({key:readFileSync(key),cert:readFileSync(cert)},(req,res)=>{
  if(!allowed.test(new URL(req.url,'https://x').pathname)){res.writeHead(404);return res.end();}
  res.setHeader('Cross-Origin-Opener-Policy','same-origin');res.setHeader('Cross-Origin-Embedder-Policy','require-corp');
  if(req.headers.origin===`https://${host}:${PORT}`)delete req.headers.origin;
  app(req,res);
}).listen(PORT,host,()=>console.log(`Test page: https://${host}:${PORT}/omr-lab/`));
