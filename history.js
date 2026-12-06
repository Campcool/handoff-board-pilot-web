'use strict';
const appearanceKey='sgut-board-appearance-v1';
let settings={theme:'mist',history:'collapsed'};
try{const saved=JSON.parse(localStorage.getItem(appearanceKey)||'{}');if(['mist','paper','sage'].includes(saved.theme))settings.theme=saved.theme;if(['collapsed','expanded','hidden'].includes(saved.history))settings.history=saved.history;}catch{}
let historyItems=[],historyToken=0,historyMore=false,historyOffset=0,historyTimer,historyIdentity=null;
function applyBoardTheme(theme){
 settings.theme=theme;document.documentElement.dataset.boardTheme=theme;$('boardTheme').value=theme;
}
function storeAppearance(){try{localStorage.setItem(appearanceKey,JSON.stringify(settings));}catch{}}
applyBoardTheme(settings.theme);$('historyDisplay').value=settings.history;
$('boardTheme').onchange=e=>{applyBoardTheme(e.target.value);storeAppearance();};
$('historyDisplay').onchange=e=>{settings.history=e.target.value;storeAppearance();setHistoryDefault();};
function setHistoryDefault(){
 const panel=$('workHistory');panel.hidden=settings.history==='hidden';panel.open=settings.history==='expanded';
 if(panel.open&&user)loadHistory();
}
function resetHistoryView(){
 historyIdentity=user;++historyToken;clearTimeout(historyTimer);historyItems=[];historyMore=false;historyOffset=0;
 resetFilterForm('archive');$('historyQuery').value='';$('historyRange').value='all';$('historySort').value='recent';
 $('historyMeta').textContent='';$('historyList').replaceChildren();$('historyMore').hidden=true;setHistoryDefault();
}
function historyLabel(t){
 return t.closedAt?'結案 '+t.closedAt.slice(0,10):'結案日期未記錄';
}
function historyRow(t){
 return '<button type="button" class="history-row'+(t.marker?' mark-'+esc(t.marker):'')+'" data-archive-id="'+esc(t.id)+'"><span class="history-check" aria-hidden="true">✓</span><span><strong>'+esc(t.title)+'</strong><small>'+esc(t.id)+' · '+esc(t.owner)+' · '+esc(SGUT_CATEGORIES.label(t.category))+'</small></span><span class="history-date">'+esc(historyLabel(t))+'</span></button>';
}
function showHistory(){
 $('historyList').innerHTML=historyItems.map(historyRow).join('');
 $('historyMeta').textContent=historyItems.length?'已列出 '+historyItems.length+' 筆歷史工單。':'沒有符合條件的歷史工單。';
 $('historyMore').hidden=!historyMore;
}
async function loadHistory(append=false){
 if(!user||!$('workHistory').open||$('workHistory').hidden)return;
 clearTimeout(historyTimer);
 const token=++historyToken,identity=user,params=new URLSearchParams({
  q:$('historyQuery').value,range:$('historyRange').value,sort:$('historySort').value,offset:String(append?historyOffset:0)});
 if(role!=='staff'&&$('managerStaff').value)params.set('owner',$('managerStaff').value);
 if($('categoryFilter').value)params.set('category',$('categoryFilter').value);
 addAdvancedParams(params,'archive');
 const more=$('historyMore');more.disabled=true;$('historyMeta').textContent='正在查找歷史交辦…';
 try{const r=await api('tickets/history?'+params);if(token!==historyToken||user!==identity)return;
  historyIdentity=identity;historyItems=append?[...historyItems,...r.tickets.filter(t=>!historyItems.some(old=>old.id===t.id))]:r.tickets;historyMore=r.more;historyOffset=r.next;showHistory();
 }catch(e){if(token===historyToken&&user===identity)$('historyMeta').textContent=e.message;}
 finally{if(token===historyToken)more.disabled=false;}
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
$('workHistory').addEventListener('toggle',e=>{
 if(e.target.open)loadHistory();
 else if(settings.history==='hidden')e.target.hidden=true;
});
$('historyShortcut').onclick=()=>{
 const pane=$('workHistory');pane.hidden=false;const wasOpen=pane.open;pane.open=true;
 if(!$('historyQuery').value&&$('search').value)$('historyQuery').value=$('search').value;
 if(wasOpen)loadHistory();
 $('historyQuery').focus();
};
$('historyQuery').oninput=()=>{
 ++historyToken;clearTimeout(historyTimer);historyMore=false;$('historyMore').hidden=true;
 historyTimer=setTimeout(()=>loadHistory(),180);
};
$('historySort').onchange=$('historyRange').onchange=()=>loadHistory();
$('historyMore').onclick=()=>loadHistory(true);
$('historyList').onclick=e=>{
 if(user!==historyIdentity)return;
 const id=e.target.closest('[data-archive-id]')?.dataset.archiveId;
 const t=historyItems.find(x=>x.id===id);if(t)openTicket(id,t);
};
