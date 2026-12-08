'use strict';
const checkpointTimeField=/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;
const checkpointFieldLabels=(times=[])=>times.map((slot,i)=>'<div class="checkpoint-time"><label>第 '+(i+1)+' 個時段<input aria-label="第 '+(i+1)+' 個巡查時間" data-checkpoint-time type="time" step="60" value="'+esc(slot)+'"></label><button class="secondary" type="button" data-checkpoint-remove aria-label="移除時段 '+(i+1)+'">移除</button></div>').join('');
const checkpointControls=times=>'<div class="checkpoint-times">'+checkpointFieldLabels(times)+'</div><button class="secondary" type="button" data-checkpoint-add>'+FlowIcons.svg('plus')+' 新增時間</button>';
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
 return Boolean([...(box?.querySelectorAll('textarea[data-checkpoint-note]')||[])].some(field=>field.value.length>0)||box?.querySelector('[data-dirty="true"]'));
}
// Reconstruct past obligations from the schedule and work state at each slot.
function checkpointEventTime(entry){
 const m=String(entry.time||'').match(/^(20[0-9]{2})\/([0-9]{1,2})\/([0-9]{1,2})\s+([0-9]{1,2}):([0-9]{2}):([0-9]{2})$/);
 if(!m)return '';
 const [,y,mon,d,h,min,sec]=m,pad=x=>x.padStart(2,'0'),date=y+'-'+pad(mon)+'-'+pad(d),clock=pad(h)+':'+min;
 return date===entry.date&&SGUT_CYCLE.valid(date)&&checkpointTimeField.test(clock)&&Number(sec)<60?date+' '+clock+':'+sec:'';
}
function checkpointPastMisses(logs,reports,today){
 const workingKinds=new Set(['accept','return','update','block']);
 const stopKinds=new Set(['review','close','complete']);
 const events=[];
 for(const entry of logs){
  const config=entry.kind==='checkpoint-config';
  const working=workingKinds.has(entry.kind);
  const stopped=stopKinds.has(entry.kind)||(['transfer','approve'].includes(entry.kind)&&entry.note?.startsWith('改派承辦：'));
  if(!config&&!working&&!stopped)continue;
  const at=checkpointEventTime(entry);
  // Keep actual reports but do not infer misses from an incomplete or unordered audit.
  if(!at||at<(events.at(-1)?.at||''))return [];
  if(config&&(!Array.isArray(entry.slots)||entry.slots.length>8||
    entry.slots.some(slot=>!checkpointTimeField.test(slot)||!entry.started?.[slot])))return [];
  events.push({entry,at,config,working});
 }
 const reported=new Set(reports.map(r=>r.date+' '+r.slot)),misses=[];
 let index=0,working=false,plan=null;
 const advance=until=>{
  while(index<events.length&&events[index].at<=until){
   const event=events[index++];
   if(event.config)plan=event.entry;
   else working=event.working;
  }
 };
 for(let date=SGUT_CYCLE.add(today,-30);date<today;date=SGUT_CYCLE.add(date,1)){
  advance(date+' 00:00:00');
  // Include slots introduced during this date, but only count them if effective at the scheduled minute.
  const slots=new Set(plan?.slots||[]);
  for(let j=index;j<events.length&&events[j].at.slice(0,10)===date;j++){
   if(events[j].config)for(const slot of events[j].entry.slots)slots.add(slot);
  }
  for(const slot of [...slots].sort()){
   const key=date+' '+slot;
   advance(key+':00');
   if(working&&plan?.slots.includes(slot)&&plan.started[slot]<=key&&!reported.has(key))misses.push({date,slot,missed:true});
  }
 }
 return misses;
}
function checkpointHistory(logs,reports,today){
 const misses=checkpointPastMisses(logs,reports,today),cutoff=SGUT_CYCLE.add(today,-30);
 const older=reports.filter(x=>x.date<cutoff).reverse();
 const timeline=[...reports.filter(x=>x.date>=cutoff),...misses,...older.slice(0,20)].sort(
  (a,b)=>b.date.localeCompare(a.date)||b.slot.localeCompare(a.slot));
 if(!timeline.length)return '';
 const grouped=new Map();
 for(const item of timeline){
  if(!grouped.has(item.date))grouped.set(item.date,[]);
  grouped.get(item.date).push(item);
 }
 const rows=items=>items.map(x=>x.missed
  ?'<li class="checkpoint-missed"><strong>'+esc(x.slot)+'</strong><span>未回報</span></li>'
  :'<li><p>'+esc(x.slot)+' · '+esc(x.note.replace(/^巡查 [0-9:]+：/,''))+'</p><small>'+esc(x.time)+(x.actorLabel?' · '+esc(x.actorLabel):'')+'</small></li>').join('');
 return '<details class="checkpoint-history"><summary>巡查紀錄'+(misses.length?' · '+misses.length+' 筆未回報':'')+'</summary>'+
  '<p class="muted">近 30 天只在該時段已生效、且工單當時可回報時標記未回報。</p>'+
  [...grouped].map(([date,items],i)=>{
   const missed=items.filter(x=>x.missed).length;
   return '<details class="checkpoint-history-day"'+(i===0?' open':'')+'><summary>'+esc(date)+' · '+(items.length-missed)+' 筆已回報'+(missed?'／'+missed+' 筆未回報':'')+'</summary><ol>'+rows(items)+'</ol></details>';
  }).join('')+(older.length>20?'<p class="muted">更早的回報仍保留於工單歷程。</p>':'')+'</details>';
}
function checkpointSection(t){
 if(!user?.teamReview||t.scoped)return '';
 const logs=t.log||[],settings=logs.findLast(x=>x.kind==='checkpoint-config'),times=settings?.slots||[];
 const reports=logs.filter(x=>x.kind==='checkpoint-report'),today=day(),clock=SGUT_CYCLE.time(new Date()),working=['active','blocked'].includes(t.status);
 const canConfigure=['new','active','blocked'].includes(t.status)&&(['dispatch','lead'].includes(role)||actingAsAssignee(t));
 const canReport=working&&(actingAsAssignee(t)||isCollaborator(t))&&role!=='manager';
 const archived=checkpointHistory(logs,reports,today);
 if(!canConfigure&&!times.length&&!archived)return '';
 const todayLogs=reports.filter(x=>x.date===today);
 const stillOpen=t.status!=='done',visible=[...new Set([...times,...todayLogs.map(x=>x.slot)])].sort();
 const slotCards=visible.map(slot=>{
  const item=todayLogs.find(x=>x.slot===slot),scheduledToday=today+' '+slot>=(settings?.started?.[slot]||''),due=scheduledToday&&slot<=clock;
  const tag=item?'已回報':!stillOpen?'已停止':!scheduledToday?'明天開始':!due?'未到時間':t.status==='review'?'未回報 · 待驗收':'待巡查';
  const desc=item?'<p>'+esc(item.note.replace(/^巡查 [0-9:]+：/,''))+'</p><small>'+esc(item.time)+(item.actorLabel?' · '+esc(item.actorLabel):'')+'</small>':'';
  const action=canReport&&!item&&times.includes(slot)?'<div class="checkpoint-action"><button class="primary" type="button" data-checkpoint-report="'+esc(slot)+'" aria-label="'+esc(slot)+' 完成巡查">'+FlowIcons.svg('check')+' 完成巡查</button><details class="checkpoint-report"><summary>'+FlowIcons.svg('plus')+' 加備註（選填）</summary><label>現場狀況<textarea maxlength="240" rows="2" data-checkpoint-note placeholder="例如：仍有滴水，已擦乾並放置警示牌"></textarea></label></details></div>':'';
  const waiting=!item&&scheduledToday&&!due&&stillOpen;
  return '<li class="checkpoint-slot" '+(waiting?'data-due-slot="'+esc(slot)+'" ':'')+'data-checkpoint-state="'+(item?'done':due&&stillOpen&&t.status!=='review'?'due':'waiting')+'"><div class="checkpoint-slot-head"><strong>'+esc(slot)+'</strong><span>'+tag+'</span></div>'+desc+
   (due?action:waiting&&action?'<template>'+action+'</template>':'')+'</li>';
 }).join('');
 const expected=visible.filter(slot=>today+' '+slot>=(settings?.started?.[slot]||'')||todayLogs.some(x=>x.slot===slot));
 const count=expected.length?todayLogs.filter(x=>expected.includes(x.slot)).length+' / '+expected.length+' 已回報':times.length?'明天開始':'未設定';
 return '<section id="ticketCheckpoints" class="ticket-checkpoints" data-day="'+today+'" data-status="'+esc(t.status)+'" aria-labelledby="checkpointTitle"><div class="checkpoint-slot-head"><h3 id="checkpointTitle" tabindex="-1">每日巡查</h3><small>'+(!stillOpen?'已停止':esc(count))+'</small></div>'+
  '<p class="muted">'+(!stillOpen?'工單已結案，巡查紀錄保留。':t.status==='review'?'已送驗收，此時不新增巡查回報。':times.length?'台北時間 · 每個時段分開回報，修復後再結案。':'同一工單每日固定時間檢查，不會重複開單。')+'</p>'+
  (slotCards?'<ul class="checkpoint-slot-list">'+slotCards+'</ul>':'')+(times.length&&t.status==='new'?'<p class="muted">承辦人接單後即可回報。</p>':'')+
  (canConfigure?'<details class="checkpoint-config"><summary>'+(times.length?'編輯巡查時段':'設定每日巡查')+'</summary><p class="muted">可新增多個時間，最多 8 個。移除所有時段可停止巡查，已回報的紀錄仍保留。</p><div class="checkpoint-controls">'+checkpointControls(times)+'</div><button class="primary" type="button" data-checkpoint-config>儲存時段</button></details>':'')+archived+
  '<p class="error" id="checkpointError" role="alert"></p></section>';
}
let checkpointTimer;
function stopCheckpointClock(){clearTimeout(checkpointTimer);}
function checkCheckpointClock(){
 stopCheckpointClock();
 const box=$('ticketCheckpoints');
 if(document.hidden||!$('detail').open||!box||box.dataset.status==='done'||!box.querySelector('.checkpoint-slot'))return;
 const now=new Date(),date=box.dataset.day;
 if(date!==SGUT_CYCLE.date(now)){
  box.querySelectorAll('[data-checkpoint-report],[data-checkpoint-config]').forEach(b=>b.setAttribute('aria-disabled','true'));
  $('checkpointError').textContent='台北日期已變更，這裡仍是 '+date+' 的巡查。請先複製要保留的草稿，再重開工單查看今天的時段。';
  return;
 }
 let next=Date.parse(SGUT_CYCLE.add(date,1)+'T00:00:00+08:00');
 for(const row of box.querySelectorAll('[data-due-slot]')){
  const due=Date.parse(date+'T'+row.dataset.dueSlot+':00+08:00');
  if(due>now.getTime()){next=Math.min(next,due);continue;}
  const review=box.dataset.status==='review';
  row.querySelector('.checkpoint-slot-head span').textContent=review?'未回報 · 待驗收':'待巡查';
  row.dataset.checkpointState=review?'waiting':'due';
  const template=row.querySelector('template');
  if(template)template.replaceWith(template.content);
  delete row.dataset.dueSlot;
 }
 checkpointTimer=setTimeout(checkCheckpointClock,Math.max(1,next-Date.now()));
}
document.addEventListener('visibilitychange',checkCheckpointClock);
window.addEventListener('pageshow',checkCheckpointClock);
$('detail').addEventListener('close',stopCheckpointClock);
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
 if(wrap.dataset.day!==day()){
  msg.textContent='台北日期已變更。請先複製草稿，再重開工單查看今天的巡查。';return;
 }
 let payload;msg.textContent='';
 if(button.hasAttribute('data-checkpoint-config')){
  try{payload={action:'configure',times:checkpointTimes(wrap.querySelector('.checkpoint-config'))};}
  catch(err){msg.textContent=err.message;return;}
 }else{
  const textarea=button.closest('.checkpoint-action')?.querySelector('[data-checkpoint-note]');
  const note=textarea?.value.trim()||'';
  const signature=[t.id,wrap.dataset.day,button.dataset.checkpointReport,note].join('\n');
  if(button.dataset.reportSignature!==signature){button.dataset.reportSignature=signature;button.dataset.reportKey=crypto.randomUUID();}
  payload={action:'report',date:wrap.dataset.day,slot:button.dataset.checkpointReport,note,reportKey:button.dataset.reportKey};
 }

 updating=true;const old=button.textContent;button.disabled=true;button.textContent='儲存中…';
 try{
  const r=await api(teamTicketPath('tickets/'+t.id+'/checkpoints'),{...payload,expectedRevision:t.revision});
  if(user!==identity)return;
  setBoardData(r);if(archiveTicket?.id===t.id&&r.selected)archiveTicket=r.selected;
  render();
  if($('detail').open&&current===t.id&&wrap.isConnected&&wrap.dataset.day!==day()){checkCheckpointClock();toast(r.entry);return;}
  if($('detail').open&&current===t.id){
   const scroll=$('detailBody').scrollTop;
   // Read other drafts at response time, not submit time: another note may have been edited during the request.
   const drafts=[...wrap.querySelectorAll('.checkpoint-action')].map(action=>[action.querySelector('[data-checkpoint-report]')?.dataset.checkpointReport,action.querySelector('[data-checkpoint-note]')?.value]).filter(([slot,value])=>slot!==payload.slot&&value?.length);
   detail();for(const [slot,value] of drafts){const draft=$('ticketCheckpoints')?.querySelector('[data-checkpoint-report="'+slot+'"]')?.closest('.checkpoint-action');if(draft){draft.querySelector('textarea').value=value;draft.querySelector('details').open=true;}}$('detailBody').scrollTop=scroll;$('checkpointTitle')?.focus({preventScroll:true});}
  toast(r.entry);
 }catch(err){
  if(msg.isConnected)msg.textContent=(!err.status||err.status>=500)?'尚未確認送出結果，內容已保留，可再試一次。':err.message;
 }finally{updating=false;button.disabled=false;button.textContent=old;}
});
