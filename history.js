'use strict';
const appearanceKey='sgut-board-appearance-v1';
let settings={theme:'mist',history:'collapsed'};
try{const saved=JSON.parse(localStorage.getItem(appearanceKey)||'{}');if(['mist','paper','sage'].includes(saved.theme))settings.theme=saved.theme;if(['collapsed','expanded'].includes(saved.history))settings.history=saved.history;}catch{}
let historyItems=[],historyToken=0,historyMore=false,historyOffset=0,historyTimer,historyIdentity=null,historyKey='';
let archivePeopleIdentity=null,archivePeopleLoaded=0,archivePeopleRequest=0;
function applyBoardTheme(theme){
 settings.theme=theme;document.documentElement.dataset.boardTheme=theme;$('boardTheme').value=theme;
}
function storeAppearance(){try{localStorage.setItem(appearanceKey,JSON.stringify(settings));}catch{}}
applyBoardTheme(settings.theme);$('historyDisplay').value=settings.history;
$('boardTheme').onchange=e=>{applyBoardTheme(e.target.value);storeAppearance();};
$('historyDisplay').onchange=e=>{settings.history=e.target.value;storeAppearance();setHistoryDefault();};
function showWorkQueue(archive,carryKeyword=false){
 const pane=$('workHistory'),wasOpen=pane.open&&!pane.hidden;
 if(archive&&carryKeyword&&!$('historyQuery').value&&$('search').value)$('historyQuery').value=$('search').value;
 $('activeWorkView').hidden=archive;pane.hidden=!archive;pane.open=archive;
 $('workPendingView').setAttribute('aria-pressed',String(!archive));$('historyShortcut').setAttribute('aria-pressed',String(archive));
 if(archive&&!wasOpen&&user)void loadHistory();
 if(!archive){++historyToken;clearTimeout(historyTimer);}
}
function setHistoryDefault(){showWorkQueue(settings.history==='expanded'&&!!user);}
function resetHistoryView(){
 $('workUpdated').hidden=true;
 historyIdentity=user;++historyToken;clearTimeout(historyTimer);historyItems=[];historyMore=false;historyOffset=0;historyKey='';
 resetArchivePeople();
 resetFilterForm('archive');$('historyQuery').value='';$('historyRange').value='all';$('historySort').value='recent';
 $('historyScope').hidden=true;$('historyMeta').textContent='';$('historyList').replaceChildren();$('historyMore').hidden=true;setHistoryDefault();
}
function resetArchivePeople(){
 archivePeopleIdentity=null;archivePeopleLoaded=0;++archivePeopleRequest;
 $('archiveHandlersChoices').replaceChildren();
 $('archiveHandlersStatus').textContent='展開後載入名單。';$('archiveHandlersRetry').hidden=true;
}
async function loadArchivePeople(force=false){
 if(!user)return;
 const identity=user,now=Date.now();
 if(!force&&archivePeopleIdentity===identity&&now-archivePeopleLoaded<60000)return;
 archivePeopleIdentity=identity;archivePeopleLoaded=now;const token=++archivePeopleRequest;
 const choices=$('archiveHandlersChoices'),status=$('archiveHandlersStatus'),retry=$('archiveHandlersRetry');
 status.textContent='正在載入處理人…';retry.hidden=true;
 try{
  const data=await api('tickets/history?'+applyWorkScope(new URLSearchParams({options:'handlers'})));
  if(user!==identity||token!==archivePeopleRequest)return;
  if(!Array.isArray(data.handlers))throw new Error('處理人名單暫不可用。');
  const selected=new Set([...choices.querySelectorAll('input:checked')].map(x=>x.value)),seen=new Set();
  const focused=choices.contains(document.activeElement)?document.activeElement.value:null;
  const rows=[];
  for(const person of data.handlers){
   if(!person||typeof person.label!=='string'||typeof person.id!=='string'||seen.has(person.id))continue;
   seen.add(person.id);
   const label=document.createElement('label'),input=document.createElement('input');
   input.type='checkbox';input.name='archiveHandler';input.value=person.id;input.checked=selected.has(person.id);
   label.append(input,document.createTextNode(person.label));rows.push(label);
  }
  choices.replaceChildren(...rows);
  status.textContent=rows.length?'':'目前可查看的歷史工單沒有已確認的處理人。';
  if(focused)(rows.map(x=>x.firstElementChild).find(x=>x.value===focused)||$('archive-picker-handler').querySelector('summary')).focus({preventScroll:true});
  updateArchivePickCounts();
 }catch(e){if(user===identity&&token===archivePeopleRequest){archivePeopleLoaded=0;status.textContent='處理人名單暫時載入失敗。';retry.hidden=false;}}
}
$('archive-picker-handler').addEventListener('toggle',()=>{if($('archive-picker-handler').open)void loadArchivePeople();});
$('archiveHandlersRetry').onclick=()=>void loadArchivePeople(true);
function historyLabel(t){
 return t.closedAt?'結案 '+t.closedAt.slice(0,10):'結案日期未記錄';
}
function historyRow(t){
 return '<button type="button" class="history-row'+(t.marker?' mark-'+esc(t.marker):'')+'" data-archive-id="'+esc(t.id)+'"><span class="history-check" aria-hidden="true">✓</span><span><strong>'+esc(t.title)+'</strong><small>'+esc(t.id)+' · '+esc(t.owner)+' · '+esc(SGUT_CATEGORIES.label(t.category))+'</small></span><span class="history-date">'+esc(historyLabel(t))+'</span></button>';
}
function showHistory(){
 $('historyList').innerHTML=historyItems.length?historyItems.map(historyRow).join(''):'<div class="work-notice"><strong>沒有符合的已結案工單</strong><p>試試其他關鍵字，或放寬日期和分類條件。</p></div>';
 $('historyMeta').textContent=historyItems.length?'顯示 '+historyItems.length+' 筆已結案工單':'沒有符合條件的歷史工單。';$('historyMeta').classList.toggle('sr-only',!historyItems.length);
 $('historyMore').hidden=!historyMore;
}
async function loadHistory(append=false){
 if(!user||!$('workHistory').open||$('workHistory').hidden)return;
 clearTimeout(historyTimer);
 const token=++historyToken,identity=user,params=new URLSearchParams({
  q:$('historyQuery').value,range:$('historyRange').value,sort:$('historySort').value,offset:String(append?historyOffset:0)});
 applyWorkScope(params);
 const scopeHint=$('historyScope');scopeHint.hidden=true;scopeHint.textContent='';
 addAdvancedParams(params,'archive');
 const key=new URLSearchParams(params);key.delete('offset');const signature=key.toString();
 if(!append&&historyKey!==signature){historyItems=[];historyMore=false;historyOffset=0;historyIdentity=null;$('historyList').replaceChildren();$('historyMore').hidden=true;}
 historyKey=signature;
 const more=$('historyMore');more.disabled=true;$('historyMeta').classList.remove('sr-only');$('historyMeta').textContent='正在查找歷史交辦…';
 try{const r=await api('tickets/history?'+params);if(token!==historyToken||user!==identity)return;
  historyIdentity=identity;historyItems=append?[...historyItems,...r.tickets.filter(t=>!historyItems.some(old=>old.id===t.id))]:r.tickets;historyMore=r.more;historyOffset=r.next;showHistory();
 }catch(e){if(token===historyToken&&user===identity){
  const status=$('historyMeta'),message=document.createElement('span');message.textContent=e.message;status.replaceChildren(message);
  const button=dailyButton('重試歷史查詢',()=>{
   const focused=document.activeElement===button;
   void loadHistory(append);
   if(focused){status.tabIndex=-1;status.focus({preventScroll:true});}
  });
  status.append(' ',button);
 }}
 finally{if(token===historyToken)more.disabled=false;}
}
function historyScopeChanged(){
 // Keep the selected filters. Reload discoverable labels only when switching the visible owner.
 archivePeopleLoaded=0;
 if($('workHistory').open&&$('archive-picker-handler').open)void loadArchivePeople(true);
 invalidateHistory();
}
function invalidateHistory(){
 if($('workHistory').open&&!$('workHistory').hidden)loadHistory();
}
function updateHistoryEntry(t){
 const at=historyItems.findIndex(x=>x.id===t.id);if(at<0)return;
 historyItems[at]=t;
 const old=Array.from($('historyList').children).find(x=>x.dataset.archiveId===t.id);
 if(old){const tmp=document.createElement('template');tmp.innerHTML=historyRow(t);old.replaceWith(tmp.content.firstElementChild);}
}
$('historyShortcut').onclick=()=>showWorkQueue(true,true);
$('workPendingView').onclick=()=>showWorkQueue(false);
$('historyQuery').oninput=()=>{
 ++historyToken;clearTimeout(historyTimer);historyMore=false;$('historyMore').hidden=true;
 $('historyMeta').classList.remove('sr-only');$('historyMeta').textContent='正在查找歷史交辦…';
 historyTimer=setTimeout(()=>loadHistory(),180);
};
$('historySort').onchange=()=>loadHistory();
$('historyRange').onchange=()=>{
 if($('historyRange').value!=='all'){
  const f=filterData.archive;
  delete f.from;delete f.to;f.dateBy='closed';
  for(const k of ['fromDate','toDate','fromTime','toTime'])filterNode('archive',k).value='';
  filterNode('archive','basis').value='closed';
  const count=[f.id,f.action,f.category?.length,f.handler?.length].filter(Boolean).length;
  filterNode('archive','summary').textContent=count?' · '+count+' 項已套用':'';
 }
 loadHistory();
};
$('historyMore').onclick=()=>loadHistory(true);
$('historyList').onclick=e=>{
 if(user!==historyIdentity)return;
 const id=e.target.closest('[data-archive-id]')?.dataset.archiveId;
 const t=historyItems.find(x=>x.id===id);if(t)openTicket(id,t);
};
