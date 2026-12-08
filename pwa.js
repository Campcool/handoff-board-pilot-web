'use strict';
const swRegistration='serviceWorker' in navigator
 ? navigator.serviceWorker.register(new URL('sw.js',document.baseURI),{scope:'./'}).catch(()=>null)
 : Promise.resolve(null);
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
let deviceRevision=0,deviceBusy=false,deviceFeedback=null;
const pushOwnerKey='sgut-flow-push-device-user',pushPendingKey='sgut-flow-push-pending';
const proofPattern=/^[a-f0-9]{64}$/;
const verificationSignals=new Map();
function saveDeviceOwner(value){try{if(value)localStorage.setItem(pushOwnerKey,value);else localStorage.removeItem(pushOwnerKey);}catch{}}
function savePendingDevice(userId, until){
 try{if(until)sessionStorage.setItem(pushPendingKey,JSON.stringify({userId,until}));else sessionStorage.removeItem(pushPendingKey);}catch{}
}
function pendingDeviceUntil(userId){
 try{const v=JSON.parse(sessionStorage.getItem(pushPendingKey));if(v?.userId===userId&&Number.isSafeInteger(v.until)&&v.until>Date.now()&&v.until-Date.now()<=120000)return v.until;}catch{}
 return 0;
}
function collectVerification(proof){
 if(!proofPattern.test(proof||''))return;
 verificationSignals.set(proof,Date.now());
 if(verificationSignals.size>6)verificationSignals.delete(verificationSignals.keys().next().value);
}
async function clearPriorDeviceOwner(id){
 let last=null;try{last=localStorage.getItem(pushOwnerKey);}catch{}
 if(last&&last!==id)await cancelDeviceSubscription().catch(()=>{});
}
const deviceSupport=()=>('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);
const notePause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function activePushWorker(){
 const reg=await Promise.race([swRegistration,notePause(5500).then(()=>null)]);
 if(!reg)throw Error('裝置通知元件尚未就緒。請關閉交辦通再重新開啟。');
 if(reg.active)return reg;
 const active=await Promise.race([navigator.serviceWorker.ready,notePause(5500).then(()=>null)]);
 if(!active?.active)throw Error('裝置通知元件尚未就緒。請關閉交辦通再重新開啟。');
 return active;
}
async function cancelDeviceSubscription(){
 const reg=await navigator.serviceWorker?.getRegistration();
 const sub=await reg?.pushManager?.getSubscription();
 if(sub)await sub.unsubscribe();
 for(const n of await reg?.getNotifications()||[])n.close();
 saveDeviceOwner(null);savePendingDevice(null,0);verificationSignals.clear();deviceFeedback=null;
}
function clearDeviceBadge(){
 ++deviceRevision;deviceFeedback=null;$('actionCount').textContent='讀取中';
 void navigator.clearAppBadge?.().catch(()=>{});
}
function deviceMessage(message,mode='info'){
 $('deviceStatus').textContent=message;
 $('deviceStatus').dataset.mode=mode;
}
function showDeviceButtons({supported=false,bound=false,sub=false,upgrade=false,permission=null,configKnown=false}={}){
 const enable=$('enableNotice'),test=$('testNotice'),stop=$('disableNotice');
 enable.textContent=upgrade?'啟用工單通知':sub&&!bound?'重新驗證裝置':'開啟推播';
 enable.hidden=bound&&!upgrade;
 enable.disabled=deviceBusy||!supported||permission==='denied';
 test.hidden=false;
 test.disabled=deviceBusy||!bound;
 stop.hidden=!sub;
 stop.disabled=deviceBusy||!sub;
 $('testNotice').classList.toggle('primary',bound&&!upgrade);
 $('testNotice').classList.toggle('secondary',!bound||upgrade);
 $('testNoticeHelp').hidden=bound||deviceBusy||(!supported&&configKnown);
 if(!$('testNoticeHelp').hidden)$('testNoticeHelp').textContent=permission==='denied'?'請先到瀏覽器設定允許這個網站傳送通知。':'這台裝置完成驗證後，就能傳送測試通知。';
 $('deviceActions').setAttribute('aria-busy',String(deviceBusy));
 $('checkAgain').disabled=deviceBusy;
}
async function refreshFlowPush(){
 const identity=user;if(!identity)return;
 const revision=++deviceRevision,valid=()=>user===identity&&revision===deviceRevision;
 let supported=deviceSupport(),reg=null,sub=null,permission=supported?Notification.permission:null,configKnown=false;
 try{
  const config=await api('push/config');if(!valid())return;
  configKnown=true;
  if(!Number.isSafeInteger(config.count)||config.count<0)throw Error('角標暫時無法取得。');
  $('actionCount').textContent='本人待處理 '+config.count+' 件';
  void (config.count?navigator.setAppBadge?.(config.count):navigator.clearAppBadge?.())?.catch(()=>{});
  supported=supported&&config.enabled;
  reg=supported?await navigator.serviceWorker.getRegistration():null;
  sub=await reg?.pushManager?.getSubscription()||null;
  const status=sub?await api('push/status',{endpoint:sub.endpoint}):null;
  const bound=permission==='granted'&&!!status?.enabled;
  if(!valid())return;
  renderChecks({ready:!!reg?.active,bound,state:status?.testState||'none'});
  if(bound){saveDeviceOwner(identity.id);savePendingDevice(null,0);}
  const upgrade=config.business===true&&bound&&status?.business!==true;
  $('deviceScope').textContent=config.business===true?(config.appointment===true?'自願開啟後，可接收工單與預約推播。預約採背景排程試行，可能延遲。':'自願開啟後，可接收本人相關的派單、改派或待驗收通知。預約背景提醒尚未開放。'):'目前只提供本人主動發送的測試通知。';
  showDeviceButtons({supported,bound,sub:!!sub,upgrade,permission,configKnown});
  if(!deviceBusy){
   const feedback=deviceFeedback?.user===identity.id?deviceFeedback:null;
   if(feedback)deviceMessage(feedback.message,feedback.mode);
   else if(permission==='denied')deviceMessage('通知已封鎖。請在手機與瀏覽器設定中允許交辦通，再按「重新檢查」。','warning');
   else if(bound)deviceMessage('裝置已綁定，可傳送測試通知。','success');
   else if(!supported)deviceMessage('這個環境目前無法啟用推播。','warning');
   else if(pendingDeviceUntil(identity.id))deviceMessage('正在等候裝置驗證通知。若已收到，請點擊該通知。');
   else if(sub)deviceMessage('通知權限已允許，但這台裝置還沒綁定。請按「重新驗證裝置」。','warning');
   else if(permission==='granted')deviceMessage('通知權限已允許。請按「開啟推播」，把這台裝置與帳號綁定。');
   else deviceMessage('可自願開啟這台裝置的通知。');
  }
 }catch(e){if(valid()){
  renderChecks({ready:reg?!!reg.active:undefined});
  // Refresh errors must not leave a stale, apparently usable test button.
  showDeviceButtons({supported,bound:false,sub:!!sub,permission,configKnown});
  if(!configKnown)$('actionCount').textContent='件數未取得';
  if(!deviceBusy){
   const feedback=deviceFeedback?.user===identity.id?deviceFeedback:null;
   deviceMessage(feedback?.message||noticeError(e),feedback?.mode||'warning');
  }
 }}
}
function noticeError(e){
 if(e.status===401)return '登入已到期，請重新登入後再開啟推播。';
 if(e.status===403)return '裝置驗證已失效。請重新檢查後再試。';
 if(e.status===409)return '這台裝置有舊的推播登記。請按「停用此裝置」後重新開啟。';
 if(e.status===429)return '嘗試次數過多，請稍候再重新驗證。';
 if(e.status===502)return '手機通知服務未接受請求。請確認網路正常，再按「重新驗證裝置」。';
 if(e.name==='NotAllowedError'||/permission denied/i.test(e.message))return '手機或瀏覽器未允許裝置推播，請在系統與網站設定允許後重試。';
 if(/registration failed|push service|aborterror/i.test(e.message))return '瀏覽器未能完成裝置推播註冊。請確認網路，並從 Chrome 或 Safari 的交辦通主畫面圖示重試。';
 return e.message||'裝置通知暫時無法設定，請重新檢查。';
}
function keyMatches(sub,key){
 const old=sub?.options?.applicationServerKey;
 return !old||new Uint8Array(old).length===key.length&&new Uint8Array(old).every((v,i)=>v===key[i]);
}
async function verifyDevice(reg,sub,same,waitMs){
 const end=Date.now()+waitMs,examined=new Set();
 do{
  if(!same())return false;
  const notes=await reg.getNotifications({tag:'flow-device-verify'}).catch(()=>[]);
  const candidates=new Map(notes.map(note=>[note.data?.proof,note]));
  for(const [proof,seen] of verificationSignals)if(Date.now()-seen<120000&&!candidates.has(proof))candidates.set(proof,null);
  for(const [proof,note] of candidates){
   if(!proofPattern.test(proof||'')||examined.has(proof))continue;
   examined.add(proof);
   if(!same())return false;
   try{
    await api('push/confirm',{endpoint:sub.endpoint,proof});
    if(!same())return false;
    verificationSignals.delete(proof);
    if(note)note.close();
    else for(const n of await reg.getNotifications({tag:'flow-device-verify'}).catch(()=>[]))if(n.data?.proof===proof)n.close();
    return true;
   }catch(e){
    // An unrelated or stale challenge cannot confirm this account/endpoint.
    if(e.status!==400&&e.status!==403&&e.status!==409)throw e;
   }
  }
  if(Date.now()>=end)break;
  await notePause(400);
 }while(Date.now()<=end+400);
 return false;
}
async function changeNotice(action,{resume=false,waitMs=24000}={}){
 if(!user||deviceBusy)return;
 const identity=user,token=flowToken,same=()=>user===identity&&token===flowToken;
 deviceBusy=true;
 if(!resume)deviceFeedback=null;
 for(const id of ['enableNotice','testNotice','disableNotice','checkAgain'])$(id).disabled=true;
 $('deviceActions').setAttribute('aria-busy','true');
 let message='',mode='info';
 try{
  if(!deviceSupport())throw Error('此環境不支援手機推播。');
  if(action==='enable'&&!resume&&Notification.permission!=='granted'&&await Notification.requestPermission()!=='granted')throw Error('通知權限未允許。請到手機或瀏覽器的網站設定允許。');
  if(!same())return;
  const reg=await activePushWorker();let sub=await reg.pushManager.getSubscription();
  if(!same())return;
  if(action==='enable'){
   if(!resume){
    deviceMessage('正在準備裝置驗證…');
    const config=await api('push/config');if(!config.enabled||!config.publicKey)throw Error('推播服務還未開放。');
    const key=Uint8Array.from(atob(config.publicKey.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
    if(!same())return;
    if(sub){
     const status=await api('push/status',{endpoint:sub.endpoint});
     if(!same())return;
     if(status?.enabled&&keyMatches(sub,key)&&(!config.business||status.business)){
      saveDeviceOwner(identity.id);savePendingDevice(null,0);message='裝置已綁定，可傳送測試通知。';mode='success';return;
     }
     if(status?.enabled)await api('push/unsubscribe',{endpoint:sub.endpoint});
     if(!keyMatches(sub,key)){await sub.unsubscribe();sub=null;}
    }
    if(!sub){
     sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
     if(!same()){await sub.unsubscribe();return;}
    }
    let started=Date.now();
    savePendingDevice(identity.id,started+120000);
    try{await api('push/subscribe',{subscription:sub.toJSON()});}
    catch(e){
     if(e.status!==409)throw e;
     // Only the local browser subscription is refreshed on a server-side conflict.
     // The API still requires fresh proof before assigning it to this account.
     if(!same())return;
     await sub.unsubscribe();
     sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
     if(!same()){await sub.unsubscribe();return;}
     started=Date.now();savePendingDevice(identity.id,started+120000);
     await api('push/subscribe',{subscription:sub.toJSON()});
    }
   }
   if(!sub||!same())return;
   deviceMessage('等待裝置驗證通知…可點擊通知返回交辦通。');
   if(await verifyDevice(reg,sub,same,waitMs)){
    if(!same())return;
    saveDeviceOwner(identity.id);savePendingDevice(null,0);
    message='裝置已綁定，現在可以傳送測試通知。';mode='success';
   }else if(!resume||waitMs>0){
    message='還沒收到裝置驗證。若通知稍後出現，點擊它可繼續；仍沒收到請重新驗證。';mode='warning';
   }
  }else if(sub){
   if(action==='test'){
    deviceMessage('正在傳送測試通知…');
    const status=await api('push/status',{endpoint:sub.endpoint});
    if(!same())return;
    if(!status?.enabled)throw Error('這台裝置尚未綁定。請先重新驗證裝置，再傳送測試。');
    await api('push/test',{endpoint:sub.endpoint});
    message='測試已送出。請在兩分鐘內點擊手機通知，才能確認這台裝置已收到。';mode='success';
   }else{
    await api('push/unsubscribe',{endpoint:sub.endpoint});
    if(!same())return;
    await cancelDeviceSubscription();
    message='已停用這台裝置的推播。';
   }
  }else if(action==='test')throw Error('這台裝置尚未綁定，請先開啟推播。');
 }catch(e){message=noticeError(e);mode='warning';}
 finally{
  deviceBusy=false;
  if(same()){
   if(message)deviceFeedback={user:identity.id,message,mode};
   await refreshFlowPush();
  }
 }
}
function resumeDeviceVerification(waitMs=0,confirmedClick=false){
 if(!user||deviceBusy||(!confirmedClick&&!pendingDeviceUntil(user.id)))return;
 void changeNotice('enable',{resume:true,waitMs});
}
for(const [key,id] of [['enable','enableNotice'],['test','testNotice'],['disable','disableNotice']])$(id).onclick=()=>changeNotice(key);
function afterFlowBoard(){
 if(pendingClick)void confirmClick();
 if(verificationSignals.size)resumeDeviceVerification(0,true);
 else if(pendingDeviceUntil(user?.id))resumeDeviceVerification(4000);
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
  ['此裝置與本人綁定',bound?pass:bound===undefined?unknown:fix,bound?'推播訂閱已與目前登入的帳號綁定。':'同意通知權限後，仍需完成這台裝置的推播驗證。'],
  ['本人點擊測試通知',state==='received'?pass:state==='rejected'||state==='expired'?fix:unknown,state==='received'?'已確認收到。':state==='pending'?'已提交，待本人在兩分鐘內點擊通知。':state==='expired'?'測試已過期，請重新傳送。':state==='rejected'?'服務未接受，請重新檢查後再試。':'請傳送測試並點擊當次通知。'],
  ['桌面角標介面','setAppBadge' in navigator?pass:unknown,'setAppBadge' in navigator?'此環境支援更新；實際顯示請看桌面。':'此環境未提供角標介面，可查看 App 內件數。']
 ];
 if(/Android/.test(navigator.userAgent))rows[4][2]+=' Android 桌面依系統與啟動器而定。';
 $('checkRows').replaceChildren(...rows.map(([label,result,hint])=>{const li=document.createElement('li');li.dataset.result=result===pass?'pass':result===fix?'fix':'unknown';const mark=document.createElement('span');mark.setAttribute('aria-hidden','true');mark.innerHTML=FlowIcons.svg(result===pass?'circle-check':result===fix?'flag':'circle-dot');li.append(mark,document.createTextNode(label+'：'+result+'。'+hint));return li;}));
}
$('deviceNotice').ontoggle=()=>{if($('deviceNotice').open)void refreshFlowPush();};
$('pushCheck').ontoggle=()=>{if($('pushCheck').open)void refreshFlowPush();};
$('checkAgain').onclick=()=>{
 deviceFeedback=null;
 if(pendingDeviceUntil(user?.id))resumeDeviceVerification();
 else void refreshFlowPush();
};
const noticeFragment=new URLSearchParams(location.hash.slice(1));
let pendingClick=noticeFragment.get('test-click');
const verificationClick=noticeFragment.get('verify-click');
if(verificationClick)collectVerification(verificationClick);
if(pendingClick||verificationClick)history.replaceState(null,'',location.pathname+location.search);
navigator.serviceWorker?.addEventListener('message',e=>{
 if(e.source!==navigator.serviceWorker.controller)return;
 if(e.data?.type==='verify-proof'){
  collectVerification(e.data.proof);
  resumeDeviceVerification(e.data.clicked?2000:0,e.data.clicked===true);
 }
 if(e.data?.type==='test-click'){pendingClick=e.data.receipt;if(user)void confirmClick();}
});
async function confirmClick(){
 const identity=user,receipt=pendingClick;pendingClick=null;
 if(!identity||!/^[a-f0-9]{64}$/.test(receipt||''))return;
 try{
  const reg=await navigator.serviceWorker.getRegistration(),sub=await reg?.pushManager?.getSubscription();
  if(!sub||user!==identity)return;
  await api('push/received',{endpoint:sub.endpoint,receipt});
  if(user===identity){deviceFeedback={user:identity.id,message:'已確認這台裝置收到本次測試通知。',mode:'success'};await refreshFlowPush();toast('已確認本人收到本次測試通知。');}
 }catch{if(user===identity)toast('此通知無法確認，請在裝置通知重新測試。');}
}
