'use strict';
if('serviceWorker' in navigator) void navigator.serviceWorker.register(new URL('sw.js',document.baseURI),{scope:'./'}).catch(()=>{});
const installDialog=$('installDlg'),installButton=$('pwaInstall'),installState=$('installState');
let flowInstall=null,promptRunning=false;
const appWindow=()=>navigator.standalone===true||window.matchMedia('(display-mode: standalone)').matches;
function updateInstallHelp(message=''){
 const inApp=appWindow();
 installState.textContent=message||(inApp?'目前是從交辦通的獨立 App 視窗開啟。':'');
 installState.hidden=!installState.textContent;
 installButton.hidden=inApp||!flowInstall;
 installButton.disabled=promptRunning;
}
for(const id of ['workLogoInstall','loginLogoInstall']) $(id).onclick=()=>{
 // A previous install event cannot tell us whether a launcher icon still exists.
 updateInstallHelp();
 if(!installDialog.open)installDialog.showModal();
};
window.addEventListener('beforeinstallprompt',e=>{
 e.preventDefault();flowInstall=e;
 if(installDialog.open&&!promptRunning)updateInstallHelp();
});
window.addEventListener('appinstalled',()=>{
 flowInstall=null;
 if(installDialog.open)updateInstallHelp('瀏覽器已完成安裝。請到主畫面或應用程式清單查看。');
});
installButton.onclick=async()=>{
 const request=flowInstall;
 if(!request||promptRunning)return;
 flowInstall=null;promptRunning=true;installButton.disabled=true;
 let confirmed=false;
 try{await request.prompt();const choice=await request.userChoice;confirmed=choice?.outcome==='accepted';}catch{}
 finally{
  promptRunning=false;
  if(installDialog.open)updateInstallHelp(confirmed?'已確認安裝。請到主畫面或應用程式清單查看。':'');
 }
};
function afterFlowBoard(){}
function refreshFlowPush(){}
