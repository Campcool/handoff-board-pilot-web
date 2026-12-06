'use strict';
const filterBasis={appointment:'預約時間',due:'完成期限',opened:'開單時間',handled:'處理歷程時間',closed:'結案時間'};
const filterActions={note:'備註／回報',accept:'接單',appointment:'改約',transfer:'改派',reschedule:'變更完成期限',block:'標記卡關',review:'送驗收',return:'退回補件',close:'結案',categorize:'調整分類'};
const filterData={active:{},archive:{}};
const eId=(scope,name)=>scope+'-'+name;
const filterNode=(scope,name)=>$(eId(scope,name));
function filterMarkup(scope){
 const opt=(k,v)=>'<option value="'+esc(k)+'">'+esc(v)+'</option>';
 const sel=(label,key,options)=>'<div><label for="'+eId(scope,key)+'">'+label+'</label><select id="'+eId(scope,key)+'">'+options+'</select></div>';
 const input=(label,key,type,attrs='')=>'<div><label for="'+eId(scope,key)+'">'+label+'</label><input id="'+eId(scope,key)+'" type="'+type+'" '+attrs+'></div>';
 const opts=Object.entries(filterBasis).filter(([k])=>scope==='archive'||k!=='closed').map(([k,v])=>opt(k,v)).join('');
 return '<details class="advanced-filters" id="'+eId(scope,'filters')+'"><summary>進階篩選 <span id="'+eId(scope,'summary')+'"></span></summary><form id="'+eId(scope,'form')+'" class="advanced-form">'+
  '<div class="advanced-grid">'+input('精確單號','number','text','maxlength="20" placeholder="例如 GA-002"')+
  sel('處理類型','action',opt('','不限處理類型')+Object.entries(filterActions).map(([k,v])=>opt(k,v)).join(''))+
  (scope==='archive'?sel('工作分類','class',categoryOptions(true)):'')+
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
  const id=val('number').trim().normalize('NFKC').toUpperCase(),action=val('action'),dateBy=val('basis'),category=filterNode(scope,'class')?.value||'';
  const dateFrom=val('fromDate'),dateTo=val('toDate'),timeFrom=val('fromTime'),timeTo=val('toTime'),err=filterNode(scope,'error');
  const from=dateFrom+(dateFrom&&timeFrom?'T'+timeFrom:''),to=dateTo+(dateTo&&timeTo?'T'+timeTo:'');
  if(id&&(!/^(?:GA-)?\d{1,10}$/.test(id)||Number(id.replace('GA-',''))<1)){err.textContent='請輸入單號，例如 GA-002 或 2。';filterNode(scope,'number').focus();return;}
  if((timeFrom&&!dateFrom)||(timeTo&&!dateTo)){err.textContent='有填時間時，也需要填同一側的日期。';return;}
  if(from&&to&&(dateFrom+' '+(timeFrom||'00:00'))>(dateTo+' '+(timeTo||'23:59'))){err.textContent='起始時間不能晚於結束時間。';return;}
  err.textContent='';filterData[scope]={id,action,dateBy,from,to,category};
  const n=[id,action,from||to,category].filter(Boolean).length;
  filterNode(scope,'summary').textContent=n?' · '+n+' 項已套用':'';
  filterNode(scope,'filters').open=false;filterNode(scope,'filters').querySelector('summary').focus({preventScroll:true});
  if(scope==='active'){leaveDrawerForSearch();kickWorkSearch();}else loadHistory();
 };
 filterNode(scope,'clear').onclick=()=>{resetFilterForm(scope);if(scope==='active')kickWorkSearch();else loadHistory();};
}
function resetFilterForm(scope){
 filterData[scope]={};
 filterNode(scope,'form').reset();filterNode(scope,'basis').value=scope==='archive'?'closed':'appointment';
 filterNode(scope,'summary').textContent='';filterNode(scope,'error').textContent='';filterNode(scope,'filters').open=false;
}
function addAdvancedParams(params,scope){
 const f=filterData[scope];for(const [k,v] of Object.entries(f))if(v&&!(k==='dateBy'&&!f.from&&!f.to))params.set(k,v);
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
 if(role!=='staff'&&$('managerStaff').value)params.set('owner',$('managerStaff').value);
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
