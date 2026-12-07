'use strict';
const fragment=new URLSearchParams(location.hash.slice(1));
let activation=fragment.get('activate')||'';
const extensionHint=fragment.get('extension')||'';
if(location.hash)history.replaceState(null,'',location.pathname+location.search);
// Pasting the original link into the open login tab can be a fragment-only navigation.
window.addEventListener('hashchange',()=>{
 if(!$('loginPanel').hidden&&new URLSearchParams(location.hash.slice(1)).has('activate'))location.reload();
});
let busy=false,lastInvite='';
const pass=$('loginPass');
function clearDispatchReceipt(){
 $('recentDispatch').hidden=true;$('recentDispatch').textContent='';$('recentDispatch').onclick=null;$('toast').textContent='';
}
function entry(){
 clearDispatchReceipt();
 $('sessionPanel').hidden=true;$('workMast').hidden=true;$('loginPanel').hidden=false;$('workspace').hidden=true;$('accountMenu').hidden=true;
 $('loginError').textContent='';$('loginForm').reset();
 const first=!!activation;
 $('loginHint').hidden=!first;
 pass.type='password';$('togglePass').textContent='顯示';$('togglePass').setAttribute('aria-pressed','false');
 pass.autocomplete=first?'one-time-code':'current-password';pass.inputMode=first?'numeric':'text';
 $('activateFields').hidden=!first;$('activateNewPass').required=first;$('activateConfirm').required=first;
 $('loginPassLabel').textContent=first?'初始密碼（分機）':'密碼';
 $('loginNext').textContent=first?'設定並登入':'登入';
}
async function openBoard(u, progress){
 clearDispatchReceipt();nextScheduleSync=0;
 const [r, defaults]=await Promise.all([fetchBoard(true,u.role),
  ['admin','lead'].includes(u.role)?api('assignment-defaults').catch(()=>null):null]);
 progress?.(67);
 assignmentDefaults=defaults?.rows||{};assignmentDefaultsAvailable=!(['admin','lead'].includes(u.role))||!!defaults?.rows;
 await clearPriorDeviceOwner(u.id);
 user=u;role=u.role==='admin'?'dispatch':u.role==='lead'?'lead':u.role==='manager'?'manager':u.role==='reviewer'?'reviewer':'staff';
 showSchedules(false);clearFilters();resetWorkSearch();setBoardData(r);showSync(r.scheduleFailure?'定期工單暫時未能檢查，可按「重新整理」重試。':'');
 $('sessionPanel').hidden=true;$('workMast').hidden=false;$('loginPanel').hidden=true;$('workspace').hidden=false;$('accountMenu').hidden=false;$('accountMenu').textContent=u.surname+'｜帳號';
 $('manage').hidden=u.role!=='admin';$('openSchedules').hidden=u.role!=='admin';resetCalendar();
 resetHistoryView();resetPersonalReminders();if(['staff','admin','reviewer'].includes(u.role))loadPersonalReminders(true);
 render();progress?.(100);afterFlowBoard(u);$('workspace').focus({preventScroll:true});
}
function removeBoard(){
 clearDeviceBadge();
 clearDispatchReceipt();resetCalendar();
 tasks=[];staff=[];current='';clearPhoto();user=null;resetWorkSearch();resetHistoryView();resetPersonalReminders();clearFilters();$('list').replaceChildren();$('detailBody').replaceChildren();
 for(const dlg of document.querySelectorAll('dialog[open]'))dlg.close();
}
async function expireSession(){setFlowToken('');removeBoard();entry();$('loginError').textContent='登入已到期，請重新登入。';}
$('togglePass').onclick=()=>{
 pass.type=pass.type==='password'?'text':'password';
 $('togglePass').textContent=pass.type==='password'?'顯示':'隱藏';$('togglePass').setAttribute('aria-pressed',String(pass.type==='text'));
};
$('loginForm').onsubmit=async e=>{
 e.preventDefault();if(busy)return;
 const extension=extensionHint,password=$('activateNewPass').value;
 const report=t=>{$('loginError').textContent=t;};
 if(activation&&!/^\d{3,8}$/.test(extension)){report('連結不完整。請回到原訊息複製完整連結，再用 Chrome 或 Safari 開啟。');return;}
 if(activation&&password!==$('activateConfirm').value){report('兩次輸入的新密碼不一致。');return;}
 busy=true;$('loginNext').disabled=true;report('');
 try{
  const r=activation?await api('activate',{extension,initialPassword:pass.value,password,token:activation}):await api('login',{password:pass.value});
  setFlowToken(r.token);activation='';pass.value='';$('activateNewPass').value='';$('activateConfirm').value='';
  await openBoard(r.user);
 }catch(e){report(e.message);}
 finally{busy=false;$('loginNext').disabled=false;}
};
$('accountMenu').onclick=()=>{
 if(!user)return;
 $('who').textContent=user.surname+'｜'+({admin:'管理員',lead:'派單主管',staff:'承辦人',manager:'唯讀主管',reviewer:'承辦暨協助驗收'}[user.role]||'使用者');
 $('pwForm').reset();$('pwError').textContent='';$('accountDlg').showModal();
};
$('pwForm').onsubmit=async e=>{
 e.preventDefault();if(busy)return;busy=true;
 const b=e.submitter;b.disabled=true;$('pwError').textContent='';
 try{const r=await api('password',{current:$('currentPass').value,password:$('newPass').value});await cancelDeviceSubscription().catch(()=>{});setFlowToken(r.token);$('accountDlg').close();e.target.reset();toast('密碼已更新，其他裝置已登出。');}
 catch(e){$('pwError').textContent=e.message;}
 finally{busy=false;b.disabled=false;}
};
$('logout').onclick=async()=>{
 if(busy)return;busy=true;$('logout').disabled=true;
 try{await cancelDeviceSubscription();}catch{}
 try{await api('logout',{});}catch{}
 finally{setFlowToken('');removeBoard();entry();busy=false;$('logout').disabled=false;pass.focus();}
};
async function listAccounts(){
 const r=await api('accounts');
 $('accountList').innerHTML=r.users.map(u=>'<div class="account-row"><div><strong>'+esc(u.label)+'</strong><small>'+(u.role==='lead'?'派單主管':u.role==='manager'?'主管唯讀':u.role==='reviewer'?'承辦暨協助驗收':'承辦同仁')+' · '+(u.ready?'已啟用':'待啟用')+'</small></div><button type="button" class="secondary" data-reset-user="'+esc(u.id)+'">'+(u.ready?'重置':'產生啟用連結')+'</button></div>').join('')||'<p class="muted">尚無其他帳號。</p>';
}
$('manage').onclick=async()=>{
 const b=$('manage');b.disabled=true;
 try{await listAccounts();$('accountDlg').close();$('oneTime').textContent='';$('copyInvite').hidden=true;lastInvite='';$('manageDlg').showModal();}
 catch(e){toast(e.message);}finally{b.disabled=false;}
};
$('accountList').onclick=async e=>{
 const b=e.target.closest('[data-reset-user]');if(!b||busy||!confirm('要重新產生一次性設定連結？這會讓舊密碼和既有登入失效。'))return;
 busy=true;b.disabled=true;lastInvite='';$('copyInvite').hidden=true;$('oneTime').textContent='';
 const requestedAt=Date.now();
 try{const r=await api('reset',{id:b.dataset.resetUser});lastInvite=r.url;
  const minutes=r.expiresInMinutes;
  const expiry=Number.isFinite(minutes)&&minutes>0
   ?new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(requestedAt+minutes*60000)
   :'';
  $('oneTime').textContent=(expiry?'預估台北時間 '+expiry+' 到期。':'')+'一次有效，請私下交給本人：'+r.url;$('oneTime').className='code-box';$('copyInvite').hidden=false;await listAccounts();$('copyInvite').focus();}
 catch(e){$('oneTime').textContent=e.message;}finally{busy=false;b.disabled=false;}
};
$('copyInvite').onclick=async()=>{try{await navigator.clipboard.writeText(lastInvite);toast('已複製設定連結。');}catch{toast('可長按上方連結選取。');}};
$('manageDlg').addEventListener('close',()=>{$('oneTime').textContent='';lastInvite='';$('copyInvite').hidden=true;});
let restoring=false;
function setSessionProgress(n){$('sessionProgress').value=n;$('sessionPercent').textContent=n+'%';}
async function restoreSession(){
 if(restoring)return;
 if(!flowToken||activation){entry();return;}
 restoring=true;
 $('sessionPanel').hidden=false;$('loginPanel').hidden=true;
 $('sessionStatus').textContent='更新資料中…';$('sessionActions').hidden=true;$('sessionMeter').hidden=false;setSessionProgress(0);
 try{
  const state=await api('state');
  if(!state.user){await expireSession();return;}
  setSessionProgress(33);
  await openBoard(state.user,setSessionProgress);
 }catch(e){
  if(e.status===401){await expireSession();return;}
  // A connection failure is not a logout. Keep the token so retry can resume it.
  $('sessionStatus').textContent='暫時連不到交辦通。確認網路後可以重試。';
  $('sessionActions').hidden=false;$('sessionMeter').hidden=true;
 }finally{restoring=false;}
}
$('sessionRetry').onclick=()=>void restoreSession();
$('sessionUsePassword').onclick=()=>{
 if(restoring)return;
 setFlowToken('');entry();pass.focus();
};
void restoreSession();
setInterval(()=>{if(!busy&&!document.hidden)refreshBoard();},20000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!busy)refreshBoard();});
