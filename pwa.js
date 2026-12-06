'use strict';
// Never cache credentials, photos or ticket requests.
if('serviceWorker'in navigator)void navigator.serviceWorker.register(new URL('sw.js',document.baseURI),{scope:'./'}).catch(()=>{});
let flowInstall=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();flowInstall=e;$('pwaInstall').hidden=false;});
window.addEventListener('appinstalled',()=>{$('pwaInstall').hidden=true;flowInstall=null;});
$('pwaInstall').onclick=async()=>{if(flowInstall){await flowInstall.prompt();flowInstall=null;$('pwaInstall').hidden=true;}};
function afterFlowBoard(){$('pushPanel').hidden=false;}
function refreshFlowPush(){}
