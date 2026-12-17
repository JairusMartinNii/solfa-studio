// Builds the static web version (used on iPhones) into dist-web/: npm.cmd run build:web
import {cpSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(fileURLToPath(new URL('..',import.meta.url))),out=join(root,'dist-web'),page=join(out,'index.html');
rmSync(out,{recursive:true,force:true});cpSync(join(root,'public'),out,{recursive:true});
let html=readFileSync(page,'utf8');
const swap=(from,to)=>{if(html.split(from).length!==2)throw new Error(`index.html changed: ${from}`);html=html.replace(from,to);};
swap('<html lang="en">','<html lang="en" data-host="web">');
swap('width=device-width,initial-scale=1">','width=device-width,initial-scale=1,viewport-fit=cover">');
// GitHub Pages cannot send headers, so the page carries the same content policy the local server sends.
swap('<meta charset="UTF-8">',`<meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self'; media-src 'self' blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'">`);
writeFileSync(page,html);writeFileSync(join(out,'.nojekyll'),'');
console.log(`Web version written to ${out}`);
