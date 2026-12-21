// Update checker for the installed apps. The Windows shell does its own download (window.solfaUpdates, from
// desktop/preload.cjs); Android opens the new APK's download link. The web version updates through its service worker.
export const REPO='JairusMartinNii/solfa-studio'; // The public GitHub repository that holds the releases and the source code.
const DISMISSED_KEY='solfa-update-dismissed';

const parts=version=>/^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(version||'').trim())?.slice(1).map(Number);
export function newerVersion(candidate,current){
  const a=parts(candidate),b=parts(current);
  if(!a||!b)return false;
  for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i];
  return false;
}
// Reads GitHub's "latest release" answer. Only an APK from our own repository is ever offered.
export function androidUpdate(release,current,repo=REPO){
  const version=String(release?.tag_name||'').replace(/^v/,'');
  if(!newerVersion(version,current))return null;
  const apk=(release.assets||[]).find(asset=>/\.apk$/i.test(asset?.name||'')&&String(asset.browser_download_url||'').startsWith(`https://github.com/${repo}/releases/download/`));
  const digest=/^sha256:([a-f\d]{64})$/i.exec(String(apk?.digest||''))?.[1]?.toLowerCase()||'';
  if(!apk)return null;
  return {version,size:Number(apk.size)||0,url:apk.browser_download_url,...(digest?{sha256:digest}:{})};
}
const megabytes=size=>`${Math.max(1,Math.round(size/1e6))} MB`;

function androidUpdater(plugin){
  let current='';
  return {
    async version(){current=(await plugin.getAppVersion()).version;return current;},
    async check(){
      const response=await fetch(`https://api.github.com/repos/${REPO}/releases/latest`,{headers:{Accept:'application/vnd.github+json'},cache:'no-store'});
      if(response.status===404)return null; // nothing released yet
      if(!response.ok)throw new Error(`GitHub answered ${response.status}.`);
      return androidUpdate(await response.json(),current);
    },
    async download(update,onProgress){
      const listener=await plugin.addListener('updateDownloadProgress',onProgress);
      try{return await plugin.downloadUpdate({url:update.url,version:update.version,size:update.size,sha256:update.sha256});}
      finally{await listener.remove();}
    },
    install(path){return plugin.installUpdate({path});}
  };
}
export async function startUpdates({isNativeAndroid,nativePlugin}){
  const $=id=>document.getElementById(id),desktop=window.solfaUpdates;
  const android=isNativeAndroid&&nativePlugin?androidUpdater(nativePlugin):null,updater=desktop||android;
  if(!updater)return;
  let update=null,downloaded=false,androidPath='';
  const show=(title,detail)=>{$('update-title').textContent=title;$('update-detail').textContent=detail;$('update-card').hidden=false;};
  const offer=()=>{
    $('update-go').hidden=Boolean(update.url&&!android);$('update-link').hidden=Boolean(android||!update.url);
    if(update.url&&!android)$('update-link').href=update.url;
    if(android){$('update-go').textContent='Update now';show('New update available',`Download the ${megabytes(update.size)} update here. Android will ask you to approve installation.`);}
    else show('New update available',update.url
      ?`The download is ${megabytes(update.size)}. When it finishes, open the file to install it over this version. Your work is kept.`
      :`The download is up to ${megabytes(update.size)}. You can keep working while it downloads.`);
  };
  const check=async manual=>{
    if(downloaded||$('update-go').disabled)return;
    if(manual)$('update-status').textContent='Checking…';
    try{
      update=await updater.check();
      let dismissed='';try{dismissed=localStorage.getItem(DISMISSED_KEY)||'';}catch{}
      if(update&&(manual||dismissed!==update.version))offer();
      if(manual)$('update-status').textContent=update?'A new update is available on the Score page.':'You have the latest version.';
    }catch{if(manual)$('update-status').textContent='Could not check. Connect to the internet and try again.';} // Offline at start-up is normal, so stay quiet.
  };
  $('update-check').onclick=()=>check(true);
  $('update-later').onclick=()=>{$('update-card').hidden=true;try{localStorage.setItem(DISMISSED_KEY,update?.version||'');}catch{}};
  $('update-go').onclick=async()=>{
    if(android){
      $('update-go').disabled=true;$('update-later').hidden=true;
      try{
        if(!androidPath){show('Downloading update','Preparing download…');const result=await updater.download(update,progress=>show('Downloading update',`${Math.round(progress.percent||0)}% downloaded`));androidPath=result.path;}
        $('update-go').textContent='Install update';
        const result=await updater.install(androidPath);
        show(result.settingsOpened?'Allow Solfa Studio to install updates':'Confirm the update',result.settingsOpened?'Enable “Allow from this source”, return here, and tap Install update.':'Android’s installer will ask you to approve the update. Your saved work is kept.');
      }catch(error){show('The update could not be installed',error.message||'Check your connection and try again.');}
      finally{$('update-go').disabled=false;$('update-later').hidden=false;}
      return;
    }
    if(downloaded){desktop.install();return;}
    $('update-go').disabled=true;$('update-later').hidden=true;
    show('Downloading the update','Starting…');
    try{
      await desktop.download();
      downloaded=true;$('update-go').textContent='Restart now';$('update-later').hidden=false;
      show('Update ready','Restart to finish, or it installs when you close the app.');
    }catch{$('update-later').hidden=false;show('The update could not be downloaded','Check your internet connection and try again.');}
    $('update-go').disabled=false;
  };
  desktop?.onProgress(percent=>{if(!downloaded)$('update-detail').textContent=`${Math.round(percent)}% downloaded`;});
  try{$('app-version').textContent=`Version ${await updater.version()}`;}catch{return;}
  $('version-line').hidden=false;
  check(false);
}
