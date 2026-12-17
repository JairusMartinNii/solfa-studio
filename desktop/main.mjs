// Windows app shell: runs the same local server as `npm start` and shows it in its own window.
import {app,BrowserWindow,dialog,ipcMain,session,shell} from 'electron';
import electronUpdater from 'electron-updater';
import {existsSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from './server.mjs';

// A fixed port keeps saved scores and settings (stored per address) between launches.
const FIRST_PORT=3187,LAST_PORT=3196;
const here=dirname(fileURLToPath(import.meta.url));
let server=null,win=null,origin='';

function readerCommand(){
  const bundled=join(process.resourcesPath,'reader','python.exe');
  return existsSync(bundled)?bundled:process.env.HOMR_COMMAND;
}
function listen(port){
  return new Promise((resolve,reject)=>{
    const candidate=createServer({env:{...process.env,HOST:'127.0.0.1',HOMR_COMMAND:readerCommand()||join(here,'missing')}});
    candidate.requestTimeout=140000;
    candidate.once('error',error=>error.code==='EADDRINUSE'&&port<LAST_PORT?resolve(listen(port+1)):reject(error));
    candidate.listen(port,'127.0.0.1',()=>{server=candidate;resolve(port);});
  });
}
function openWindow(){
  win=new BrowserWindow({width:1320,height:880,minWidth:380,minHeight:600,show:false,title:'Solfa Studio',backgroundColor:'#f6f6f4',autoHideMenuBar:true,icon:join(here,'icon.png'),
    webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,plugins:true,preload:join(here,'preload.cjs')}}); // plugins: the built-in PDF preview
  win.removeMenu();
  win.once('ready-to-show',()=>win.show());
  win.on('closed',()=>{win=null;});
  const outside=url=>{if(/^(https?|mailto):/.test(url)&&!url.startsWith(`${origin}/`)){shell.openExternal(url);return true;}return false;};
  // The fingering sheet opens as an empty window that the app fills in and prints.
  win.webContents.setWindowOpenHandler(({url})=>url===''||url==='about:blank'?{action:'allow',overrideBrowserWindowOptions:{title:'Fingering sheet',autoHideMenuBar:true}}:(outside(url),{action:'deny'}));
  win.webContents.on('will-navigate',(event,url)=>{if(!url.startsWith(`${origin}/`)){event.preventDefault();outside(url);}});
  win.loadURL(`${origin}/`);
}
// Updates come from the GitHub releases named in the build. Nothing is downloaded until the user asks:
// the installer is large and many people pay for their data.
function setUpUpdates(){
  const {autoUpdater}=electronUpdater;
  autoUpdater.autoDownload=false;autoUpdater.autoInstallOnAppQuit=true;autoUpdater.allowDowngrade=false;
  autoUpdater.on('error',error=>console.error('Update:',error?.message||error));
  autoUpdater.on('download-progress',({percent})=>win?.webContents.send('updates:progress',percent));
  const handle=(name,action)=>ipcMain.handle(`updates:${name}`,event=>{
    if(!event.senderFrame?.url.startsWith(`${origin}/`))throw new Error('Not allowed.');
    return action();
  });
  handle('version',()=>app.getVersion());
  handle('check',async()=>{
    if(!app.isPackaged)return null;
    const result=await autoUpdater.checkForUpdates();
    return result?.isUpdateAvailable?{version:result.updateInfo.version,size:result.updateInfo.files?.[0]?.size||0}:null;
  });
  handle('download',async()=>{await autoUpdater.downloadUpdate();});
  handle('install',()=>{setImmediate(()=>autoUpdater.quitAndInstall(true,true));});
}
if(!app.requestSingleInstanceLock())app.quit();
else{
  app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus();}});
  app.on('window-all-closed',()=>app.quit());
  app.on('before-quit',()=>{server?.close();server?.closeAllConnections();}); // also stops a reading in progress
  app.whenReady().then(async()=>{
    try{origin=`http://127.0.0.1:${await listen(FIRST_PORT)}`;}
    catch(error){dialog.showErrorBox('Solfa Studio could not start',error.message);app.quit();return;}
    // Only the app's own page may use the microphone (Tuner); everything else is refused.
    const allowed=(permission,url)=>String(url||'').startsWith(origin)&&['media','clipboard-sanitized-write','fullscreen'].includes(permission);
    session.defaultSession.setPermissionRequestHandler((contents,permission,done)=>done(allowed(permission,contents?.getURL())));
    session.defaultSession.setPermissionCheckHandler((contents,permission,requesting)=>allowed(permission,requesting));
    setUpUpdates();
    openWindow();
  });
}
