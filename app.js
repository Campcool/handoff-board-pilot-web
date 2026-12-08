'use strict';
const $=id=>document.getElementById(id);
const labels={new:'待接單',working:'待處理',active:'處理中',blocked:'卡關',review:'待驗收',done:'已結案',late:'逾期',soon:'今日到期',change:'待審時程',all:'全部'};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const day=(n=0)=>new Date(Date.now()+n*86400000).toLocaleDateString('sv-SE',{timeZone:'Asia/Taipei'});
let tasks=[],staff=[],user=null,role='dispatch',current='',filter='all',img='',fileJob=0,loading=false,updating=false;
let nextScheduleSync=0;
let editMode='',confirming='',refresher=null,lastSync='',listRevision=0,createKey='',pendingPayload='',newTrigger=null,detailTrigger='';
const modes={
 dispatch:{role:'管理員工作台',title:'交辦總覽',sub:'先看逾期與今日到期，再處理驗收和改期。',metrics:['late','soon','review','change']},
 staff:{role:'承辦工作台',title:'我的工單',sub:'接下新工單、回報進度，完工後送驗收。',metrics:['late','soon']},
 lead:{role:'派單主管',title:'團隊交辦看板',sub:'開單、追蹤全組回報，或切換查看個別同仁。',metrics:['review','late','soon','change']},
 reviewer:{role:'承辦暨協助驗收',title:'協辦與驗收看板',sub:'查看全組工單；處理自己的主責和協辦，也能協助驗收其他人的案件。',metrics:['review','late','soon']},
 manager:{role:'主管唯讀',title:'交辦總覽',sub:'在同一個工作台查看全部人員，或選一位承辦人。',metrics:['late','soon','blocked']}
};
const {deadline,drawersFor}=SGUT_QUEUE;
const actingAsAssignee=t=>(role==='staff'&&!user?.id)||(['staff','dispatch','reviewer'].includes(role)&&!!user?.id&&t.ownerId===user.id);
const latestReturn=t=>t.status==='active'?(t.log||[]).findLast(e=>e.kind==='return'||e.kind==='review'):null;
const needsSupplement=t=>latestReturn(t)?.kind==='return';
const isCollaborator=t=>!!user?.id&&!!t.collaborators?.some(p=>p.id===user.id);
let drawerOpen='';
function categoryOptions(filter=false, selected=''){
 const option=(value,name)=>'<option value="'+esc(value)+'"'+(value===selected?' selected':'')+'>'+esc(name)+'</option>';
 return option('',filter?'全部分類':'選擇工作分類')+
  (filter?option('unclassified','未分類'):'')+
  SGUT_CATEGORIES.groups.map(([key,title,leaves])=>'<optgroup label="'+esc(title)+'">'+
   (filter?option('group:'+key,title+'（全部）'):'')+
   leaves.map(([id,label])=>option(id,label)).join('')+'</optgroup>').join('');
}
$('category').innerHTML=categoryOptions();
$('categoryFilter').innerHTML=categoryOptions(true);

