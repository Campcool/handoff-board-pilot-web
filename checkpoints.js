'use strict';
const checkpointTimeField=/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;
const checkpointFieldLabels=(times=[])=>times.map((slot,i)=>'<div class="checkpoint-time"><label>第 '+(i+1)+' 個時段<input aria-label="第 '+(i+1)+' 個巡查時間" data-checkpoint-time type="time" step="60" value="'+esc(slot)+'"></label><button class="secondary" type="button" data-checkpoint-remove aria-label="移除時段 '+(i+1)+'">移除</button></div>').join('');
const checkpointControls=times=>'<div class="checkpoint-times">'+checkpointFieldLabels(times)+'</div><button class="secondary" type="button" data-checkpoint-add>＋ 新增時間</button>';
function checkpointTimes(node){
 const times=[...node.querySelectorAll('[data-checkpoint-time]')].map(x=>x.value);
 if(times.length>8||times.some(v=>!checkpointTimeField.test(v))||new Set(times).size!==times.length)throw Error('請填寫每個時間，並移除重複的時段。');
 return times.sort();
}
function resetDispatchCheckpoints(){
 const panel=$('newCheckpoints');if(!panel)return;
 panel.hidden=!user?.teamReview;panel.open=false;
 panel.querySelector('.checkpoint-controls').innerHTML=checkpointControls([]);
}
function getDispatchCheckpoints(){
 return $('newCheckpoints')?.hidden?[]:checkpointTimes($('newCheckpoints'));
}
function checkpointsHasDraft(){
 const box=$('ticketCheckpoints');
 return Boolean(box?.querySelector('textarea[data-checkpoint-note]')?.value.trim()||box?.querySelector('[data-dirty="true"]'));
}
function checkpointSection(t){
 if(!user?.teamReview||t.scoped)return '';
 const logs=t.log||[],settings=logs.findLast(x=>x.kind==='checkpoint-config'),times=settings?.slots||[];
 const reports=logs.filter(x=>x.kind==='checkpoint-report'),today=day(),clock=SGUT_CYCLE.time(new Date()),working=['active','blocked'].includes(t.status);
 const canConfigure=['new','active','blocked'].includes(t.status)&&(['dispatch','lead'].includes(role)||actingAsAssignee(t));
 const canReport=working&&(actingAsAssignee(t)||isCollaborator(t))&&role!=='manager';
 if(!canConfigure&&!times.length&&!reports.length)return '';
 const todayLogs=reports.filter(x=>x.date===today),timeline=[...reports].reverse();
 const stillOpen=t.status!=='done',visible=[...new Set([...times,...todayLogs.map(x=>x.slot)])].sort();
 const slotCards=visible.map(slot=>{
  const item=todayLogs.find(x=>x.slot===slot),scheduledToday=today+' '+slot>=(settings?.started?.[slot]||''),due=scheduledToday&&slot<=clock;
  const tag=item?'已回報':!stillOpen?'已停止':!scheduledToday?'明天開始':!due?'未到時間':t.status==='review'?'未回報 · 待驗收':'待巡查';
  const desc=item?'<p>'+esc(item.note.replace(/^巡查 [0-9:]+：/,''))+'</p><small>'+esc(item.time)+(item.actorLabel?' · '+esc(item.actorLabel):'')+'</small>':'';
  return '<li class="checkpoint-slot" data-checkpoint-state="'+(item?'done':due&&stillOpen&&t.status!=='review'?'due':'waiting')+'"><div class="checkpoint-slot-head"><strong>'+esc(slot)+'</strong><span>'+tag+'</span></div>'+desc+
   (!item&&due&&canReport&&times.includes(slot)?'<div class="checkpoint-action"><button class="primary" type="button" data-checkpoint-report="'+esc(slot)+'" aria-label="'+esc(slot)+' 完成巡查">✓ 完成巡查</button><details class="checkpoint-report"><summary>＋ 加備註（選填）</summary><label>現場狀況<textarea maxlength="240" rows="2" data-checkpoint-note placeholder="例如：仍有滴水，已擦乾並放置警示牌"></textarea></label></details></div>':'')+'</li>';
 }).join('');
 const expected=visible.filter(slot=>today+' '+slot>=(settings?.started?.[slot]||'')||todayLogs.some(x=>x.slot===slot));
 const count=expected.length?todayLogs.filter(x=>expected.includes(x.slot)).length+' / '+expected.length+' 已回報':times.length?'明天開始':'未設定';
 const archived=timeline.length?'<details class="checkpoint-history"><summary>巡查紀錄 · '+timeline.length+' 筆</summary><ol>'+timeline.slice(0,20).map(x=>'<li><p>'+esc(x.date)+' · '+esc(x.note)+'</p><small>'+esc(x.time)+(x.actorLabel?' · '+esc(x.actorLabel):'')+'</small></li>').join('')+'</ol>'+(timeline.length>20?'<p class="muted">更早的紀錄仍保留於工單歷程。</p>':'')+'</details>':'';
 return '<section id="ticketCheckpoints" class="ticket-checkpoints" aria-labelledby="checkpointTitle"><div class="checkpoint-slot-head"><h3 id="checkpointTitle" tabindex="-1">每日巡查</h3><small>'+(!stillOpen?'已停止':esc(count))+'</small></div>'+
  '<p class="muted">'+(!stillOpen?'工單已結案，巡查紀錄保留。':t.status==='review'?'已送驗收，此時不新增巡查回報。':times.length?'台北時間 · 每個時段分開回報，修復後再結案。':'同一工單每日固定時間檢查，不會重複開單。')+'</p>'+
  (slotCards?'<ul class="checkpoint-slot-list">'+slotCards+'</ul>':'')+(times.length&&t.status==='new'?'<p class="muted">承辦人接單後即可回報。</p>':'')+
  (canConfigure?'<details class="checkpoint-config"><summary>'+(times.length?'編輯巡查時段':'設定每日巡查')+'</summary><p class="muted">可新增多個時間，最多 8 個。移除所有時段可停止巡查，已回報的紀錄仍保留。</p><div class="checkpoint-controls">'+checkpointControls(times)+'</div><button class="primary" type="button" data-checkpoint-config>儲存時段</button></details>':'')+archived+
  '<p class="error" id="checkpointError" role="alert"></p></section>';
}
document.addEventListener('input',e=>{
 if(e.target.matches('#ticketCheckpoints [data-checkpoint-time]'))e.target.closest('.checkpoint-config').dataset.dirty='true';
});
document.addEventListener('toggle',e=>{
 if(!e.target.open||!e.target.matches('.checkpoint-report'))return;
 e.target.closest('.checkpoint-slot-list')?.querySelectorAll('.checkpoint-report[open]').forEach(other=>{
  if(other!==e.target&&!other.querySelector('[data-checkpoint-note]')?.value.trim())other.open=false;
 });
},true);
document.addEventListener('click',async e=>{
 const button=e.target.closest('[data-checkpoint-add],[data-checkpoint-remove],[data-checkpoint-config],[data-checkpoint-report]');
 if(!button||updating)return;
 const controls=button.closest('.checkpoint-controls');
 if(controls&&(button.hasAttribute('data-checkpoint-add')||button.hasAttribute('data-checkpoint-remove'))){
  const row=controls.querySelector('.checkpoint-times'),inputs=()=>[...row.querySelectorAll('[data-checkpoint-time]')];
  if(button.hasAttribute('data-checkpoint-add')){
   if(inputs().length>=8)return;
   row.insertAdjacentHTML('beforeend',checkpointFieldLabels(['']));
   inputs().at(-1).focus();
  }else button.closest('.checkpoint-time').remove();
  inputs().forEach((input,i)=>{
   input.setAttribute('aria-label','第 '+(i+1)+' 個巡查時間');
   input.previousSibling.textContent='第 '+(i+1)+' 個時段';
   input.closest('.checkpoint-time').querySelector('button').setAttribute('aria-label','移除時段 '+(i+1));
  });
  controls.querySelector('[data-checkpoint-add]').disabled=inputs().length>=8;
  if(controls.closest('.checkpoint-config'))controls.closest('.checkpoint-config').dataset.dirty='true';
  return;
 }
 const t=currentTicket(),identity=user,wrap=button.closest('#ticketCheckpoints');if(!t||!wrap||!identity)return;
 const msg=wrap.querySelector('#checkpointError');
 let payload;msg.textContent='';
 if(button.hasAttribute('data-checkpoint-config')){
  try{payload={action:'configure',times:checkpointTimes(wrap.querySelector('.checkpoint-config'))};}
  catch(err){msg.textContent=err.message;return;}
 }else{
  const textarea=button.closest('.checkpoint-action')?.querySelector('[data-checkpoint-note]');
  const note=textarea?.value.trim()||'';
  const signature=[t.id,day(),button.dataset.checkpointReport,note].join('\n');
  if(button.dataset.reportSignature!==signature){button.dataset.reportSignature=signature;button.dataset.reportKey=crypto.randomUUID();}
  payload={action:'report',date:day(),slot:button.dataset.checkpointReport,note,reportKey:button.dataset.reportKey};
 }
 const drafts=[...wrap.querySelectorAll('.checkpoint-action')].map(action=>[action.querySelector('[data-checkpoint-report]')?.dataset.checkpointReport,action.querySelector('[data-checkpoint-note]')?.value]).filter(([slot,value])=>slot!==payload.slot&&value?.trim());
 updating=true;const old=button.textContent;button.disabled=true;button.textContent='儲存中…';
 try{
  const r=await api(teamTicketPath('tickets/'+t.id+'/checkpoints'),{...payload,expectedRevision:t.revision});
  if(user!==identity)return;
  setBoardData(r);if(archiveTicket?.id===t.id&&r.selected)archiveTicket=r.selected;
  render();
  if($('detail').open&&current===t.id){const scroll=$('detailBody').scrollTop;detail();for(const [slot,value] of drafts){const draft=$('ticketCheckpoints')?.querySelector('[data-checkpoint-report="'+slot+'"]')?.closest('.checkpoint-action');if(draft){draft.querySelector('textarea').value=value;draft.querySelector('details').open=true;}}$('detailBody').scrollTop=scroll;$('checkpointTitle')?.focus({preventScroll:true});}
  toast(r.entry);
 }catch(err){
  if(msg.isConnected)msg.textContent=(!err.status||err.status>=500)?'尚未確認送出結果，內容已保留，可再試一次。':err.message;
 }finally{updating=false;button.disabled=false;button.textContent=old;}
});
