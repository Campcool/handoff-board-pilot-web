'use strict';
if('serviceWorker' in navigator) void navigator.serviceWorker.register(new URL('sw.js',document.baseURI),{scope:'./'}).catch(()=>{});
const installDialog=$('installDlg'), installButton=$('pwaInstall'), installState=$('installState');
let flowInstall=null, justInstalled=false;
const onHomeScreen=()=>justInstalled||navigator.standalone===true||window.matchMedia('(display-mode: standalone)').matches;
function updateInstallHelp(){
 const installed=onHomeScreen();
 installState.hidden=!installed;
 installState.textContent=installed?'SGUT Flow 已加入主畫面。':'';
 $('installSteps').hidden=installed;
 installButton.hidden=installed||!flowInstall;
}
for(const id of ['workLogoInstall','loginLogoInstall']) $(id).onclick=()=>{
 updateInstallHelp();
 if(!installDialog.open)installDialog.showModal();
};
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();flowInstall=e;updateInstallHelp();});
window.addEventListener('appinstalled',()=>{justInstalled=true;flowInstall=null;updateInstallHelp();});
installButton.onclick=async()=>{
 const request=flowInstall;
 if(!request)return;
 flowInstall=null;
 installButton.disabled=true;
 try{await request.prompt();const choice=await request.userChoice;if(choice?.outcome==='accepted')justInstalled=true;}catch{}
 finally{updateInstallHelp();installButton.disabled=false;}
};
function afterFlowBoard(){}
function refreshFlowPush(){}