const flowOrigin=window.FLOW_API_ORIGIN||location.origin;
let flowToken=sessionStorage.getItem('handoff-session')||'';
function setFlowToken(token){
 flowToken=token||'';if(flowToken)sessionStorage.setItem('handoff-session',flowToken);else sessionStorage.removeItem('handoff-session');
}
const flowHeaders=()=>flowToken?{Authorization:'Bearer '+flowToken}:{};
const flowUrl=path=>new URL('/api/'+path,flowOrigin);
async function api(path,data){
 const headers={...flowHeaders(),...(data===undefined?{}:{'Content-Type':'application/json'})};
 const options=data===undefined?{headers}:{method:'POST',headers,body:JSON.stringify(data)};
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),18000);
 try{
 const r=await fetch(flowUrl(path),{...options,credentials:'omit',signal:controller.signal,cache:'no-store'});
 const o=await r.json().catch(()=>null);if(!r.ok||!o)throw Object.assign(Error(o?.error||'連線中斷，請重新整理後再試。'),{status:r.status});return o;
 }catch(e){if(e.status)throw e;throw Error(e.name==='AbortError'?'等待逾時，稍後可重試。':'目前無法連線，請確認網路後再試。');}
 finally{clearTimeout(timeout);}
}
let assignmentDefaults={},assignmentDefaultsAvailable=true;
function makeAssignmentPicker(categoryId,ownerId,detailsId,hintId){
 const category=$(categoryId),owner=$(ownerId),details=$(detailsId),hint=$(hintId);
 let selected=[],ownerOverridden=false,assistOverridden=false;
 const read=()=>selected.filter(id=>id!==owner.value);
 const label=p=>p.label+(p.id===user?.id?'（我）':'');
 function draw(){
  const current=read();details.firstElementChild.textContent='協辦（可多選）'+(current.length?'：'+staff.filter(p=>current.includes(p.id)).map(label).join('、'):'');
  details.querySelector('.assignment-people').innerHTML=staff.filter(p=>p.id!==owner.value).map(p=>'<label><input type="checkbox" value="'+esc(p.id)+'"'+(current.includes(p.id)?' checked':'')+'>'+esc(label(p))+'</label>').join('');
 }
 function apply(){
  const rule=Object.hasOwn(assignmentDefaults,category.value)?assignmentDefaults[category.value]:null;
  const ownerAvailable=!!rule?.primary?.id&&Array.from(owner.options).some(o=>o.value===rule.primary.id);
  if(!ownerOverridden)owner.value=ownerAvailable?rule.primary.id:'';
  if(!assistOverridden)selected=(rule?.assist||[]).map(p=>p.id).filter(id=>staff.some(person=>person.id===id));
  const missing=rule?.unassignedLabel||(!ownerAvailable?rule?.primary?.label:'');
  hint.textContent=!category.value?'選擇分類後，會帶入可用的預設主責與協辦。':
   !assignmentDefaultsAvailable?'暫時讀不到派單預設，請手動選擇主責與協辦。':
   (ownerOverridden||assistOverridden)?'已保留手動調整的分工。':
   missing?'預設主責 '+missing+' 不在可派單名單，請手動選擇。':'';
  hint.hidden=!hint.textContent;draw();
 }
 category.addEventListener('change',apply);
 owner.addEventListener('change',()=>{ownerOverridden=true;selected=read();draw();});
 details.addEventListener('change',e=>{
  if(e.target.type!=='checkbox')return;
  assistOverridden=true;const id=e.target.value;
  selected=e.target.checked?[...new Set([...selected,id])]:selected.filter(x=>x!==id);
  const current=read();details.firstElementChild.textContent='協辦（可多選）'+(current.length?'：'+staff.filter(p=>current.includes(p.id)).map(label).join('、'):'');
 });
 return {read,apply,reset(saved=null){ownerOverridden=assistOverridden=!!saved;selected=saved||[];details.open=false;apply();},draw};
}
const dispatchAssignment=makeAssignmentPicker('category','assignee','dispatchAssist','assignmentHint');
let workScopeUser=null;
const canSwitchWorkScope=()=>Boolean(user&&(role!=='staff'||user.teamReview));
function applyWorkScope(params,view=$('managerStaff').value){
 if(role==='staff'){
  if(!user?.teamReview||view===user.id)return params;
  params.set('team','1');
 }
 if(view)params.set('owner',view);
 if(role!=='staff'&&view&&view===user?.id)params.set('involved','1');
 return params;
}
const workPeople=()=>user?.id&&!staff.some(s=>s.id===user.id)?[{id:user.id,label:user.surname||'我'},...staff]:staff;
function setStaff(){
 const old=$('managerStaff').value, previous=$('assignee').value;
 const options=staff.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.label)+(s.id===user?.id?'（我）':'')+'</option>').join('');
 $('assignee').innerHTML='<option value="">選擇承辦人</option>'+options;
 const people=workPeople(),same=workScopeUser===user;
 const me=people.find(x=>x.id===user?.id);
 $('managerStaff').replaceChildren(
  ...(me?[new Option('我｜'+me.label,me.id)]:[]),
  new Option('全看｜所有同仁',''),
  ...people.filter(x=>x.id!==user?.id).map(x=>new Option(x.label,x.id)));
 $('managerStaff').value=same&&(!old||people.some(x=>x.id===old))?old:(me?.id||'');
 workScopeUser=user;
 if(staff.some(s=>s.id===previous))$('assignee').value=previous;
 dispatchAssignment.draw();
}
let toastTimer;
function toast(t){$('toast').textContent=t;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').textContent='',4300);}
const teamTicketPath=path=>role==='staff'&&user?.teamReview?path+'?team=1':path;
const photoUrl=t=>'tickets/'+encodeURIComponent(t.id)+'/photo';
const badge=(key,label=labels[key])=>'<span class="pill '+esc(key)+'">'+esc(label)+'</span>';
const action=(key,label,style='secondary',icon)=>'<button type="button" data-step="'+esc(key)+'" class="'+style+'">'+(icon?FlowIcons.svg(icon)+' ':'')+esc(label)+'</button>';
function setBoardData(r){
 if(user)void refreshFlowPush();
 listRevision++;tasks=r.tickets;if(r.staff){staff=r.staff;setStaff();}
 if(user&&usesWorkSearch())kickWorkSearch(120);
 if(user&&!$('calendarPage').hidden)refreshCalendarWhenVisible();
 lastSync=new Date().toLocaleTimeString('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hour12:false});
}
function showSync(msg){$('sync').textContent=msg;$('sync').hidden=!msg;}
function clearFilters(keepView=false){drawerOpen='';filter='all';if(!keepView)$('managerStaff').value='';$('categoryFilter').value='';$('search').value='';}
const drawerKeys=['new','working','review'];
function drawerLayout(plan,show){
 const wrap=$('queueDrawers'),results=$('queueResults'),home=$('queueResultsHome');
 const active=document.activeElement;let restore=active?.closest('#queueDrawers [data-drawer]')?.dataset.drawer;
 const open=show&&plan.some(x=>x.key===drawerOpen)?drawerOpen:'';
 if(!open&&results.parentElement!==home)home.append(results);
 wrap.hidden=!show;
 if(!show){results.hidden=false;return;}
 let at=wrap.firstElementChild;
 for(const {key,count} of plan){
  let row=Array.from(wrap.children).find(el=>el.dataset.group===key);
  if(!row){
   row=document.createElement('section');row.className='queue-drawer';row.dataset.group=key;
   row.innerHTML='<h3><button type="button" class="drawer-summary" data-drawer="'+key+'" aria-expanded="false" aria-controls="drawer-panel-'+key+'"><span>'+labels[key]+'</span><strong></strong><span class="drawer-chevron" aria-hidden="true">'+FlowIcons.svg('chevron-down')+'</span></button></h3><div class="drawer-panel" id="drawer-panel-'+key+'" hidden></div>';
  }
  if(row!==at)wrap.insertBefore(row,at);
  at=row.nextElementSibling;
  const summary=row.firstElementChild.firstElementChild, panel=row.lastElementChild, expanded=open===key;
  summary.setAttribute('aria-expanded',String(expanded));
  summary.querySelector('strong').textContent=count+' 件';
  panel.hidden=!expanded;
  if(expanded&&results.parentElement!==panel)panel.append(results);
 }
 for(const row of Array.from(wrap.children))if(!plan.some(x=>x.key===row.dataset.group))row.remove();
 results.hidden=!open;
 if(restore&&!active?.isConnected)(wrap.querySelector('[data-drawer="'+restore+'"]')||wrap.querySelector('[data-drawer]')||$('search')).focus({preventScroll:true});
}
$('queueDrawers').onclick=e=>{
 const b=e.target.closest('[data-drawer]');if(!b)return;
 const key=b.dataset.drawer;
 drawerOpen=drawerOpen===key?'':key;filter=drawerOpen||'all';kickWorkSearch();
};
$('queueReset').onclick=()=>{
 drawerOpen='';filter='all';$('search').value='';resetWorkSearch();kickWorkSearch();$('search').focus();
};
function render(){
 const v=modes[role],today=day(),nowTime=SGUT_CYCLE.time(new Date());
 const date=$('commandDate');if(date.dateTime!==today){date.dateTime=today;date.textContent=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'long',day:'numeric',weekday:'short'}).format(new Date(today+'T04:00:00Z')).replace('（','・').replace('）','');}
 $('heroRole').textContent=v.role;$('heroTitle').textContent=role==='staff'?v.title:'今日指揮台';
 $('actions').hidden=!['dispatch','lead'].includes(role);$('assigneeHint').hidden=!['dispatch','lead'].includes(role)||staff.length>0;
 $('camera').disabled=$('text').disabled=!staff.length;$('filters').hidden=!canSwitchWorkScope();
 const view=$('managerStaff'),scope=$('commandScope');
 scope.hidden=!canSwitchWorkScope();scope.textContent=!canSwitchWorkScope()?'':view.value===user?.id?'我的視角':view.value?'視角：'+(view.selectedOptions[0]?.textContent||'個人'):'全看視角';
 $('personalReminderSettings').hidden=!['staff','dispatch','reviewer'].includes(role);
 $('metrics').classList.toggle('metrics-staff',role==='staff');
 const focus=document.activeElement,metricKey=focus?.closest('#metrics [data-filter]')?.dataset.filter,chipKey=focus?.closest('#statusFilters [data-filter]')?.dataset.filter,cardKey=focus?.closest('#list [data-id]')?.dataset.id;
 renderReport(today);
 const liveMetrics=[...new Set(['late','soon',...v.metrics])].filter(k=>dailyTotals?.[k]>0),metrics=$('metrics');
 $('commandQuiet').hidden=!dailyTotals||liveMetrics.length>0;
 metrics.hidden=!liveMetrics.length;metrics.dataset.count=String(liveMetrics.length);
 metrics.innerHTML=liveMetrics.map(k=>'<button type="button" class="metric" data-filter="'+k+'" aria-pressed="'+(k===filter)+'"><strong>'+dailyTotals[k]+'</strong><span>'+labels[k]+'</span></button>').join('');
 const isQuery=hasWorkQuery(),drawers=!isQuery&&(filter==='all'||!!drawerOpen),plan=drawersFor(view.value&&view.value===user?.id?'staff':role,dailyTotals);
 drawerLayout(plan,drawers);
 $('queueReset').hidden=drawers;
 const choices=drawers?[]:['all','late','soon','new','working','review','change','blocked'].filter(k=>k==='all'||dailyTotals?.[k]>0);
 $('statusFilters').innerHTML=choices.map(k=>'<button class="chip" type="button" data-filter="'+k+'" aria-pressed="'+(filter===k)+'">'+labels[k]+'</button>').join('');
 $('statusFilters').hidden=drawers;
 const rows=workHits;
 $('listTitle').textContent=drawers?'待辦工單':filter==='all'?'搜尋結果':labels[filter]+'工單';
 $('listTitle').classList.toggle('sr-only',drawers);
 $('listMeta').textContent=drawers?'':(workLoading?'正在搜尋…':workError?'暫時無法載入結果':workTotal?'顯示 '+rows.length+'／'+workTotal+' 筆':'');
 const noQueue=$('queueNotice');noQueue.hidden=!drawers||plan.length>0;
 if(!noQueue.hidden){
  const empty=dailyTotals?['目前沒有待辦工單','已結案的案件可切到「歷史速查」。']:dailyError?['暫時讀不到待辦','可以按右上角的更新圖示再試一次。']:['正在讀取待辦',''];
  noQueue.innerHTML='<strong>'+empty[0]+'</strong>'+(empty[1]?'<p>'+empty[1]+'</p>':'');
 }
 $('queueReadout').textContent=drawers&&drawerOpen?(workLoading?'讀取工單…':workError||(workMore?'已顯示 '+rows.length+'／'+workTotal+' 件':'')):'';
 $('queueReadout').hidden=!$('queueReadout').textContent;
 $('workMore').hidden=!workMore;
 $('list').innerHTML=rows.length?rows.map(t=>{
  const due=deadline(t,today,nowTime),latest=t.log?.findLast(x=>x.kind!=='checkpoint-config')?.note||'尚無進度紀錄',mine=actingAsAssignee(t),next=mine?(t.status==='new'?'開啟並接單':needsSupplement(t)?'開啟並補件':['active','blocked'].includes(t.status)?'開啟並回報':'看工單'):['dispatch','lead'].includes(role)?(t.change?('審核'+pendingLabel(t)):t.status==='review'?'查看驗收':'看工單'):role==='reviewer'&&t.status==='review'?'查看驗收':isCollaborator(t)?'開啟協辦工單':'看工單';
  const peerReview=!mine&&t.status==='review'&&t.reviewAccess?.close&&!t.change;
  const guided=peerReview|| (mine?t.status!=='review':['dispatch','lead'].includes(role)&&!!(t.change||t.status==='review')||!mine&&role==='reviewer'&&t.status==='review'&&(!t.reviewAccess||t.reviewAccess.close));
  return '<button type="button" class="card '+(due==='late'?'overdue':'')+(t.marker?' marked mark-'+esc(t.marker):'')+'" data-id="'+esc(t.id)+'"><div class="work-card-kicker"><span class="work-category">'+esc(SGUT_CATEGORIES.label(t.category))+'</span><span class="ticket sr-only">'+esc(t.id)+'</span><span class="case-states">'+(due?badge(due,due==='late'?'逾期':'今日到期')+' ':'')+((drawers&&drawerOpen===t.status)||(drawers&&drawerOpen==='working'&&t.status==='active')?'':badge(t.status))+(needsSupplement(t)?' '+badge('supplement','待補件'):'')+(t.change?' '+badge('change','待審'+pendingLabel(t)):'')+'</span></div><h3 class="case-title">'+esc(t.title)+'</h3><div class="cardmeta"><span>主責 '+esc(t.owner)+'</span>'+(t.due?'<span>期限 '+esc(t.due)+'</span>':'')+(t.appointment?'<span>預約 '+esc(t.appointment)+'</span>':'')+(t.hasPhoto?'<span>有照片</span>':'')+'</div>'+(t.log?.length?'<p class="cardnote">'+esc(latest)+'</p>':'')+(guided?'<span class="card-action card-next">'+(peerReview?'查看驗收':next)+'</span>':'<span class="work-card-arrow" aria-hidden="true">'+FlowIcons.svg('chevron-right')+'</span>')+'</button>';
 }).join(''):workLoading?'':workError?'<div class="work-notice"><strong>暫時讀不到工單</strong><p>可重新整理後再試。</p></div>':'<div class="work-notice"><strong>'+(!drawers?'沒有符合條件的工單':'這個分類目前沒有工單')+'</strong><p>'+(!drawers?'可調整關鍵字或放寬條件。':'有新的工單時會顯示在這裡。')+'</p>'+(!drawers?'<button id="clearQuery" class="workspace-utility" type="button">清除搜尋與篩選</button>':'')+'</div>';
 if(metricKey||chipKey||cardKey){
  const target=metricKey?(Array.from($('metrics').children).find(b=>b.dataset.filter===metricKey)||Array.from($('statusFilters').children).find(b=>b.dataset.filter===metricKey)):chipKey?Array.from($('statusFilters').children).find(b=>b.dataset.filter===chipKey):Array.from($('list').children).find(b=>b.dataset.id===cardKey);
  (target||(!$('queueReset').hidden?$('queueReset'):$('search')))?.focus({preventScroll:true});
 }
}
$('boardTab').onclick=()=>{showSchedules(false);render();};
function leaveDrawerForSearch(){if(drawerOpen){drawerOpen='';filter='all';}}
$('search').oninput=()=>{leaveDrawerForSearch();kickWorkSearch(200);};$('managerStaff').onchange=()=>{kickWorkSearch();if(typeof historyScopeChanged==='function')historyScopeChanged();};$('categoryFilter').onchange=()=>{kickWorkSearch();invalidateHistory();};
function selectFilter(e){const b=e.target.closest('[data-filter]');if(!b)return;drawerOpen='';filter=filter===b.dataset.filter?'all':b.dataset.filter;kickWorkSearch();}
$('statusFilters').onclick=selectFilter;
$('metrics').onclick=e=>{
 const b=e.target.closest('[data-filter]');if(!b)return;
 showWorkQueue(false);const replaced=hasWorkQuery();drawerOpen='';filter=b.dataset.filter;
 $('search').value='';resetWorkSearch();kickWorkSearch();
 // Counts are scoped by person and category, not by old keywords or advanced filters.
 const title=$('listTitle');
 title.focus({preventScroll:true});title.scrollIntoView({block:'start',behavior:'instant'});
 if(replaced)toast('已改用指揮台篩選，保留目前的人員與分類。');
};
async function refreshBoard(manual=false){
 if(!user||updating||document.querySelector('dialog[open]'))return;
 if(refresher){if(manual)toast('資料正在更新。');return;}
 const identity=user,rev=listRevision;const button=$('refresh');
 if(['staff','admin','reviewer'].includes(user.role))loadPersonalReminders(manual);
 refresher=fetchBoard(manual);if(manual){button.setAttribute('aria-disabled','true');$('refreshLabel').textContent='更新中…';button.dataset.loading='true';}
 try{
  const r=await refresher;if(user!==identity||updating||rev!==listRevision)return;
  if(document.querySelector('dialog[open]'))return;
  if(r.generated)toast('定期交辦已建立 '+r.generated+' 張工單。');
  if(manual||JSON.stringify(r.tickets)!==JSON.stringify(tasks)||JSON.stringify(r.staff)!==JSON.stringify(staff)){setBoardData(r);render();invalidateHistory();}
  else{dailyKey='';renderReport(day());}
  if(manual){$('workUpdated').textContent='已更新 '+lastSync;$('workUpdated').hidden=false;}
  showSync(r.scheduleFailure?'定期工單暫時未能檢查，可按「重新整理」重試。':'');
 }catch(e){
  if(user!==identity)return;
  if(e.status===401){await expireSession();return;}
  if(manual)$('workUpdated').hidden=true;
  showSync('暫時無法更新。下方是最後成功載入的資料，可按「重新整理」再試。');
 }finally{refresher=null;if(manual){button.removeAttribute('aria-disabled');$('refreshLabel').textContent='重新整理';delete button.dataset.loading;}}
}
$('refresh').onclick=()=>refreshBoard(true);
function clearPhoto(){
 fileJob++;img='';loading=false;
 for(const k of ['file','fileCamera'])$(k).value='';
 $('preview').hidden=true;$('preview').removeAttribute('src');$('removePhoto').hidden=true;
 $('photoState').textContent='照片附件（選填）';$('save').disabled=updating;
}
function hasDraft(){if($('newCheckpoints')?.querySelector('[data-checkpoint-time]'))return true;return $('requiresReview').checked||$('locationField').value.trim()||$('instruction').value.trim()||$('subject').value.trim()||img||loading||$('assignee').value||$('category').value||$('appointment').value||$('due').value!==day(1);}
function closeSheet(dialog){
 if(updating)return;
 if(dialog.id==='newDlg'&&hasDraft()&&!confirm('還沒派單。確定要關閉並放棄這次填寫嗎？'))return;
 if(dialog.id==='detail'&&hasDetailDraft()&&!confirm('回報內容還沒送出。確定要關閉嗎？'))return;
 dialog.close();
}
// Keep private draft material in memory. Warn on supported browsers before a user-initiated reload/navigation.
window.addEventListener('beforeunload',e=>{
 if(!($('newDlg').open&&hasDraft()||$('detail').open&&hasDetailDraft()))return;
 e.preventDefault();e.returnValue=true;
});
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>closeSheet($(b.dataset.close)));
for(const id of ['newDlg','detail'])$(id).addEventListener('cancel',e=>{e.preventDefault();closeSheet($(id));});
function openNew(photo){
 $('newForm').reset();resetDispatchCheckpoints();$('dispatchReviewChoice').hidden=!user?.teamReview;$('newExtras').open=false;$('dispatchPhotoMenu').open=false;$('assignee').value='';dispatchAssignment.reset();$('due').value=day(1);$('due').min=day();$('newError').textContent='';clearPhoto();
 createKey=crypto.randomUUID();pendingPayload='';$('save').textContent='確認派單';newTrigger=document.activeElement;
 $('newDlg').showModal();if(photo)$('fileCamera').click();else $('subject').focus();
}
$('newDlg').addEventListener('close',()=>{clearPhoto();newTrigger?.focus({preventScroll:true});});
$('camera').onclick=()=>openNew(true);$('text').onclick=()=>openNew(false);
function dispatchPhotoInput(id){
 const menu=$('dispatchPhotoMenu');menu.open=false;menu.querySelector('summary').focus();$(id).value='';$(id).click();
}
$('takePhoto').onclick=()=>dispatchPhotoInput('fileCamera');$('pickPhoto').onclick=()=>dispatchPhotoInput('file');
$('removePhoto').onclick=()=>{clearPhoto();$('dispatchPhotoMenu').querySelector('summary').focus();};
async function jpegForUpload(f){
 const url=URL.createObjectURL(f);
 try{
  const photo=new Image();photo.src=url;await photo.decode();
  const c=document.createElement('canvas');let candidate='';
  for(const [max,quality] of [[1600,.82],[1400,.78],[1150,.74],[850,.68],[640,.63]]){
   const ratio=Math.min(1,max/Math.max(photo.width,photo.height));
   c.width=Math.max(1,Math.round(photo.width*ratio));c.height=Math.max(1,Math.round(photo.height*ratio));
   const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(photo,0,0,c.width,c.height);
   candidate=c.toDataURL('image/jpeg',quality);if(candidate.length<500000)break;
  }
  if(!candidate.startsWith('data:image/jpeg;base64,')||candidate.length>=500000)throw Error('照片太大');
  return candidate;
 }finally{URL.revokeObjectURL(url);}
}
async function choosePhoto(input){
 const f=input.files[0];if(!f)return;
 const job=++fileJob;$('newError').textContent='';loading=true;$('save').disabled=true;$('photoState').textContent='正在處理照片…';
 try{
  const candidate=await jpegForUpload(f);if(job!==fileJob)return;
  img=candidate;$('preview').src=img;$('preview').hidden=false;$('removePhoto').hidden=false;$('photoState').textContent='已附上一張照片';
 }catch{if(job===fileJob){$('newError').textContent='讀不到這張照片。可換一張、重拍，或只填文字。';$('photoState').textContent=img?'保留原先照片':'尚未附照片';}}
 finally{if(job===fileJob){loading=false;$('save').disabled=false;input.value='';}}
}
$('file').onchange=e=>choosePhoto(e.target);$('fileCamera').onchange=e=>choosePhoto(e.target);
$('newForm').onsubmit=async e=>{
 e.preventDefault();if(loading||updating)return;
 const title=$('subject').value.trim(),owner=$('assignee').value,due=$('due').value,category=$('category').value,appointment=$('appointment').value;
 if(!title&&!img){$('newError').textContent='請填寫交辦說明，或附上一張照片。';$('subject').focus();return;}
 if(!owner){$('newError').textContent='請選擇承辦人。';$('assignee').focus();return;}
 if(!SGUT_CATEGORIES.isValid(category)){$('newError').textContent='請選擇工作分類。';$('category').focus();return;}
 let checkpointTimes;try{checkpointTimes=getDispatchCheckpoints();}catch(err){$('newError').textContent=err.message;return;}
 const form={title,checkpointTimes,location:$('locationField').value.trim(),instruction:$('instruction').value.trim(),photo:img,owner,collaborators:dispatchAssignment.read(),due,category,appointment,...(user?.teamReview?{requiresReview:$('requiresReview').checked}:{})},signature=JSON.stringify(form);
 if(pendingPayload&&signature!==pendingPayload)createKey=crypto.randomUUID();
 pendingPayload=signature;
 updating=true;$('save').disabled=true;$('save').textContent='派單中…';$('newError').textContent='';
 try{
  const identity=user;
  const r=await api('tickets',{...form,requestKey:createKey});
  if(user!==identity)return;
  clearFilters(true);resetWorkSearch();setBoardData(r);$('newDlg').close();render();const receipt=$('recentDispatch');receipt.hidden=false;receipt.textContent='已派單 '+r.id+' · 查看工單';receipt.onclick=()=>openDailyTicket(r.id);toast('已派單：'+r.id);
 }catch(e){
  $('newError').textContent=e.status===401?'登入已到期。請先複製說明，再重新登入。':!e.status||e.status>=500?'尚未確認派單結果，文字和照片仍在。網路恢復後可用原內容再次確認，不會重複開單。':e.message;
 }
 finally{updating=false;$('save').disabled=false;$('save').textContent='確認派單';}
};
$('list').onclick=e=>{
 if(e.target.closest('#clearQuery')){clearFilters(true);resetWorkSearch();kickWorkSearch();$('search').focus();return;}
 const b=e.target.closest('[data-id]');if(b)openTicket(b.dataset.id,workHits.find(t=>t.id===b.dataset.id)||null);
};
