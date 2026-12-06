'use strict';
async function fetchBoard(force=false,accountRole=user?.role){
 if(['lead','reviewer','manager'].includes(accountRole))return api('tickets');
 if(!force&&Date.now()<nextScheduleSync)return api('tickets');
 try{
  const r=await api('recurring/sync',{});
  nextScheduleSync=Date.now()+(r.more?20_000:60_000);
  return r;
 }catch(e){
  if(e.status===401)throw e;
  nextScheduleSync=Date.now()+30_000;
  return {...await api('tickets'),scheduleFailure:true};
 }
}
let dailyKey='',dailyScope='',dailyUser=null,dailyTotals=null,dailyRevision=0,dailyError=false;
const dailyParams=()=>applyWorkScope(new URLSearchParams({category:$('categoryFilter').value}));
function dailyButton(label,callback){
 const button=document.createElement('button');button.type='button';button.className='link';button.textContent=label;button.onclick=callback;return button;
}
async function openDailyTicket(id,closed=false){
 const identity=user;
 try{
  const result=closed||user?.teamReview?await api(teamTicketPath('tickets/'+encodeURIComponent(id))):await api('tickets/find?'+new URLSearchParams({id}));
  if(user!==identity)return;
  const ticket=result.ticket||result.tickets?.[0];
  if(ticket)openTicket(id,ticket);else toast('工單已結案或已改派，請重新整理。');
 }catch(e){if(user===identity)toast(e.message);}
}
function dailyPerson(parent,key){
 let row=Array.from(parent.children).find(el=>el.dataset.group===key);
 if(row)return row;
 row=document.createElement('details');row.className='report-person';row.dataset.group=key;row.offset=0;
 row.append(document.createElement('summary'),document.createElement('div'));parent.append(row);
 row.ontoggle=()=>{if(row.open){if(key==='appointments')loadDailyPage(row);else syncReportDrawers(row);}};return row;
}
async function loadDailyPage(row,drawer=null){
 const target=drawer||row,revision=target.request=(target.request||0)+1,identity=user,scope=dailyScope;
 const params=dailyParams(),key=row.dataset.group,pane=target.lastElementChild;
 params.set('view',key==='appointments'?'appointments':'person');params.set('offset',target.offset);
 if(key!=='appointments'){params.set('owner',key);if(drawer)params.set('bucket',drawer.dataset.bucket);}
 const valid=()=>target.isConnected&&target.request===revision&&user===identity&&scope===dailyScope&&row.open&&(!drawer||drawer.open);
 if(!pane.childElementCount)pane.textContent='讀取工單…';
 try{
  const r=await api('tickets/daily?'+params);if(!valid())return;
  if(!r.rows.length&&target.offset){target.offset=0;return loadDailyPage(row,drawer);}
  const focus=pane.contains(document.activeElement)?document.activeElement.dataset.key:null;
  const buttons=r.rows.map(t=>{
   const text=key==='appointments'?t.appointment.slice(11)+' · '+t.owner:t.status==='new'?'待接單':t.status==='review'?'待驗收':t.status==='done'?'今日結案':t.reported?'已回報':'待回報';
   const button=dailyButton(t.title,()=>openDailyTicket(t.id,t.status==='done'));
   button.className='report-case-line';
   const title=document.createElement('strong'),meta=document.createElement('span');
   title.textContent=t.title;
   meta.textContent=[typeof t.category==='string'?SGUT_CATEGORIES.label(t.category):'',drawer?'':text].filter(Boolean).join(' · ');
   button.replaceChildren(title,meta);
   button.dataset.key=t.id;return button;
  });
  function page(label,delta){const btn=dailyButton(label,()=>{target.offset+=delta;loadDailyPage(row,drawer);});btn.dataset.key=label;buttons.push(btn);}
  if(target.offset)page('上一頁',-20);if(r.more)page('下一頁',20);
  pane.replaceChildren(...buttons);if(!buttons.length)pane.textContent='沒有符合的工單。';
  if(focus)(buttons.find(btn=>btn.dataset.key===focus)||target.firstElementChild).focus({preventScroll:true});
 }catch(e){if(valid())pane.replaceChildren(dailyButton('明細讀取失敗，重試',()=>loadDailyPage(row,drawer)));}
}
let priorityTicket=null;
function clearCommandPriority(){
 priorityTicket=null;$('commandPriority').hidden=true;
}
$('commandPriority').onclick=()=>{if(priorityTicket&&priorityTicket.identity===user&&priorityTicket.scope===dailyScope)openTicket(priorityTicket.ticket.id,priorityTicket.ticket);};
async function refreshCommandPriority(identity,scope,revision,today){
 const state=dailyTotals?.late>0?'late':dailyTotals?.soon>0?'soon':'';
 if(!state){clearCommandPriority();return;}
 const p=new URLSearchParams(scope);p.set('state',state);p.set('offset','0');
 try{
  const result=await api('tickets/find?'+p);
  if(user!==identity||dailyScope!==scope||dailyRevision!==revision)return;
  const now=SGUT_CYCLE.time(new Date());
  const ticket=(result.tickets||[]).find(t=>deadline(t,today,now)===state);
  if(!ticket){clearCommandPriority();return;}
  priorityTicket={ticket,identity,scope};
  $('commandPriorityLabel').textContent=state==='late'?'優先查看・逾期':'優先查看・今日到期';
  $('commandPriorityRef').textContent=ticket.id;
  $('commandPriorityTitle').textContent=ticket.title;
  $('commandPriority').dataset.urgency=state;
  $('commandPriority').hidden=false;
 }catch{if(user===identity&&dailyRevision===revision)clearCommandPriority();}
}
function reportWorkload(group){
 const count=v=>Math.max(0,Math.trunc(Number(v)||0));
 const working=count(group.working),known=group.workingReplied!=null||working===0;
 const replied=known?Math.min(working,count(group.workingReplied)):null;
 return {replied,waiting:known?working-replied:null,unaccepted:count(group.new),review:count(group.review),closed:group.closedToday==null?(group.ownerId?null:0):count(group.closedToday)};
}
function reportEntries({replied,waiting,unaccepted,review,closed}){
 return [['unaccepted','待接單',unaccepted],['waiting','待回報',waiting],['review','待驗收',review],['replied','已回報',replied],['closed','今日結案',closed]];
}
function renderReportSummary(row,person,entries){
 const summary=row.firstElementChild;
 const el=(tag,className,text)=>{const node=document.createElement(tag);node.className=className;if(text!=null)node.textContent=text;return node;};
 const name=el('strong','report-name',person.label),metrics=el('span','report-compact-metrics');
 for(const [kind,label,value] of entries){
  if(!(value>0))continue;
  const chip=el('span','report-compact-chip',label+' '+value);chip.dataset.kind=kind;
  metrics.append(chip);
 }
 if(entries.some(([, ,v])=>v===null))metrics.append(el('span','report-compact-missing','部分統計暫缺'));
 summary.replaceChildren(name,metrics);
}
function syncReportDrawers(row){
 const pane=row.lastElementChild,entries=row.workload||[],nonzero=entries.filter(([, ,v])=>v>0);
 const focused=document.activeElement;
 const existing=new Map(Array.from(pane.querySelectorAll(':scope > .report-status-drawer')).map(el=>[el.dataset.bucket,el]));
 const wanted=new Set(nonzero.map(([kind])=>kind));
 let moveFocus=false;
 for(const [kind,drawer] of existing)if(!wanted.has(kind)){
  if(drawer.contains(focused))moveFocus=true;
  drawer.remove();
 }
 for(const old of Array.from(pane.querySelectorAll(':scope > .report-drawer-state')))old.remove();
 let viewPerson=pane.querySelector(':scope > .report-person-link');
 if(!row.classList.contains('single-report')&&nonzero.length){
  if(!viewPerson){
   viewPerson=dailyButton('只看此人',()=>{
    const view=$('managerStaff');view.value=row.dataset.group;
    view.dispatchEvent(new Event('change'));view.focus();
   });viewPerson.className='workspace-utility report-person-link';pane.prepend(viewPerson);
  }
 }else{viewPerson?.remove();viewPerson=null;}
 let index=viewPerson?1:0;
 for(const [kind,label,count] of nonzero){
  let drawer=existing.get(kind);
  if(!drawer){
   drawer=document.createElement('details');drawer.className='report-status-drawer';drawer.dataset.bucket=kind;drawer.offset=0;
   const summary=document.createElement('summary'),name=document.createElement('span'),amount=document.createElement('strong');
   name.textContent=label;summary.append(name,amount);
   const list=document.createElement('div');list.className='report-bucket-cases';
   drawer.append(summary,list);
   drawer.ontoggle=()=>{if(drawer.open&&row.open)void loadDailyPage(row,drawer);};
  }
  const at=pane.children[index++]||null;if(at!==drawer)pane.insertBefore(drawer,at);
  drawer.querySelector('summary strong').textContent=count+' 件';
  if(drawer.open)void loadDailyPage(row,drawer);
 }
 const missing=entries.some(([, ,v])=>v===null);
 if(!nonzero.length||missing){
  const p=document.createElement('p');p.className='report-drawer-state';
  p.textContent=missing?'部分統計暫缺，可重新整理再試。':(row.classList.contains('single-report')?'目前沒有待回報、已回報或今日結案紀錄。':'目前沒有工單需要顯示。');pane.append(p);
 }
 if(moveFocus)row.firstElementChild.focus({preventScroll:true});
}
function syncPersonReport(visible,groups,active,idle,fold,personal){
 const focused=document.activeElement,focusedRow=focused?.closest('.report-person');
 const existing=new Map([...active.children,...idle.children].map(row=>[row.dataset.group,row]));
 const people=new Map(groups.map(g=>[g.ownerId,g]));
 const wanted=new Set(visible.map(s=>s.id));let missingFocus=false;
 for(const [key,row] of existing)if(!wanted.has(key)){if(row===focusedRow)missingFocus=true;row.remove();}
 let activeIndex=0,countZero=0;
 for(const person of visible){
  const entries=reportEntries(reportWorkload(people.get(person.id)||{})).filter(([key])=>!personal||['waiting','replied','closed'].includes(key));
  const isZero=!personal&&entries.every(([, ,v])=>v===0);
  const target=isZero?idle:active,at=target.children[isZero?countZero:activeIndex]||null;
  const row=existing.get(person.id)||dailyPerson(target,person.id);
  if(row!==at)target.insertBefore(row,at);
  if(isZero)countZero++;else activeIndex++;
  row.workload=entries;row.classList.toggle('single-report',personal);renderReportSummary(row,person,entries);
  if(personal&&!row.open)row.open=true;
  if(row.open)syncReportDrawers(row);
 }
 fold.hidden=countZero===0;
 $('reportZeroCount').textContent=countZero+' 人';
 if(!countZero)fold.open=false;
 if(missingFocus||!countZero&&focused===fold.firstElementChild)$('managerStaff').focus({preventScroll:true});
 else if(focusedRow?.isConnected&&document.activeElement!==focused){
  const inCollapsedGroup=idle.contains(focusedRow)&&!fold.open;
  (inCollapsedGroup?fold.firstElementChild:focused?.isConnected?focused:focusedRow.firstElementChild)?.focus({preventScroll:true});
 }
}
async function renderReport(today){
 if(!user)return;
 const params=dailyParams(),scope=params.toString(),key=[scope,today,listRevision].join('|');
 if(dailyKey===key&&dailyUser===user)return;
 const changed=scope!==dailyScope||dailyUser!==user;
 dailyKey=key;dailyScope=scope;dailyUser=user;const identity=user,revision=++dailyRevision;
 const banner=$('todayAppointments'),people=$('reportRows'),idle=$('reportZeroRows'),fold=$('reportZeroGroup');
 dailyError=false;
 if(changed){clearCommandPriority();banner.hidden=true;banner.replaceChildren();people.replaceChildren();idle.replaceChildren();fold.hidden=true;fold.open=false;dailyTotals=null;}
 const report=$('reportBoard'),personal=Boolean(params.get('owner'));
 if(changed)report.open=false;
 report.hidden=!canSwitchWorkScope()||role==='staff'&&$('managerStaff').value===user?.id;
 $('reportTitle').textContent=personal?'今日回報與結案':'各人工作量與回報';
 try{
  const {groups}=await api('tickets/daily?'+params);
  if(user!==identity||revision!==dailyRevision)return;
  dailyTotals=Object.fromEntries(['late','soon','new','working','review','change','blocked','appointments'].map(k=>[k,groups.reduce((n,g)=>n+(Number(g[k])||0),0)]));
  if(!banner.querySelector('details'))banner.replaceChildren();
  const appointments=dailyPerson(banner,'appointments');appointments.firstElementChild.textContent='今日預約 '+dailyTotals.appointments+' 件';
  banner.hidden=dailyTotals.appointments===0;
  if(!banner.hidden&&appointments.open)loadDailyPage(appointments);
  if(!report.hidden){
   const visible=personal?workPeople().filter(s=>params.get('owner')===s.id):staff;
   for(const node of [...people.childNodes])if(node.nodeType===3)node.remove();
   syncPersonReport(visible,groups,people,idle,fold,Boolean(params.get('owner')));
  }
  void refreshCommandPriority(identity,scope,revision,today);
  if(drawerOpen&&dailyTotals[drawerOpen]===0){drawerOpen='';filter='all';kickWorkSearch();}
  else render();
 }catch(e){
  if(user!==identity||revision!==dailyRevision)return;
  clearCommandPriority();dailyError=true;dailyTotals=null;banner.hidden=false;banner.replaceChildren(dailyButton('今日統計讀取失敗，點此重試',()=>{dailyKey='';render();}));
  people.textContent='今日回報尚未取得。';idle.replaceChildren();fold.hidden=true;fold.open=false;
  if(drawerOpen){drawerOpen='';filter='all';kickWorkSearch();}
  else render();
 }
}

