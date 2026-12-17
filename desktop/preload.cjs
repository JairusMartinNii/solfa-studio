// The only bridge between the app's page and Windows: checking for, downloading and installing updates.
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('solfaUpdates',{
  version:()=>ipcRenderer.invoke('updates:version'),
  check:()=>ipcRenderer.invoke('updates:check'),
  download:()=>ipcRenderer.invoke('updates:download'),
  install:()=>ipcRenderer.invoke('updates:install'),
  onProgress:listener=>{ipcRenderer.on('updates:progress',(event,percent)=>listener(percent));}
});
