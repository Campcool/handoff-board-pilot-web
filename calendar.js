'use strict';
const calendarDate=(y,m,d)=>new Date(Date.UTC(y,m,d)).toISOString().slice(0,10);
const calendarDays=['一','二','三','四','五','六','日'];
const calendarWeekStart=key=>SGUT_CYCLE.add(key,-((new Date(key+'T00:00:00Z').getUTCDay()+6)%7));
function calendarWindow(key,mode){
 const [y,m]=key.split('-').map(Number);
 if(mode==='week'){const start=calendarWeekStart(key);return [start,SGUT_CYCLE.add(start,6)];}
 const start=calendarWeekStart(calendarDate(y,m-1,1));
 const last=calendarDate(y,m,0);return [start,SGUT_CYCLE.add(calendarWeekStart(last),6)];
}
function calendarShift(key,mode,n){
 if(mode==='week')return SGUT_CYCLE.add(key,7*n);
 const [y,m,d]=key.split('-').map(Number),last=Number(calendarDate(y,m+n,0).slice(-2));
 return calendarDate(y,m-1+n,Math.min(d,last));
}
const cal={selected:'',mode:'month',owner:'',days:new Map(),rangeRev:0,dayRev:0,offset:{},loading:{},refreshTimer:null,
 countsReady:false};