const presets={fire:['消防巡檢','fire'],meeting:['會議室巡檢','meeting'],water:['飲水機巡檢','water'],lock:['磁力鎖巡檢','access_device'],service:['設備保養','service'],ritual:['週期祭祀','ritual','lunar'],contract:['合約續約','contract']};
let scheduleRows=[],scheduleEdit=null,scheduleBusy=false;
const scheduleAssignment=makeAssignmentPicker('scheduleCategory','scheduleOwner','scheduleAssist','scheduleAssignmentHint');
const kinds=SGUT_CYCLE.names;
$('scheduleKind').innerHTML='<option value="">選擇頻率</option>'+Object.entries(kinds).map(([id,label])=>'<option value="'+esc(id)+'">'+esc(label)+'</option>').join('');
function showSchedules(show){showBoardPage(show?'schedule':'work');}
$('openSchedules').onclick=()=>{
 if(user?.role!=='admin')return;
 showSchedules(true);$('scheduleTitle').focus();loadSchedules();
};
function timingFields(){
 const kind=$('scheduleKind').value,anchor=$('scheduleAnchor').value,lead=Number($('scheduleLead').value),grace=Number($('scheduleGrace').value);
 const special=kind==='lunar'||kind==='once';
 $('leapRow').hidden=kind!=='lunar';
 $('scheduleMode').disabled=special;if(special)$('scheduleMode').value='fixed';
 let next=SGUT_CYCLE.next(kind,anchor,day(),$('scheduleLeap').checked);
 if(scheduleEdit&&['kind','anchor','mode','leap'].every(k=>({kind,anchor,mode:$('scheduleMode').value,leap:kind==='lunar'&&$('scheduleLeap').checked})[k]===scheduleEdit[k]))next=scheduleEdit.next;
 $('schedulePreview').textContent=next&&Number.isInteger(lead)&&lead>=0&&lead<=90&&Number.isInteger(grace)&&grace>=0&&grace<=90?
  '開立 '+SGUT_CYCLE.add(next,-lead)+' '+$('scheduleOpenAt').value+'｜預約 '+next+' '+$('scheduleAppointment').value+'｜期限 '+SGUT_CYCLE.add(next,grace)+' '+$('scheduleDueAt').value:
  scheduleEdit?.waiting?'本次尚未驗收結案，下一次將依實際完工日計算。':'設定起算日與頻率後，可預覽開單、預約與完成期限。';
}
$('scheduleForm').addEventListener('input',timingFields);
$('schedulePreset').onchange=()=>{
 const p=presets[$('schedulePreset').value];if(!p)return;
 $('scheduleName').value=p[0];$('scheduleCategory').value=p[1];$('scheduleKind').value=p[2]||'';$('scheduleMode').value='fixed';scheduleAssignment.apply();timingFields();
};
function formOpen(r=null){
 scheduleEdit=r;$('scheduleForm').reset();$('scheduleFormError').textContent='';
 $('scheduleFormTitle').textContent=r?'編輯定期交辦':'新增定期交辦';
 $('scheduleCategory').innerHTML=categoryOptions(false,r?.category);
 $('scheduleOwner').innerHTML='<option value="">選擇承辦人</option>'+staff.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.label)+'</option>').join('');
 const fields={scheduleName:r?.title??'',scheduleOwner:r?.owner??'',scheduleKind:r?.kind??'',scheduleMode:r?.mode??'fixed',scheduleAnchor:r?.anchor??day(),scheduleAppointment:r?.appointTime??'09:00',scheduleLead:r?.lead??0,scheduleOpenAt:r?.openTime??'08:00',scheduleGrace:r?.grace??0,scheduleDueAt:r?.dueTime??'17:00',scheduleCheckId:r?.checkId??'',scheduleCheckUrl:r?.checkUrl??'',scheduleChecklist:r?.checklist??''};
 for(const [id,val] of Object.entries(fields))$(id).value=val;
 scheduleAssignment.reset(r?(r.collaborators||[]):null);
 $('scheduleLeap').checked=r?.leap===true;timingFields();$('scheduleDlg').showModal();$('scheduleName').focus();
}
$('scheduleAdd').onclick=()=>formOpen();
$('scheduleClose').onclick=()=>{if(!scheduleBusy)$('scheduleDlg').close();};
$('scheduleDlg').addEventListener('cancel',e=>{if(scheduleBusy)e.preventDefault();});
function renderSchedules(){
 const view=$('scheduleView').value,groups=new Map(),today=day();
 if(view==='calendar'){
  for(const r of scheduleRows.filter(x=>x.active&&x.next)){
   for(let n=r.next,i=0;n&&n<=SGUT_CYCLE.add(today,30)&&i<8;i++){
    const list=groups.get(n)||[];list.push(r);groups.set(n,list);
    n=r.mode==='completion'?'':SGUT_CYCLE.next(r.kind,r.anchor,SGUT_CYCLE.add(n,1),r.leap);
   }
  }
 }else for(const r of scheduleRows){
  const group=view==='frequency'?kinds[r.kind]:SGUT_CATEGORIES.label(r.category).split('／')[0];
  const list=groups.get(group)||[];list.push(r);groups.set(group,list);
 }
 $('scheduleList').innerHTML=[...groups].sort(([a],[b])=>a.localeCompare(b,'zh-TW')).map(([key,rows])=>'<details class="report-person"'+(view==='calendar'?' open':'')+'><summary>'+esc(key)+' · '+rows.length+' 項</summary>'+rows.map(r=>{
  const state=r.active?(r.waiting?'等本次結案':r.next?'啟用':'已完成排程'):'已停用',n=view==='calendar'?key:r.next;
  return '<article class="schedule-row"><div><h3>'+esc(r.title)+'</h3><p>'+esc(SGUT_CATEGORIES.label(r.category))+' · '+esc(r.surname)+' · '+esc(kinds[r.kind])+' · '+(r.mode==='completion'?'完工起算':'固定週期')+'</p><p>'+esc(state)+(n?'｜預約 '+esc(n)+' '+esc(r.appointTime):'')+(r.last?'｜最近已開 '+esc(r.last):'')+'</p>'+(n?'<p>開立 '+esc(SGUT_CYCLE.add(n,-r.lead))+' '+esc(r.openTime)+'｜期限 '+esc(SGUT_CYCLE.add(n,r.grace))+' '+esc(r.dueTime)+'</p>':'')+'</div><div class="buttonrow"><button type="button" class="secondary" data-edit-schedule="'+r.id+'">編輯</button><button type="button" class="link" data-toggle-schedule="'+r.id+'">'+(r.active?'停用':'啟用')+'</button></div></article>';
 }).join('')+'</details>').join('')||'<p class="muted">'+(view==='calendar'?'近 30 天沒有排程。':'還沒有定期交辦。可以先用範例新增一項。')+'</p>';
}
async function loadSchedules(){
 try{$('scheduleError').textContent='';scheduleRows=(await api('recurring')).rows;renderSchedules();}
 catch(e){$('scheduleError').textContent=e.message;}
}
$('scheduleView').onchange=renderSchedules;
$('scheduleList').onclick=async e=>{
 const btn=e.target.closest('[data-edit-schedule],[data-toggle-schedule]');if(!btn||scheduleBusy)return;
 const r=scheduleRows.find(x=>x.id===Number(btn.dataset.editSchedule||btn.dataset.toggleSchedule));if(!r)return;
 if(btn.dataset.editSchedule){formOpen(r);return;}
 btn.disabled=true;
 try{await api('recurring',{id:r.id,revision:r.revision,action:r.active?'pause':'resume'});await loadSchedules();}
 catch(e){await loadSchedules();$('scheduleError').textContent=e.message;}
 finally{btn.disabled=false;}
};
$('scheduleForm').onsubmit=async e=>{
 e.preventDefault();if(scheduleBusy)return;
 const v=id=>$(id).value;
 const data={id:scheduleEdit?.id,revision:scheduleEdit?.revision,title:v('scheduleName').trim(),category:v('scheduleCategory'),owner:v('scheduleOwner'),collaborators:scheduleAssignment.read(),kind:v('scheduleKind'),mode:v('scheduleMode'),anchor:v('scheduleAnchor'),lead:Number(v('scheduleLead')),grace:Number(v('scheduleGrace')),openTime:v('scheduleOpenAt'),appointTime:v('scheduleAppointment'),dueTime:v('scheduleDueAt'),leap:$('scheduleLeap').checked,checkId:v('scheduleCheckId'),checkUrl:v('scheduleCheckUrl'),checklist:v('scheduleChecklist')};
 scheduleBusy=true;$('scheduleSave').disabled=true;$('scheduleFormError').textContent='';
 try{await api('recurring',data);$('scheduleDlg').close();await runSchedules();}
 catch(e){$('scheduleFormError').textContent=e.message;}
 finally{scheduleBusy=false;$('scheduleSave').disabled=false;}
};
async function runSchedules(){
 const b=$('scheduleRun');b.disabled=true;$('scheduleStatus').textContent='';
 try{const r=await api('recurring/sync',{});setBoardData(r);render();showSchedules(true);await loadSchedules();$('scheduleStatus').textContent=(r.generated?'新增 '+r.generated+' 張工單。':'沒有新增工單。')+(r.more?' 還有待檢查排程，可再次點選。':'');}
 catch(e){$('scheduleError').textContent=e.message;}
 finally{b.disabled=false;}
}
$('scheduleRun').onclick=runSchedules;
