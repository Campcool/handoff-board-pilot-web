'use strict';
const filterBasis={appointment:'預約時間',due:'完成期限',opened:'開單時間',handled:'處理歷程時間',closed:'結案時間'};
const filterActions={note:'備註／回報',accept:'接單',appointment:'改約',transfer:'改派',reschedule:'變更完成期限',block:'標記卡關',review:'送驗收',supplement:'補充驗收資料',return:'退回補件',close:'完成或結案',categorize:'調整分類'};
const filterData={active:{},archive:{}};
const eId=(scope,name)=>scope+'-'+name;
const filterNode=(scope,name)=>$(eId(scope,name));
function archiveClassOptions(){
 const pick=(value,label)=>'<label><input type="checkbox" name="archiveCategory" value="'+esc(value)+'">'+esc(label)+'</label>';
 return SGUT_CATEGORIES.groups.map(([group,label,leaves])=>
  '<fieldset><legend>'+esc(label)+'</legend><div class="archive-option-grid">'+pick('group:'+group,'全部'+label)+
  leaves.map(([id,name])=>pick(id,name)).join('')+'</div></fieldset>').join('')+
  '<fieldset><legend>其他</legend><div class="archive-option-grid">'+pick('unclassified','未分類')+'</div></fieldset>';
}
function archivePicker(name,title,body){
 return '<details id="archive-picker-'+name+'" class="archive-picker"><summary><span>'+title+'</span>'+
  '<small data-picked>不限</small></summary><div class="archive-picker-body">'+body+'</div></details>';
}
function updateArchivePickCounts(){
 for(const [name,unit] of [['category','類'],['handler','人']]){
  const picker=$('archive-picker-'+name);if(!picker)continue;
  const n=picker.querySelectorAll('input:checked').length;
  picker.querySelector('[data-picked]').textContent=n?'已選 '+n+' '+unit:'不限';
 }
}
function archiveAppliedSummary(form,{id,action,from,to,dateBy}){
 const parts=[id,filterActions[action]].filter(Boolean);
 for(const [name,unit] of [['archiveCategory','類'],['archiveHandler','人']]){
  const checked=form.querySelectorAll('input[name="'+name+'"]:checked');
  if(checked.length===1)parts.push(checked[0].parentElement.textContent.trim());
  if(checked.length>1)parts.push((unit==='類'?'分類 ':'處理人 ')+checked.length+' '+unit);
 }
 if(from||to){
  const time=value=>value.replace('T',' ');
  const range=from&&to?(from===to?time(from):time(from)+' 至 '+time(to)):from?time(from)+' 起':time(to)+' 止';
  parts.push(filterBasis[dateBy]+' '+range);
 }
 return parts.join(' · ');
}
function filterMarkup(scope){
 const opt=(k,v)=>'<option value="'+esc(k)+'">'+esc(v)+'</option>';
 const sel=(label,key,options)=>'<div><label for="'+eId(scope,key)+'">'+label+'</label><select id="'+eId(scope,key)+'">'+options+'</select></div>';
 const input=(label,key,type,attrs='')=>'<div><label for="'+eId(scope,key)+'">'+label+'</label><input id="'+eId(scope,key)+'" type="'+type+'" '+attrs+'></div>';
 const opts=Object.entries(filterBasis).filter(([k])=>scope==='archive'||k!=='closed').map(([k,v])=>opt(k,v)).join('');
 return '<details class="advanced-filters" id="'+eId(scope,'filters')+'"><summary>'+FlowIcons.svg('list-filter')+' '+(scope==='archive'?'篩選分類、處理人與期間':'更多條件')+' <span id="'+eId(scope,'summary')+'"></span></summary><form id="'+eId(scope,'form')+'" class="advanced-form">'+
  (scope==='archive'?'<p class="archive-filter-help">同一欄勾多項，符合任一即可；不同欄的條件要同時符合。</p><div class="archive-pick-stack">'+
   archivePicker('category','工作分類（可複選）',archiveClassOptions())+
   archivePicker('handler','處理人（可複選）','<p class="archive-handler-help">依有紀錄的實際處理人篩選，不只看主責。</p><p id="archiveHandlersStatus" role="status">展開後載入名單。</p><div id="archiveHandlersChoices" class="archive-option-grid"></div><button type="button" class="secondary" id="archiveHandlersRetry" hidden>重試載入</button>')+'</div>':'')+
  '<div class="advanced-grid">'+input('精確單號','number','text','maxlength="20" placeholder="例如 GA-002"')+
  sel('處理類型','action',opt('','不限處理類型')+Object.entries(filterActions).map(([k,v])=>opt(k,v)).join(''))+
  sel('日期依據','basis',opts)+
  '<div class="advanced-window">'+input('起始日期','fromDate','date')+input('起始時間（選填）','fromTime','time')+
  input('結束日期','toDate','date')+input('結束時間（選填）','toTime','time')+'</div></div>'+
  '<p class="muted">時間為台北時間。只選日期會涵蓋當天。選「處理歷程時間」和「處理類型」時，須同一筆紀錄符合。</p>'+
  '<div id="'+eId(scope,'error')+'" class="error" role="alert"></div><div class="buttonrow"><button type="submit" class="primary">套用</button><button type="button" class="link" id="'+eId(scope,'clear')+'">清除進階條件</button></div></form></details>';
}
for(const [scope,id] of [['active','activeAdvanced'],['archive','archiveAdvanced']]){
 $(id).innerHTML=filterMarkup(scope);
 resetFilterForm(scope);
 filterNode(scope,'form').onsubmit=e=>{
  e.preventDefault();const val=k=>filterNode(scope,k).value;
  const id=val('number').trim().normalize('NFKC').toUpperCase(),action=val('action'),dateBy=val('basis');
  const checked=name=>[...filterNode(scope,'form').querySelectorAll('input[name="'+name+'"]:checked')].map(x=>x.value);
  const category=scope==='archive'?checked('archiveCategory'):[],handler=scope==='archive'?checked('archiveHandler'):[];
  const dateFrom=val('fromDate'),dateTo=val('toDate'),timeFrom=val('fromTime'),timeTo=val('toTime'),err=filterNode(scope,'error');
  const from=dateFrom+(dateFrom&&timeFrom?'T'+timeFrom:''),to=dateTo+(dateTo&&timeTo?'T'+timeTo:'');
  if(id&&(!/^(?:GA-)?\d{1,10}$/.test(id)||Number(id.replace('GA-',''))<1)){err.textContent='請輸入單號，例如 GA-002 或 2。';filterNode(scope,'number').focus();return;}
  if((timeFrom&&!dateFrom)||(timeTo&&!dateTo)){err.textContent='有填時間時，也需要填同一側的日期。';return;}
  if(from&&to&&(dateFrom+' '+(timeFrom||'00:00'))>(dateTo+' '+(timeTo||'23:59'))){err.textContent='起始時間不能晚於結束時間。';return;}
  err.textContent='';filterData[scope]={id,action,dateBy,from,to,...(scope==='archive'?{category,handler}:{})};
  const n=[id,action,from||to,category.length,handler.length].filter(Boolean).length;
  filterNode(scope,'filters').dataset.applied=String(n>0);
  if(scope==='archive'&&(from||to))$('historyRange').value='all';
  filterNode(scope,'summary').textContent=scope==='archive'?archiveAppliedSummary(filterNode(scope,'form'),filterData[scope]):n?' · '+n+' 項已套用':'';
  filterNode(scope,'filters').open=false;filterNode(scope,'filters').querySelector('summary').focus({preventScroll:true});
  if(scope==='active'){leaveDrawerForSearch();kickWorkSearch();}else loadHistory();
 };
 filterNode(scope,'clear').onclick=()=>{resetFilterForm(scope);filterNode(scope,'filters').querySelector('summary').focus();if(scope==='active')kickWorkSearch();else{$('historyRange').value='all';loadHistory();}};
 if(scope==='archive')filterNode(scope,'form').addEventListener('change',updateArchivePickCounts);
}
function resetFilterForm(scope){
 filterData[scope]={};
 filterNode(scope,'form').reset();if(scope==='archive')updateArchivePickCounts();
 filterNode(scope,'basis').value=scope==='archive'?'closed':'appointment';
 filterNode(scope,'filters').dataset.applied='false';filterNode(scope,'summary').textContent='';filterNode(scope,'error').textContent='';filterNode(scope,'filters').open=false;
}
function addAdvancedParams(params,scope){
 const f=filterData[scope];
 for(const [k,v] of Object.entries(f)){
  if(Array.isArray(v)){for(const value of v)params.append(k,value);}
  else if(v&&!(k==='dateBy'&&!f.from&&!f.to))params.set(k,v);
 }
}
let workHits=[],workRevision=0,workTimer,workLoading=false,workError='',workMore=false,workOffset=0,workTotal=0;
function hasWorkQuery(){
 const {id,action,from,to}=filterData.active;
 return !!($('search').value.trim()||id||action||from||to);
}
function usesWorkSearch(){
 return Boolean(user&&(filter!=='all'||hasWorkQuery()));
}
function resetWorkSearch(){
 ++workRevision;clearTimeout(workTimer);workHits=[];workLoading=false;workError='';workMore=false;workOffset=0;workTotal=0;resetFilterForm('active');
}
async function loadWorkSearch(rev,append=false){
 if(!user||rev!==workRevision)return;
 const identity=user,params=new URLSearchParams({q:$('search').value,state:filter,offset:String(append?workOffset:0)});
 applyWorkScope(params);
 if($('categoryFilter').value)params.set('category',$('categoryFilter').value);
 addAdvancedParams(params,'active');
 workLoading=true;$('workMore').disabled=true;
 try{
  const r=await api('tickets/find?'+params);if(rev!==workRevision||identity!==user)return;
  workHits=append?[...workHits,...r.tickets.filter(t=>!workHits.some(x=>x.id===t.id))]:r.tickets;
  workMore=r.more;workOffset=r.next;workTotal=r.total;
 }catch(e){if(rev===workRevision&&identity===user){workError=e.message;workMore=false;}}
 finally{if(rev===workRevision&&identity===user){workLoading=false;$('workMore').disabled=false;render();}}
}
function kickWorkSearch(delay=0){
 const rev=++workRevision;clearTimeout(workTimer);workHits=[];workError='';workMore=false;workTotal=0;workOffset=0;workLoading=!!(user&&usesWorkSearch());render();
 if(workLoading)workTimer=setTimeout(()=>loadWorkSearch(rev),delay);
}
$('workMore').onclick=()=>loadWorkSearch(++workRevision,true);
