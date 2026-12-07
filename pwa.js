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
const pushOwnerKey='sgut-flow-push-device-user';
function saveDeviceOwner(value){try{if(value)localStorage.setItem(pushOwnerKey,value);else localStorage.removeItem(pushOwnerKey);}catch{}}
async function clearPriorDeviceOwner(id){
 let last=null;try{last=localStorage.getItem(pushOwnerKey);}catch{}
 if(last&&last!==id)await cancelDeviceSubscription().catch(()=>{});
}

const deviceSupport=()=>('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);
async function cancelDeviceSubscription(){
 const reg=await navigator.serviceWorker?.getRegistration();
 const sub=await reg?.pushManager?.getSubscription();
 if(sub)await sub.unsubscribe();
 for(const n of await reg?.getNotifications()||[])n.close();
 saveDeviceOwner(null);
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
  const status=sub?await api('push/status',{endpoint:sub.endpoint}):null;
  const bound=!!status?.enabled;
  if(!valid())return;
  renderChecks({ready:!!reg?.active,bound,state:status?.testState||'none'});
  if(bound)saveDeviceOwner(identity.id);
  const upgrade=config.business===true&&bound&&status?.business!==true;
  $('deviceScope').textContent=config.business===true?(config.appointment===true?'已開啟工單與預約推播。預約採背景排程試行，可能延遲。':'自願開啟後，會接收與本人有關的派單、改派或待驗收通知。預約背景提醒還未開放。'):'目前只提供本人主動發送的測試通知。';
  $('enableNotice').textContent=upgrade?'啟用工單通知':'開啟推播';
  $('enableNotice').disabled=deviceBusy||!supported||(bound&&!upgrade);
  $('testNotice').disabled=deviceBusy||!bound;$('disableNotice').disabled=deviceBusy||!sub;
  $('deviceStatus').textContent=bound?'這台裝置已啟用。':supported?'可開啟這台裝置的通知。':'這個環境目前無法啟用推播。';
 }catch(e){if(valid()){renderChecks({});$('actionCount').textContent='件數未取得';$('deviceStatus').textContent=e.message;}}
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
   if(sub){
    const status=await api('push/status',{endpoint:sub.endpoint});
    if(status?.enabled)await api('push/unsubscribe',{endpoint:sub.endpoint});
    await sub.unsubscribe();
   }
   sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
   if(user!==identity){await sub.unsubscribe();return;}
   await api('push/subscribe',{subscription:sub.toJSON()});
   $('deviceStatus').textContent='等待這台裝置收到驗證通知…';
   for(let i=0;i<40;i++){
    if(user!==identity)return;
    const notes=await reg.getNotifications({tag:'flow-device-verify'});
    const proof=notes[0]?.data?.proof;
    if(proof){await api('push/confirm',{endpoint:sub.endpoint,proof});saveDeviceOwner(identity.id);notes[0].close();return;}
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
 if(pendingClick)void confirmClick();
 void refreshFlowPush();
 const url=new URL(location.href),id=url.searchParams.get('ticket');
 if(/^GA-\d{1,10}$/.test(id||'')){url.searchParams.delete('ticket');history.replaceState(null,'',url);void openDailyTicket(id);}
}
function renderChecks({ready,bound,state}){
 const pass='已通過',fix='需要處理',unknown='無法判斷';
 const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const permission='Notification' in window?Notification.permission:null;
 const rows=[
  ['瀏覽器與 Service Worker',ready?pass:ready===undefined?unknown:fix,ready?'已就緒。':ios&&!appWindow()?'加入主畫面，再從圖示開啟。':'以支援 Web Push 的瀏覽器開啟並重新檢查。'],
  ['網站通知權限',permission==='granted'?pass:permission?fix:unknown,permission==='granted'?'已允許。':permission==='denied'?'已封鎖，請至網站與系統通知設定允許。':permission==='default'?'尚未決定。要加入時按「開啟推播」。':'此環境未提供權限狀態。'],
  ['此裝置與本人綁定',bound?pass:bound===undefined?unknown:fix,bound?'原生訂閱與目前登入階段已核對。':'請在這台裝置開啟推播，再重新檢查。'],
  ['本人點擊測試通知',state==='received'?pass:state==='rejected'||state==='expired'?fix:unknown,state==='received'?'已確認收到。':state==='pending'?'已提交，待本人在兩分鐘內點擊通知。':state==='expired'?'測試已過期，請重新傳送。':state==='rejected'?'服務未接受，請重新檢查後再試。':'請傳送測試並點擊當次通知。'],
  ['桌面角標介面','setAppBadge' in navigator?pass:unknown,'setAppBadge' in navigator?'此環境支援更新；實際顯示請看桌面。':'此環境未提供角標介面，可查看 App 內件數。']
 ];
 if(/Android/.test(navigator.userAgent))rows[4][2]+=' Android 桌面依系統與啟動器而定。';
 $('checkRows').replaceChildren(...rows.map(([label,result,hint])=>{const li=document.createElement('li');const mark=document.createElement('span');mark.setAttribute('aria-hidden','true');mark.textContent=result===pass?'✓ ':result===fix?'! ':'○ ';li.append(mark,document.createTextNode(label+'：'+result+'。'+hint));return li;}));
}
$('pushCheck').ontoggle=()=>{if($('pushCheck').open)void refreshFlowPush();};
$('checkAgain').onclick=()=>refreshFlowPush();
let pendingClick=new URLSearchParams(location.hash.slice(1)).get('test-click');
if(pendingClick)history.replaceState(null,'',location.pathname+location.search);
navigator.serviceWorker?.addEventListener('message',e=>{
 if(e.source!==navigator.serviceWorker.controller||e.data?.type!=='test-click')return;
 pendingClick=e.data.receipt;if(user)void confirmClick();
});
async function confirmClick(){
 const identity=user,receipt=pendingClick;pendingClick=null;
 if(!identity||!/^[a-f0-9]{64}$/.test(receipt||''))return;
 try{
  const reg=await navigator.serviceWorker.getRegistration(),sub=await reg?.pushManager?.getSubscription();
  if(!sub||user!==identity)return;
  await api('push/received',{endpoint:sub.endpoint,receipt});
  if(user===identity){await refreshFlowPush();toast('已確認本人收到本次測試通知。');}
 }catch{if(user===identity)toast('此通知無法確認，請在裝置通知重新測試。');}
}