const calVisible=()=>user&& !$('calendarPage').hidden;
const personColor=id=>{const idx=staff.findIndex(p=>p.id===id);return idx<0?'cal-person-none':'cal-person-'+(idx%8);};
const calBucket={pending:['calendarPending','calendarPendingMore'],closed:['calendarClosed','calendarClosedMore']};
function resetCalendar(){
 clearTimeout(cal.refreshTimer);cal.rangeRev++;cal.dayRev++;
 cal.selected='';cal.mode='month';cal.owner='';cal.countsReady=false;cal.days.clear();cal.offset={};cal.loading={};
 $('calendarOwner').replaceChildren(new Option('全看｜全部人員',''));$('calendarGrid').replaceChildren();
 $('calendarDayTitle').textContent='';$('calendarStatus').textContent='';
 for(const [list,more] of Object.values(calBucket)){$(list).replaceChildren();$(more).hidden=true;$(more).disabled=false;}
}
function showBoardPage(page){
 const view=page==='calendar'?'calendar':page==='schedule'&&user?.role==='admin'?'schedule':'work';
 $('normalBoard').hidden=view!=='work';$('workHero').hidden=view!=='work';
 $('calendarPage').hidden=view!=='calendar';$('schedulePage').hidden=view!=='schedule';
 for(const [key,id] of [['work','boardTab'],['calendar','calendarTab'],['schedule','openSchedules']])$(id).setAttribute('aria-pressed',String(view===key));
 if(view!=='calendar'){cal.rangeRev++;cal.dayRev++;clearTimeout(cal.refreshTimer);}
}
function calendarOwners(){
 const select=$('calendarOwner'),people=workPeople();$('calendarScope').hidden=!canSwitchWorkScope();
 cal.owner=canSwitchWorkScope()?$('managerStaff').value:'';
 select.replaceChildren(new Option('全看｜全部人員',''),...people.map(p=>new Option(p.id===user?.id?'我｜'+p.label:p.label,p.id)));
 if(!people.some(p=>p.id===cal.owner))cal.owner='';
 select.value=cal.owner;
 const showTeam=canSwitchWorkScope()&&!cal.owner;
 $('calendarTeamKey').hidden=!showTeam;
 $('calendarTeamChips').innerHTML=showTeam?staff.map(p=>'<button type="button" class="calendar-team-chip '+personColor(p.id)+'" data-calendar-owner="'+esc(p.id)+'"><i aria-hidden="true"></i>'+esc(p.label)+(p.id===user?.id?'（我）':'')+'</button>').join(''):'';
}
const calendarShort=key=>key.slice(5).replace('-', '/').replace(/(^|\/)0/g,'$1');
function paintCalendarGrid(){
 const [from,to]=calendarWindow(cal.selected,cal.mode),today=day(),ownMonth=cal.selected.slice(0,7);
 const [y,m]=ownMonth.split('-');
 $('calendarPeriod').textContent=cal.mode==='month'?y+' 年 '+Number(m)+' 月':from.slice(0,4)+' 年 '+calendarShort(from)+'–'+calendarShort(to);
 $('calendarWeek').setAttribute('aria-pressed',String(cal.mode==='week'));$('calendarMonth').setAttribute('aria-pressed',String(cal.mode==='month'));
 const focus=document.activeElement?.dataset?.calendarDate,nLabel=n=>n>99?'99+':n;
 let html=calendarDays.map(label=>'<div class="calendar-weekday" aria-hidden="true">'+label+'</div>').join('');
 for(let d=from;d<=to;d=SGUT_CYCLE.add(d,1)){
  const c=cal.days.get(d)||{},p=Number(c.pending)||0,h=Number(c.closed)||0;
  const people=canSwitchWorkScope()&&!cal.owner&&Array.isArray(c.people)?c.people:[];
  const dots=people.length?'<span class="calendar-person-dots" aria-hidden="true">'+people.slice(0,3).map(x=>'<i class="'+personColor(x.id)+'"></i>').join('')+(people.length>3?'<small>+'+(people.length-3)+'</small>':'')+'</span>':'';
  const owners=people.length?'，主責 '+people.map(x=>x.label).join('、'):'';
  const counts=cal.countsReady?'待辦 '+p+' 件，已結案 '+h+' 件':'件數未取得';
  html+='<button type="button" class="calendar-cell'+(cal.mode==='month'&&!d.startsWith(ownMonth)?' outside':'')+'" data-calendar-date="'+d+'"'+(d===today?' aria-current="date"':'')+' aria-pressed="'+(d===cal.selected)+'" aria-label="'+d+'，'+counts+esc(owners)+'"><span>'+Number(d.slice(-2))+'</span><span class="calendar-counts">'+(p?'<span class="calendar-open">'+nLabel(p)+'</span>':'')+(h?'<span class="calendar-closed">'+nLabel(h)+'</span>':'')+'</span>'+dots+'</button>';
 }
 $('calendarGrid').innerHTML=html;
 if(focus)$('calendarGrid').querySelector('[data-calendar-date="'+focus+'"]')?.focus({preventScroll:true});
}
function setCalendarStatus(msg,retry=false){
 const status=$('calendarStatus');status.textContent=msg;
 if(!retry)return;
 const button=dailyButton('重試日曆',()=>{
  const focused=document.activeElement===button;
  void loadCalendarRange(cal.countsReady,true);
  if(focused){status.tabIndex=-1;status.focus({preventScroll:true});}
 });
 status.append(' ',button);
}
const calendarParams=extras=>applyWorkScope(new URLSearchParams(extras),cal.owner);
async function loadCalendarRange(preserve=false,manualRetry=false){
 if(!calVisible())return;
 const identity=user,id=++cal.rangeRev,[from,to]=calendarWindow(cal.selected,cal.mode);
 if(!preserve){cal.countsReady=false;cal.days.clear();paintCalendarGrid();}
 if(!preserve||manualRetry)setCalendarStatus('正在讀取日曆…');
 try{
  const result=await api('tickets/calendar?'+calendarParams({from,to}));
  if(user!==identity||id!==cal.rangeRev||!calVisible())return;
  cal.days=new Map(result.days.map(row=>[row.date,row]));cal.countsReady=true;paintCalendarGrid();setCalendarStatus('');
 }catch(e){if(user===identity&&id===cal.rangeRev&&calVisible())setCalendarStatus('日曆讀取失敗。',true);}
}
function paintAgendaRow(t){
 const when=t.status==='done'?'結案 '+(t.closedAt||'時間未記錄') : t.appointment?'預約 '+t.appointment:'期限 '+t.due;
 return '<button type="button" class="calendar-ticket" data-calendar-ticket="'+esc(t.id)+'" data-closed-at="'+esc(t.closedAt||'')+'"><strong>'+esc(t.title)+'</strong><span>'+esc(t.id)+' · <b class="calendar-ticket-person '+personColor(t.ownerId)+'"><i aria-hidden="true"></i>'+esc(t.owner)+'</b> · '+esc(labels[t.status]||t.status)+'</span><small>'+esc(when)+'</small></button>';
}
async function loadCalendarDay(kind,append=false){
 const identity=user,rev=cal.dayRev,selected=cal.selected,owner=cal.owner,[body,more]=calBucket[kind],list=$(body),button=$(more);
 const offset=append?(cal.offset[kind]||0):0;
 if(!calVisible()||cal.loading[kind]===rev)return;
 cal.loading[kind]=rev;button.disabled=true;
 const check=()=>identity===user&&calVisible()&&rev===cal.dayRev&&selected===cal.selected&&owner===cal.owner;
 if(!append){button.hidden=true;list.textContent='讀取中…';}
 try{
  const result=await api('tickets/calendar?'+calendarParams({day:selected,kind,offset}));
  if(!check())return;
  const html=result.rows.map(paintAgendaRow).join('');
  if(append)list.insertAdjacentHTML('beforeend',html);
  else list.innerHTML=html||'<p class="muted calendar-empty">'+(kind==='pending'?'沒有排在這天的待辦。':'這天沒有可按結案日期顯示的工單。')+'</p>';
  cal.offset[kind]=offset+result.rows.length;button.hidden=!result.more;
 }catch(e){
  if(check()){
   if(append)toast('讀取更多失敗，請再試一次。');
   else list.replaceChildren(dailyButton('讀取失敗，重試',()=>loadCalendarDay(kind)));
  }
 }finally{if(check()){delete cal.loading[kind];button.disabled=false;}}
}
function selectCalendarDate(d,reloadRange=true){
 const range=cal.selected&&calendarWindow(cal.selected,cal.mode).join(',');
 cal.selected=d;cal.dayRev++;cal.loading={};cal.offset={};
 $('calendarDayTitle').textContent=d.slice(0,4)+' 年 '+Number(d.slice(5,7))+' 月 '+Number(d.slice(-2))+' 日';
 paintCalendarGrid();
 if(reloadRange&&range!==calendarWindow(d,cal.mode).join(','))void loadCalendarRange();
 for(const kind of Object.keys(calBucket))void loadCalendarDay(kind);
}
function refreshCalendarWhenVisible(){
 clearTimeout(cal.refreshTimer);
 cal.refreshTimer=setTimeout(()=>{if(calVisible()&&!$('detail').open){calendarOwners();void loadCalendarRange(true);selectCalendarDate(cal.selected,false);}},220);
}
$('calendarTab').onclick=()=>{
 if(!user)return;
 showBoardPage('calendar');calendarOwners();selectCalendarDate(cal.selected||day(),false);void loadCalendarRange();$('calendarTitle').focus({preventScroll:true});
};
function changeCalendarMode(mode){
 if(!calVisible())return;
 if(cal.mode!==mode){cal.mode=mode;paintCalendarGrid();}
 void loadCalendarRange();
}
$('calendarWeek').onclick=()=>changeCalendarMode('week');$('calendarMonth').onclick=()=>changeCalendarMode('month');
$('calendarPrev').onclick=()=>selectCalendarDate(calendarShift(cal.selected,cal.mode,-1));
$('calendarNext').onclick=()=>selectCalendarDate(calendarShift(cal.selected,cal.mode,1));
$('calendarToday').onclick=()=>{selectCalendarDate(day(),false);void loadCalendarRange();};
function filterCalendarOwner(id){
 const view=$('managerStaff');
 if(view.value!==id){view.value=id;view.dispatchEvent(new Event('change'));}
 calendarOwners();selectCalendarDate(cal.selected,false);void loadCalendarRange();
}
$('calendarOwner').onchange=()=>filterCalendarOwner($('calendarOwner').value);
$('calendarTeamChips').onclick=e=>{
 const b=e.target.closest('[data-calendar-owner]');if(b){filterCalendarOwner(b.dataset.calendarOwner);$('calendarOwner').focus();}
};
$('calendarGrid').onclick=e=>{const b=e.target.closest('[data-calendar-date]');if(b)selectCalendarDate(b.dataset.calendarDate);};
$('calendarPendingMore').onclick=()=>loadCalendarDay('pending',true);
$('calendarClosedMore').onclick=()=>loadCalendarDay('closed',true);
$('calendarPage').addEventListener('click',async e=>{
 const b=e.target.closest('[data-calendar-ticket]');if(!b||b.disabled)return;
 const identity=user,id=b.dataset.calendarTicket;b.disabled=true;
 try{
  const r=await api(teamTicketPath('tickets/'+encodeURIComponent(id)));
  if(user===identity&&calVisible())openTicket(id,{...r.ticket,closedAt:r.ticket.closedAt||b.dataset.closedAt||null});
 }catch(e){if(user===identity&&calVisible())toast(e.message);}
 finally{b.disabled=false;}
});
$('detail').addEventListener('close',refreshCalendarWhenVisible);
