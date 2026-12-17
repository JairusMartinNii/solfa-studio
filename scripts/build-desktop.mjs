// Builds the Windows installer: npm.cmd run build:desktop
// Needs the local reader first (npm.cmd run setup:homr). Work files go to .desktop-build/, the setup file to dist-desktop/.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {cpSync,copyFileSync,existsSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {basename,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {REPO} from '../public/updates.js';
const root=resolve(fileURLToPath(new URL('..',import.meta.url))),work=join(root,'.desktop-build'),stage=join(work,'app'),reader=join(work,'reader'),out=join(root,'dist-desktop');
const PYTHON='3.12.10',PYTHON_SHA256='4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3';
const ELECTRON='45.7.0',BUILDER='26.18.0',UPDATER='6.8.11';
const version=JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version;
const sitePackages=join(root,'.venv-homr','Lib','site-packages');
if(process.platform!=='win32')throw new Error('The Windows app has to be built on Windows.');
if(!existsSync(join(sitePackages,'homr')))throw new Error('Run npm.cmd run setup:homr first.');
mkdirSync(work,{recursive:true});

// 1. A private, relocatable Python with the already installed reader and its models.
const zip=join(work,`python-${PYTHON}-embed-amd64.zip`);
if(!existsSync(zip)){
  const response=await fetch(`https://www.python.org/ftp/python/${PYTHON}/python-${PYTHON}-embed-amd64.zip`);
  if(!response.ok)throw new Error(`Could not download Python (${response.status}).`);
  writeFileSync(zip,Buffer.from(await response.arrayBuffer()));
}
const digest=createHash('sha256').update(readFileSync(zip)).digest('hex');
if(digest!==PYTHON_SHA256)throw new Error(`The Python download does not match its expected checksum (${digest}).`);
rmSync(reader,{recursive:true,force:true});mkdirSync(reader,{recursive:true});
execFileSync('powershell.exe',['-NoProfile','-Command','Expand-Archive -LiteralPath $env:SRC -DestinationPath $env:DST -Force'],{env:{...process.env,SRC:zip,DST:reader},stdio:'inherit'});
writeFileSync(join(reader,'python312._pth'),'python312.zip\r\n.\r\nLib\\site-packages\r\n');
const skip=new Set(['pip','__pycache__','PIL-stubs']);
cpSync(sitePackages,join(reader,'Lib','site-packages'),{recursive:true,filter:path=>!skip.has(basename(path))&&!/[\\/]pip-[^\\/]+\.dist-info$/.test(path)});
// PCs without the Visual C++ runtime still need these; Microsoft allows shipping them beside an app.
for(const dll of ['msvcp140.dll','msvcp140_1.dll','vcruntime140.dll','vcruntime140_1.dll','concrt140.dll'])copyFileSync(join(process.env.SystemRoot||'C:\\Windows','System32',dll),join(reader,dll));

// 2. The app itself: the same server and public/ files as the development version.
mkdirSync(stage,{recursive:true});
for(const name of ['public','lib'])rmSync(join(stage,name),{recursive:true,force:true});
cpSync(join(root,'public'),join(stage,'public'),{recursive:true});
mkdirSync(join(stage,'lib'));copyFileSync(join(root,'lib','homr_runner.py'),join(stage,'lib','homr_runner.py'));
for(const [from,to] of [['server.mjs','server.mjs'],['desktop/main.mjs','main.mjs'],['desktop/preload.cjs','preload.cjs'],['desktop/LICENSES.txt','LICENSES.txt'],['desktop/icon.png','icon.png'],['THIRD-PARTY-NOTICES.md','THIRD-PARTY-NOTICES.md']])copyFileSync(join(root,from),join(stage,to));
writeFileSync(join(stage,'package.json'),JSON.stringify({name:'solfa-studio',productName:'Solfa Studio',version,private:true,type:'module',main:'main.mjs',description:'Solfa Studio',author:'Solfa Studio',
  dependencies:{'electron-updater':UPDATER},devDependencies:{electron:ELECTRON,'electron-builder':BUILDER},
  build:{appId:'com.solfa.studio.desktop',productName:'Solfa Studio',asar:false,npmRebuild:false,directories:{output:out,buildResources:'.'},
    files:['main.mjs','preload.cjs','icon.png','server.mjs','package.json','LICENSES.txt','THIRD-PARTY-NOTICES.md','lib/**','public/**'],
    extraResources:[{from:reader,to:'reader',filter:['**/*']}],
    win:{target:[{target:'nsis',arch:['x64']}],icon:'icon.png',signAndEditExecutable:true},
    nsis:{oneClick:true,perMachine:false,createDesktopShortcut:true,createStartMenuShortcut:true,shortcutName:'Solfa Studio',artifactName:'Solfa-Studio-Setup-${version}.${ext}',deleteAppDataOnUninstall:false,differentialPackage:true},publish:{provider:'github',owner:REPO.split('/')[0],repo:REPO.split('/')[1]}}},null,2));
const npm=args=>execFileSync('cmd.exe',['/d','/s','/c',args],{cwd:stage,stdio:'inherit',env:{...process.env,CSC_IDENTITY_AUTO_DISCOVERY:'false'}});
npm('npm install --no-audit --no-fund');
npm('npx electron-builder --win --x64 --publish never');
console.log(`Installer written to ${out}`);
