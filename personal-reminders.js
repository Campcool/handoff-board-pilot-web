'use strict';
const ruleNames={day:'提前幾天',hour:'提前幾小時',now:'預約當下'};
let reminderState={rules:[],overrides:{},active:[]}, reminderTicket=null, reminderRows=[], reminderBusy=false, loadingReminders=null, reminderChecked=0, reminderFocus=null, reminderRevision=0;
function resetPersonalReminders(){
 reminderRevision++;reminderState={rules:[],overrides:{},active:[]};reminderTicket=null;reminderChecked=0;loadingReminders=null;$('myReminderItems').replaceChildren();$('myReminders').hidden=true;
}
function reminderLabel(r){return r.unit==='now'?'預約時間已到':'提前 '+r.amount+(r.unit==='day'?' 天':' 小時');}
function showPersonalReminders(){
 const box=$('myReminders'),list=$('myReminderItems');
 if(!['staff','admin','reviewer'].includes(user?.role)||!reminderState.active.length){box.hidden=true;list.replaceChildren();return;}
 const previous=document.activeElement?.dataset?.seenReminder;
 const html=reminderState.active.map(r=>'<article class="my-reminder"><div><strong>'+esc(r.title)+'</strong><p>'+esc(r.appointment)+'｜'+esc(reminderLabel(r.rule))+(r.ticket?'':'｜工單尚未開立')+'</p></div><div class="buttonrow">'+(r.ticket?'<button type="button" class="secondary" data-reminder-ticket="'+esc(r.ticket)+'">看工單</button>':'')+'<button type="button" class="link" data-seen-reminder="'+esc(r.key)+'">知道了</button></div></article>').join('');
 if(list.innerHTML!==html){
  list.innerHTML=html;if(previous)Array.from(list.querySelectorAll('[data-seen-reminder]')).find(b=>b.dataset.seenReminder===previous)?.focus({preventScroll:true});
 }
 box.hidden=false;
}
async function loadPersonalReminders(force=false){
 if(!user||!['staff','admin','reviewer'].includes(user.role)||loadingReminders||(!force&&Date.now()-reminderChecked<15_000))return;
 const currentUser=user,rev=reminderRevision,request=api('reminders');loadingReminders=request;
 try{const r=await request;if(user===currentUser&&rev===reminderRevision){reminderChecked=Date.now();reminderState=r;showPersonalReminders();}}
 catch(e){if(user===currentUser&&rev===reminderRevision){
  $('myReminders').hidden=false;
  $('myReminderItems').replaceChildren(dailyButton('個人提醒讀取失敗，點此重試',()=>loadPersonalReminders(true)));
 }}
 finally{if(loadingReminders===request)loadingReminders=null;}
}
$('myReminderItems').onclick=async e=>{
 const ticket=e.target.closest('[data-reminder-ticket]');if(ticket){openDailyTicket(ticket.dataset.reminderTicket);return;}
 const seen=e.target.closest('[data-seen-reminder]');if(!seen||seen.disabled)return;
 seen.disabled=true;const identity=user;++reminderRevision;
 try{const result=await api('reminders',{action:'seen',key:seen.dataset.seenReminder});if(user!==identity)return;++reminderRevision;reminderState=result;showPersonalReminders();if(!$('myReminders').hidden)$('myReminderItems').querySelector('button')?.focus({preventScroll:true});else $('personalReminderSettings').focus({preventScroll:true});}
 catch(e){toast(e.message);}finally{seen.disabled=false;}
};
function drawRules(){
 $('reminderFormRows').innerHTML=reminderRows.map((r,i)=>'<div class="reminder-rule"><label for="rem-unit-'+i+'">提醒 '+(i+1)+'</label><select id="rem-unit-'+i+'" data-rule-unit="'+i+'">'+Object.entries(ruleNames).map(([unit,label])=>'<option value="'+unit+'"'+(unit===r.unit?' selected':'')+'>'+label+'</option>').join('')+'</select><input aria-label="提前數量 '+(i+1)+'" type="number" min="1" max="'+(r.unit==='day'?30:72)+'" required value="'+(r.amount||1)+'" data-rule-amount="'+i+'"'+(r.unit==='now'?' hidden disabled':'')+'><button type="button" class="link" data-rule-delete="'+i+'" aria-label="移除提醒 '+(i+1)+'">移除</button></div>').join('')||'<p class="read-only">沒有設定提醒。</p>';
 $('reminderAdd').disabled=reminderRows.length>=5;
}
async function openPersonalReminder(ticket=null){
 if(!['staff','admin','reviewer'].includes(user?.role))return;
 reminderFocus=document.activeElement;
 await Promise.resolve(loadingReminders??loadPersonalReminders(true)).catch(()=>{});
 reminderTicket=ticket?.id??null;
 $('reminderDialogTitle').textContent=ticket?'這張工單的提醒':'我的提醒設定';
 $('reminderHint').textContent=(ticket?ticket.title+'｜'+ticket.appointment+'。這張工單的設定只影響你。':'這些時間預設套用到你的每張預約工單。')+' 此版在交辦通內顯示，不會送到手機通知或 Email。';
 $('reminderError').textContent='';
 $('reminderInherit').hidden=!ticket||!Object.hasOwn(reminderState.overrides,reminderTicket);
 reminderRows=(reminderState.overrides[reminderTicket]??reminderState.rules).map(r=>({...r}));
 drawRules();$('reminderDlg').showModal();$('reminderClose').focus();
}
$('personalReminderSettings').onclick=()=>openPersonalReminder();
$('reminderClose').onclick=()=>{if(!reminderBusy)$('reminderDlg').close();};
$('reminderDlg').addEventListener('close',()=>{reminderFocus?.focus({preventScroll:true});});
$('reminderDlg').addEventListener('cancel',e=>{if(reminderBusy)e.preventDefault();});
$('reminderFormRows').onchange=e=>{
 if(e.target.dataset.ruleUnit!==undefined){
  const i=Number(e.target.dataset.ruleUnit),unit=e.target.value;
  reminderRows[i]={unit,amount:unit==='now'?0:1};drawRules();$('rem-unit-'+i)?.focus();
 }
};
$('reminderFormRows').oninput=e=>{if(e.target.dataset.ruleAmount!==undefined)reminderRows[Number(e.target.dataset.ruleAmount)].amount=Number(e.target.value);};
$('reminderFormRows').onclick=e=>{const b=e.target.closest('[data-rule-delete]');if(b){const i=Number(b.dataset.ruleDelete);reminderRows.splice(i,1);drawRules();($('rem-unit-'+i)||$('reminderAdd')).focus();}};
$('reminderAdd').onclick=()=>{if(reminderRows.length<5){reminderRows.push({unit:'hour',amount:1});drawRules();$('rem-unit-'+(reminderRows.length-1)).focus();}};
async function saveReminder(action){
 if(reminderBusy)return;const identity=user;++reminderRevision;reminderBusy=true;$('reminderSave').disabled=true;$('reminderError').textContent='';
 try{const result=await api('reminders',{action,ticket:reminderTicket,rules:reminderRows});if(user!==identity)return;++reminderRevision;reminderState=result;reminderChecked=Date.now();showPersonalReminders();$('reminderDlg').close();toast('已更新預約提醒。');}
 catch(e){$('reminderError').textContent=e.message;}
 finally{reminderBusy=false;$('reminderSave').disabled=false;}
}
$('reminderInherit').onclick=()=>saveReminder('inherit');
$('reminderForm').onsubmit=e=>{e.preventDefault();saveReminder('save');};
