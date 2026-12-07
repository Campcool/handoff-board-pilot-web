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
let deviceRevision=0,deviceBusy=false;
const deviceSupport=()=>('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);
async function cancelDeviceSubscription(){
 const reg=await navigator.serviceWorker?.getRegistration();
 const sub=await reg?.pushManager?.getSubscription();
 if(sub)await sub.unsubscribe();
 for(const n of await reg?.getNotifications()||[])n.close();
}
function clearDeviceBadge(){
 ++deviceRevision;$('actionCount').textContent='讀取中';
 void navigator.clearAppBadge?.().catch(()=>{});
}
async function refreshFlowPush(){
 const identity=user;if(!identity)return;
 const revision=++deviceRevision,valid=()=>user===identity&&revision===deviceRevision;
 try{
  const config=await api('push/config');if(!valid())return;
  if(!Number.isSafeInteger(config.count)||config.count<0)throw Error('角標暫時無法取得。');
  $('actionCount').textContent='本人待處理 '+config.count+' 件';
  void (config.count?navigator.setAppBadge?.(config.count):navigator.clearAppBadge?.())?.catch(()=>{});
  const supported=deviceSupport()&&config.enabled;
  const reg=supported?await navigator.serviceWorker.getRegistration():null;
  const sub=await reg?.pushManager.getSubscription();
  const bound=sub&&(await api('push/status',{endpoint:sub.endpoint})).enabled;
  if(!valid())return;
  $('enableNotice').disabled=deviceBusy||!supported||!!bound;
  $('testNotice').disabled=deviceBusy||!bound;$('disableNotice').disabled=deviceBusy||!sub;
  $('deviceStatus').textContent=bound?'這台裝置已啟用。':supported?'可開啟這台裝置的通知。':'這個環境目前無法啟用推播。';
 }catch(e){if(valid()){$('actionCount').textContent='件數未取得';$('deviceStatus').textContent=e.message;}}
}
async function changeNotice(action){
 if(!user||deviceBusy)return;const identity=user;deviceBusy=true;
 let message='';
 try{
  if(action==='enable'&&await Notification.requestPermission()!=='granted')throw Error('未取得通知權限。');
  const reg=await navigator.serviceWorker.ready;let sub=await reg.pushManager.getSubscription();
  if(user!==identity)return;
  if(action==='enable'){
   const config=await api('push/config');if(!config.enabled)throw Error('推播尚未設定。');
   const key=Uint8Array.from(atob(config.publicKey.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
   if(sub)await sub.unsubscribe();
   sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
   if(user!==identity){await sub.unsubscribe();return;}
   await api('push/subscribe',{subscription:sub.toJSON()});
   $('deviceStatus').textContent='等待這台裝置收到驗證通知…';
   for(let i=0;i<40;i++){
    if(user!==identity)return;
    const notes=await reg.getNotifications({tag:'flow-device-verify'});
    const proof=notes[0]?.data?.proof;
    if(proof){await api('push/confirm',{endpoint:sub.endpoint,proof});notes[0].close();return;}
    await new Promise(resolve=>setTimeout(resolve,500));
   }
   throw Error('裝置未收到驗證通知，請重新開啟推播。');
  }else if(sub){
   await api(action==='test'?'push/test':'push/unsubscribe',{endpoint:sub.endpoint});
   if(action==='disable')await cancelDeviceSubscription();else message='通知服務已接受，請到通知中心確認送達。';
  }
 }catch(e){message=/permission denied|registration failed/i.test(e.message)?'瀏覽器未能完成裝置推播註冊。請確認已允許通知，並使用支援推播的瀏覽器。':e.message;}finally{deviceBusy=false;if(user===identity){await refreshFlowPush();if(message&&user===identity)$('deviceStatus').textContent=message;}}
}
for(const [key,id] of [['enable','enableNotice'],['test','testNotice'],['disable','disableNotice']])$(id).onclick=()=>changeNotice(key);
function afterFlowBoard(){
 void refreshFlowPush();
 const url=new URL(location.href),id=url.searchParams.get('ticket');
 if(/^GA-\d{1,10}$/.test(id||'')){url.searchParams.delete('ticket');history.replaceState(null,'',url);void openDailyTicket(id);}
}
