'use strict';
const detailForms={
 complete:['直接結案','不用送驗收。結案後會移到歷史，並記錄結案人與台北時間。','確認直接結案'],
 note:['新增備註','記下這次的處理進度或交接重點。','儲存備註'],
 appointment:['改約','只調整實際作業預約，不會改完成期限。','儲存改約'],
 supplement:['補充驗收資料','可以補充說明或附照片，不會改變工單狀態。','儲存驗收補充'],
 review:['送驗收','請說明已完成的內容。通過驗收後才結案。','確認送驗收'],
 return:['退回補件','請說明承辦人需要補上的內容。','確認退回'],
 block:['標記卡關','簡述目前卡在哪裡、需要誰協助。','確認卡關'],
 reschedule:['申請變更完成期限','原期限會保留，直到審核通過。','送出期限變更申請'],
 transfer:['改派承辦人','新承辦將重新接單；原工單、原歷程與預約都會保留。','確認改派'],
};
const detailColors=[['','無標記'],['blue','藍色'],['violet','紫色'],['amber','琥珀色'],['teal','青綠色']];
let transferOptions=[],detailOpener=null,archiveTicket=null,completionDraft=null,acceptNotice='',detailMutation=null,recoveryTicket=null;
const photoObjectUrls=new Set();
function clearDetailMedia(){for(const u of photoObjectUrls)URL.revokeObjectURL(u);photoObjectUrls.clear();}
async function fetchDetailMedia(el,path){
 if(el.dataset.loading||el.getAttribute('src'))return;
 const credential=flowToken;el.dataset.loading='1';
 try{
  const r=await fetch(flowUrl(teamTicketPath(path)),{headers:flowHeaders(),credentials:'omit',cache:'no-store'});
  if(!r.ok||!r.headers.get('content-type')?.startsWith('image/jpeg'))throw Error();
  const b=await r.blob();if(!el.isConnected||credential!==flowToken)return;
  const url=URL.createObjectURL(b);photoObjectUrls.add(url);el.src=url;
 }catch{if(el.isConnected)$('detailError').textContent='照片暫時無法載入，可關閉後再試。';}
 finally{delete el.dataset.loading;}
}
const completionControls='<section class="completion-media" aria-label="照片附件（選填）">'+
 '<div class="attachment-line"><details id="completionMenu" class="attachment-menu"><summary aria-label="新增照片附件">＋</summary>'+
 '<div class="attachment-options"><button type="button" class="secondary" data-evidence="camera">拍照</button>'+
 '<button type="button" class="secondary" data-evidence="gallery">從相簿選</button></div></details>'+
 '<p id="completionStatus" role="status">照片附件（選填）</p><button type="button" class="link" data-evidence="remove" id="completionRemove" hidden>移除照片</button></div>'+
 '<input id="completionCamera" type="file" class="sr-only" tabindex="-1" aria-label="開相機拍照" accept="image/*" capture="environment">'+
 '<input id="completionPhoto" type="file" class="sr-only" tabindex="-1" aria-label="從相簿選照片" accept="image/*">'+
 '<img id="completionPreview" alt="待送出的照片預覽" hidden></section>';
function hasDetailDraft(){return Boolean(checkpointsHasDraft()||$('progress')?.value.trim()||completionDraft?.photo||completionDraft?.pending);}
function drawCompletionPhoto(draft){
 const img=$('completionPreview'),remove=$('completionRemove'),submit=$('detailBody').querySelector('.ticket-submit-row [data-step="'+(editMode||confirming)+'"]');
 if(!img||!remove||!submit)return;
 img.hidden=remove.hidden=!draft.photo;
 if(draft.photo)img.src=draft.photo;else img.removeAttribute('src');
 submit.disabled=draft.pending||updating;
}
async function pickCompletionPhoto(file){
 const draft=completionDraft;if(!draft||!file||updating)return;
 const job=++draft.job;draft.pending=true;drawCompletionPhoto(draft);
 $('completionStatus').textContent='正在處理照片…';
 try{
  const photo=await jpegForUpload(file);if(draft!==completionDraft||job!==draft.job)return;
  draft.photo=photo;$('completionStatus').textContent='已附照片，可重拍、換照片或移除。';
 }catch{
  if(draft!==completionDraft||job!==draft.job)return;
  $('completionStatus').textContent=draft.photo?'新照片讀取失敗，已保留原照片。':'讀不到這張照片，可重拍或從相簿另選。';
 }finally{
  if(draft===completionDraft&&job===draft.job){draft.pending=false;drawCompletionPhoto(draft);}
 }
}
$('detailBody').addEventListener('change', e=>{
 if(['completionCamera','completionPhoto'].includes(e.target.id)) void pickCompletionPhoto(e.target.files[0]);
});
const detailsButton=(key,label)=>action(key,label,'ticket-inline');
const coreButton=(key,label,kind='main')=>action(key,label,'ticket-main-button '+kind);
const specialIcons={
 person:'<circle cx="9" cy="7" r="3"/><path d="M3 20v-2a5 5 0 0 1 5-5h3m5 1v6m-3-3h6"/>',
 palette:'<path d="M12 3a9 9 0 1 0 0 18h1a1.5 1.5 0 0 0 1-2.6 1.5 1.5 0 0 1 1-2.6h2a4 4 0 0 0 4-4C21 7 17 3 12 3Z"/><path d="M7 11h.01M10 7h.01M15 7h.01M18 11h.01"/>',
 tag:'<path d="M3 4h8l9 9-7 7-9-9V4Z"/><circle cx="8" cy="8" r="1"/>',
 bell:'<path d="M18 8a6 6 0 0 0-12 0v6l-2 3h16l-2-3V8Zm-8 12h4"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-9 3v5m-3-2.5h6"/>',
 flag:'<path d="M5 21V4m0 1c5-5 8 4 14 0v10c-6 4-9-5-14 0"/>',
 reply:'<path d="m9 6-5 5 5 5m-5-5h10a5 5 0 0 1 5 5v3"/>'
};
const specialRow=(key,label,description,icon,tone)=>{
 const descriptionId='special-'+key.replace(':','-');
 return '<button type="button" class="ticket-menu-item" aria-label="'+esc(label)+'" aria-describedby="'+descriptionId+'" data-step="'+key+'" data-tone="'+tone+'"><span class="ticket-menu-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+specialIcons[icon]+'</svg></span><span class="ticket-menu-text"><strong>'+esc(label)+'</strong><small id="'+descriptionId+'">'+esc(description)+'</small></span><span class="ticket-menu-arrow" aria-hidden="true">›</span></button>';
};
let detailReturnStep='';

const pendingLabel=t=>t.change?.type==='transfer'?'改派':t.change?.type==='appointment'?'改約':'期限變更';
const transferable=t=>['new','active','blocked'].includes(t.status)&&!t.change;
const currentTicket=()=>archiveTicket?.id===current?archiveTicket:tasks.find(t=>t.id===current);
function openTicket(id,archived=null){
 detailReturnStep='';
 if(!archived&&!tasks.some(t=>t.id===id))return;archiveTicket=archived;acceptNotice='';detailMutation=recoveryTicket=null;
 current=id;detailTrigger=id;detailOpener=document.activeElement;editMode=confirming='';transferOptions=[];
 detail();$('detail').showModal();
}
$('detail').addEventListener('close',()=>{
 clearDetailMedia();
 editMode=confirming='';transferOptions=[];archiveTicket=null;completionDraft=null;acceptNotice='';detailMutation=recoveryTicket=null;
 if(detailOpener?.isConnected)detailOpener.focus({preventScroll:true});
 else (Array.from($('list').children).find(b=>b.dataset.id===detailTrigger)||(!$('normalBoard').hidden?$('listTitle'):null))?.focus({preventScroll:true});
});
function detail(){
 clearDetailMedia();
 const t=currentTicket();if(!t)return;
 completionDraft=(editMode==='review'||editMode==='supplement'||editMode==='complete'||confirming==='close'&&user?.teamReview||editMode==='note'&&actingAsAssignee(t)&&['active','blocked'].includes(t.status))?{photo:'',pending:false,job:0}:null;
 $('taskTitle').textContent=t.title;
 $('detail').dataset.marker=detailColors.some(([key])=>key===t.marker)?t.marker:'';
 const src=t.schedule, due=deadline(t,day(),SGUT_CYCLE.time(new Date()));
 const live=t.status!=='done',staffUser=actingAsAssignee(t),admin=!staffUser&&['dispatch','lead'].includes(role),collab=!staffUser&&!admin&&isCollaborator(t),reviewer=!staffUser&&role==='reviewer',policy=t.reviewAccess,verify=policy?policy.close:admin||reviewer;
 const editable=live&&(staffUser||admin);
 const staffWorking=staffUser&&['active','blocked'].includes(t.status),supplement=staffWorking&&needsSupplement(t);
 const primary=[],choosing=!editMode&&!confirming;
 const canComplete=policy?.complete&&!t.change&&['active','blocked','review'].includes(t.status);
 let next='';
 if(editable){
  if(choosing){
   if(staffUser&&t.status==='new')next=coreButton('accept:next','接單並看下一件','key next-step');
   else if(verify&&!policy?.direct&&t.status==='review'&&!t.change)next=coreButton('confirm:close','驗收結案','key next-step');
   else if(supplement&&!policy?.direct&&t.change?.type!=='transfer')next=coreButton('mode:review','補件後送驗收','key next-step');
   else if(staffWorking||admin&&!t.change)next=coreButton('mode:note',staffWorking?'回報進度':'新增備註','key next-step');
  }
  if(next.includes('accept:next'))primary.push(coreButton('accept','只接這件'));
  if(!next.includes('mode:note'))primary.push(coreButton('mode:note',supplement?'回報進度':'備註'));
  primary.push(coreButton(t.change?'mode:pending':'mode:appointment','改約'));
  if(staffWorking&&!policy?.direct&&!next.includes('mode:review')){
   primary.push(t.change?.type==='transfer'?'<button type="button" class="ticket-main-button main" disabled aria-describedby="transferReviewHint">送驗收</button>':coreButton('mode:review','送驗收'));
  }
  if(verify&&!policy?.direct&&t.status==='review'&&!t.change&&!next.includes('confirm:close'))primary.push(coreButton('confirm:close','驗收結案'));
 
 }
 if(live&&collab)primary.push(coreButton('mode:note','協辦備註'));
 if(live&&verify&&!policy?.direct&&!admin&&t.status==='review'&&!t.change) {
  if(choosing)next=coreButton('confirm:close','協助驗收結案','key next-step');
  else primary.push(coreButton('confirm:close','協助驗收結案'));
 }
 if(canComplete){
  if(choosing&&(!staffWorking||t.status==='review'))next=coreButton('mode:complete','直接結案','key next-step');
  else primary.push(coreButton('mode:complete','直接結案'));
 }
 if(policy?.supplement&&!policy.direct&&t.status==='review')primary.push(coreButton('mode:supplement','補充驗收資料'));
 const special=[];
 if(editable&&transferable(t))special.push(specialRow('mode:transfer',staffUser?'申請改派':'改派承辦人',staffUser?'有人可以接手？先送主管確認。':'換一位主責，原本的進度會保留。','person','blue'));
 if(editable&&admin&&role==='dispatch')special.push(specialRow('mode:categorize','調整分類','讓這件工單出現在正確的分類。','tag','blue'));
 if(staffWorking&&!t.change)special.push(specialRow('mode:reschedule','申請延後或提前期限','改的是完成期限，不是預約時間。','calendar','blue'));
 if(staffUser&&t.appointment&&live)special.push(specialRow('special:reminder','設定提醒','選擇這張工單要提前多久提醒你。','bell','green'));
 if(role!=='manager'&&(!user?.teamReview||role!=='staff'||staffUser||collab))special.push(specialRow('mode:marker','加上顏色標記','只有你看得到，不會變更工單狀態。','palette','green'));
 if(staffWorking)special.push(specialRow('mode:block','標記卡關','讓主管知道你遇到什麼、需要誰協助。','flag','amber'));
 if((policy?policy.return:verify)&&t.status==='review')special.push(specialRow('mode:return','退回補件','說明要補什麼，工單會回到承辦人手上。','reply','amber'));
 const specialControl=special.length?'<details class="ticket-special"><summary><span class="special-dots" aria-hidden="true">···</span>特殊操作</summary><div class="ticket-menu">'+special.join('')+'</div></details>':'';
 const stateStrip=staffUser&&t.status==='new'?'<p class="ticket-next-hint">先接單，再回報進度或'+(policy?.direct?'直接結案':'送驗收')+'。</p>':'';
 const pending=t.change?'<div class="ticket-state"><div><strong>待確認：'+pendingLabel(t)+'</strong><p class="ticket-request-value">'+esc(t.change.label||t.change.appointment||t.change.due)+'</p><p class="ticket-request-note">'+esc(t.change.note)+'</p></div>'+
  (staffWorking&&t.change.type==='transfer'?'<p id="transferReviewHint">改派審核中，目前仍由你承辦，可繼續備註。審核完成後，由當時的承辦人送驗收。</p>':'')+
  (t.change&&(policy?.complete||verify)&&['active','blocked','review'].includes(t.status)?'<p>這項異動確認後，才可以結案。</p>':'')+
  (admin?'<div class="buttonrow">'+coreButton('confirm:approve','同意',editMode||confirming?'main':'key')+detailsButton('confirm:decline','退回')+'</div>':'')+'</div>':'';
 let editor='';
 if(editMode){
  let fields='',title='',hint='',submit='';
  if(editMode==='closure'||editMode==='pending'){
   const description=editMode==='pending'?'已有待審'+pendingLabel(t)+'，請等審核完成再改約。':t.status==='new'?'承辦人要先接單，再回報完工並送驗收。':t.status==='review'?'已送驗收，等待驗收確認。':'承辦人送驗收後，才可以驗收結案。';
   editor='<section class="ticket-editor" aria-label="流程說明" tabindex="-1"><p>'+esc(description)+'</p>'+detailsButton('cancel','知道了')+'</section>';
  }else if(editMode==='marker'){
   title='加上顏色標記';hint='用顏色方便自己找工單。只有你看得到，工單狀態不會改變。';submit='儲存顏色';
   fields='<div class="ticket-colors">'+detailColors.map(([key,label])=>'<label class="ticket-color-choice"><input type="radio" name="ticketColor" value="'+esc(key)+'"'+((t.marker||'')===key?' checked':'')+'><span class="swatch mark-'+key+'" aria-hidden="true"></span><span>'+esc(label)+'</span><span class="choice-check" aria-hidden="true">✓</span>'+'</label>').join('')+'</div>';
  }else if(editMode==='categorize'){
   title='調整分類';hint='改完可用新分類查找，原來的分類仍保留在歷程。';submit='儲存分類';
   fields='<label for="newCategory">新工作分類</label><select id="newCategory">'+categoryOptions(false,t.category)+'</select>';
  }else if(detailForms[editMode]){
   [title,hint,submit]=detailForms[editMode];
   if(editMode==='note'&&staffWorking){title='回報進度';hint='讓主管知道做到哪裡、接下來要做什麼。';submit='儲存回報';}
   if(editMode==='appointment'){
    if(staffUser){submit='送出改約申請';hint+='審核前維持原預約。';}
    fields='<label for="rebookAt">新的預約時間</label><input type="datetime-local" id="rebookAt" min="'+day()+'T'+SGUT_CYCLE.time(new Date())+'" max="'+esc(t.due)+'T'+esc(src?.dueTime||'23:59')+'" value="'+esc(t.appointment?.replace(' ','T')||'')+'">';
   }
   if(editMode==='transfer'){
    if(t.scoped&&staffUser){title='申請改派';submit='送出改派申請';hint='主管核准前仍由你承辦；核准後，再由新承辦人接單。';}
    fields='<label for="transferTo">新承辦人</label><select id="transferTo"><option value="">選擇承辦人</option>'+transferOptions.filter(s=>s.id!==t.ownerId).map(s=>'<option value="'+esc(s.id)+'">'+esc(s.label)+'</option>').join('')+'</select>';
   }
   if(editMode==='reschedule')fields='<label for="newDue">新完成期限</label><input type="date" id="newDue" min="'+day()+'">';
   const reason=['appointment','transfer','return','reschedule'].includes(editMode);
   const min=['note','appointment','transfer'].includes(editMode);
   const prompts={complete:'例如：更換完成，現場已確認。',supplement:'例如：已現場比對，補上完工照片。',note:'例如：已完成哪一步，接下來要做什麼？',appointment:'例如：需等廠商到場，改約下午。',transfer:'說明為什麼改派，以及要交接的事。',review:'寫下完成項目與驗收時要確認的地方。',return:'寫下缺少的資料或要重做的項目。',block:'寫下卡在哪裡、需要誰協助。',reschedule:'說明要改期限的原因。'};
   fields+='<label for="progress">'+(reason?'原因與說明':editMode==='review'?'完工說明':editMode==='supplement'?'驗收補充說明':editMode==='complete'?'結案說明（選填）':editMode==='block'?'卡關原因':'這次的進度')+'</label><textarea id="progress" rows="4" maxlength="240" placeholder="'+esc(prompts[editMode]||'')+'"'+(min?' aria-describedby="detailMin"':'')+'></textarea><div class="detail-input-guide"><span id="detailMin">'+(min?'至少 5 個字，不含空白':'')+'</span><span id="detailCount">0 / 240</span></div>';
   if(completionDraft)fields+=completionControls;
  }
  if(title)editor='<section class="ticket-editor" aria-label="'+esc(title)+'" tabindex="-1"><h3>'+esc(title)+'</h3><p class="muted">'+esc(hint)+'</p>'+fields+'<div class="ticket-submit-row">'+coreButton(editMode,submit,editMode==='return'?'caution':'key')+detailsButton('cancel','取消')+'</div></section>';
 }
 if(confirming){
  const m={
   close:['確認結案','結果會記為通過。驗收人與台北時間由系統自動記錄。'],
   approve:['確認同意'+pendingLabel(t),t.change?.type==='transfer'?'新承辦：'+t.change.label:'新時間：'+(t.change?.appointment||t.change?.due||'')],
   decline:['確認退回'+pendingLabel(t),'保留目前的承辦與時程。']
  }[confirming];
  if(m)editor='<section class="ticket-editor" aria-label="'+m[0]+'"><h3>'+m[0]+'</h3><p>'+esc(m[1])+'</p>'+(confirming==='close'&&user?.teamReview?'<label for="progress">驗收說明（選填）</label><textarea id="progress" rows="3" maxlength="240" placeholder="例如：現場確認設備運作正常"></textarea><div class="detail-input-guide"><span></span><span id="detailCount">0 / 240</span></div>'+completionControls:'')+'<div class="ticket-submit-row">'+coreButton(confirming,m[0],confirming==='decline'?'caution':'key')+detailsButton('cancel','返回')+'</div></section>';
 }
 const original=t.hasPhoto?'<details class="detail-fold"><summary>派單照片</summary><img class="detailpic" alt="派單照片" data-media="'+esc(photoUrl(t))+'"></details>':'';
 const source=src?'<details class="detail-fold"><summary>排程來源</summary><div class="detail-fold-body"><p>定期開單：'+esc(src.openAt)+'</p>'+(src.checklist?'<p class="schedule-note">'+esc(src.checklist)+'</p>':'')+(src.checkId?'<p>原檢查表：'+esc(src.checkId)+'</p>':'')+(src.checkUrl?.startsWith('https://')?'<a href="'+esc(src.checkUrl)+'" target="_blank" rel="noopener noreferrer">開啟原檢查表</a>':'')+'</div></details>':'';
 const mediaLabel=x=>x.kind==='supplement'?'驗收補充照片':x.kind==='close'?'驗收照片':x.kind==='complete'?'結案照片':x.kind==='review'?'送驗收照片':'回報照片';
 const logs=[...(t.log||[])].reverse(), fmt=x=>'<li><p>'+esc(x.note)+'</p><time>'+esc(x.time)+(x.actorLabel?' · '+esc(x.actorLabel):'')+(!x.actor&&x.kind!=='system'?' · 作者未確認':'')+'</time>'+(x.evidence?'<details class="detail-evidence"><summary>'+ (mediaLabel(x)==='回報照片'?'查看這次回報的照片':'查看'+mediaLabel(x))+'</summary><img loading="lazy" class="detailpic" alt="'+mediaLabel(x)+'" data-media="'+esc(photoUrl(t).replace(/photo$/,'evidence/'+Number(x.evidence)))+'"></details>':'')+'</li>';
 const latest=logs.find(x=>x.kind!=='checkpoint-config'),older=logs.filter(x=>x!==latest);
 $('detail').classList.toggle('editing-ticket',Boolean(editor));
 $('taskRef').innerHTML=badge(t.status)+(due?' '+badge(due,due==='late'?'逾期':'今日到期'):'');
 const fact=(label,value)=>'<div><dt>'+label+'</dt><dd>'+esc(value)+'</dd></div>';
 const dueText=t.due?t.due+(src?.dueTime?' '+src.dueTime:''):'未設定';
 const facts='<dl class="detail-key-facts">'+fact('主責人',t.owner||'未指定')+fact('完成期限',dueText)+'</dl>';
 const job=(t.instruction||t.location||t.appointment)?'<section class="detail-job" aria-label="交辦內容"><h3>交辦內容</h3><dl class="detail-label-rows">'+(t.location?fact('作業地點',t.location):'')+(t.appointment?fact('預約時間',t.appointment):'')+'</dl>'+(t.instruction?'<p class="ticket-instruction">'+esc(t.instruction)+'</p>':'')+'</section>':'';
 const extra='<details class="detail-fold"><summary>案件資訊</summary><dl class="detail-label-rows detail-fold-body">'+fact('分類',SGUT_CATEGORIES.label(t.category))+(policy?fact('結案方式',policy.requiresReview?'需回報驗收':'直接結案'):'')+(t.collaborators?.length?fact('協辦人',t.collaborators.map(p=>p.label).join('、')):'')+(!t.appointment?fact('預約時間','未設定'):'')+fact('工單號',t.id)+'</dl></details>';
 const prior=older.length?'<details class="detail-fold"><summary>較早的歷程 <span>'+older.length+' 筆</span></summary><ol class="timeline">'+older.map(fmt).join('')+'</ol></details>':'';
 const controls=(primary.length||specialControl)?'<div class="ticket-control">'+(primary.length?'<div class="ticket-primary" role="group" aria-label="常用操作">'+primary.join('')+'</div>':'')+specialControl+'</div>':'';
 const overview=(acceptNotice?'<p class="accept-receipt" role="status">'+esc(acceptNotice)+'</p>':'')+
  '<section class="detail-latest" aria-labelledby="ticketHistoryTitle"><h3 id="ticketHistoryTitle">最新進度</h3>'+
  (latest?'<ol class="timeline">'+fmt(latest)+'</ol>':'<p class="muted">尚無進度紀錄</p>')+'</section>'+facts+
  (role==='manager'?'<p class="ticket-view-only">主管唯讀</p>':user?.teamReview&&live&&role==='staff'&&!staffUser&&!collab&&!next&&!primary.length&&t.status!=='review'?'<p class="ticket-view-only">這張工單未指派給你，可查看目前進度。'+(!policy?.direct?'送驗收後可補充資料。':'')+'</p>':'')+(policy&&!policy.direct&&t.status==='review'&&!verify?'<p class="ticket-view-only">'+(staffUser?'已送驗收，不能自行結案。':t.reviewAccess.direct?'此視角無驗收權。':'這張工單需由主管或指定驗收人確認。')+'</p>':'')+
  (supplement?'<p class="ticket-supplement-reason"><strong>待補件</strong><br>'+esc(latestReturn(t)?.note||'這張工單待補件。')+'</p>':'')+
  job+original+pending+(next?'<div class="ticket-next" aria-label="建議的下一步">'+next+stateStrip+'</div>':'')+
  controls+checkpointSection(t);
 const editorSummary='<div class="ticket-context"><span><b>主責</b> '+esc(t.owner||'未指定')+'</span><span><b>期限</b> '+esc(dueText)+'</span></div>';
 $('detailBody').innerHTML=(editor?editorSummary+editor:overview)+
  '<p class="error ticket-error" id="detailError" role="alert"></p>'+
  '<section id="detailRecovery" class="detail-recovery" aria-label="核對工單最新版" hidden><p id="detailRecoveryText" role="status"></p>'+
  '<div class="buttonrow"><button type="button" class="secondary" data-recover="check">核對最新狀態</button>'+
  '<button type="button" class="outline" id="rebaseTicket" data-recover="apply" hidden>保留內容，改用最新版本</button></div></section>'+
  (editor?'':'<div class="detail-folds">'+extra+prior+source+'</div>');
 queueMicrotask(checkCheckpointClock);
 const specialMenu=$('detailBody').querySelector('.ticket-special');
 specialMenu?.addEventListener('toggle',()=>{
  if(!specialMenu.open||!specialMenu.isConnected)return;
  const pane=$('detailBody'), edges=pane.getBoundingClientRect();
  const below=specialMenu.getBoundingClientRect().bottom-edges.bottom+12;
  const room=specialMenu.querySelector('summary').getBoundingClientRect().top-edges.top-8;
  if(below>0&&room>0)pane.scrollTop+=Math.min(below,room);
 });
 $('progress')?.addEventListener('input',e=>{$('detailCount').textContent=e.target.value.length+' / 240';});
 for(const image of $('detailBody').querySelectorAll('img[data-media]')){
  const holder=image.closest('details');
  holder.addEventListener('toggle',()=>{if(holder.open)void fetchDetailMedia(image,image.dataset.media);});
 }

}
function guardDraft(){
 return !hasDetailDraft()||confirm('這次輸入還沒儲存，要放棄嗎？');
}
$('detailBody').onclick=async e=>{
 const recover=e.target.closest('[data-recover]');
 if(recover){
  const original=currentTicket(),identity=user;if(!original||updating)return;
  const box=$('detailRecoveryText'),apply=$('rebaseTicket');
  if(recover.dataset.recover==='apply'){
   if(!recoveryTicket||recoveryTicket.id!==current)return;
   archiveTicket=recoveryTicket;recoveryTicket=null;apply.hidden=true;
   box.textContent='已核對最新版，你剛才輸入的文字與照片都保留。確認後再送出。';
   $('detailError').textContent='';$('progress')?.focus({preventScroll:true});return;
  }
  recover.disabled=true;recoveryTicket=null;apply.hidden=true;box.textContent='正在核對工單…';
  try{
   const {ticket}=await api(teamTicketPath('tickets/'+encodeURIComponent(original.id)));
   if(!recover.isConnected||user!==identity||current!==original.id)return;
   if(!ticket){box.textContent='看不到這張工單。請先保留這次填寫的內容。';return;}
   const same=Number.isInteger(ticket.revision)&&ticket.ownerId===original.ownerId&&ticket.status===original.status&&JSON.stringify(ticket.change)===JSON.stringify(original.change);
   const draftMode=same&&(['note','review'].includes(editMode)&&actingAsAssignee(ticket)&&['active','blocked'].includes(ticket.status)||editMode==='complete'&&ticket.reviewAccess?.complete&&['active','blocked','review'].includes(ticket.status)||ticket.status==='review'&&(editMode==='supplement'&&ticket.reviewAccess?.supplement||confirming==='close'&&ticket.reviewAccess?.close));
   if(draftMode){recoveryTicket=ticket;apply.hidden=false;}
   box.textContent='最新狀態：'+(labels[ticket.status]||ticket.status)+'，主責 '+ticket.owner+'。'+(draftMode?'可用最新版本繼續，草稿不會丟失。':'不會自動改派或送出；請先保留草稿，再依最新狀態處理。');
  }catch(err){
   if(recover.isConnected&&user===identity)box.textContent=err.status===404?'你目前已無法開啟這張工單，已保留輸入內容。':'暫時讀不到工單，文字與照片仍在，可再試一次。';
  }finally{recover.disabled=false;}
  return;
 }
 const evidence=e.target.closest('[data-evidence]');
 if(evidence){
  const draft=completionDraft;if(!draft||updating)return;
  if(evidence.dataset.evidence==='remove'){
   draft.job++;draft.pending=false;draft.photo='';drawCompletionPhoto(draft);
   $('completionStatus').textContent='已移除照片。';$('detailBody').querySelector('#completionMenu summary').focus();
  }else{
   const input=$(evidence.dataset.evidence==='camera'?'completionCamera':'completionPhoto');
   input.value='';$('completionMenu').open=false;$('completionMenu').querySelector('summary').focus();input.click();
  }
  return;
 }
 const b=e.target.closest('[data-step]');if(!b||updating)return;const continueAccept=b.dataset.step==='accept:next',step=continueAccept?'accept':b.dataset.step,t=currentTicket();if(!t)return;
 if(continueAccept&&(!actingAsAssignee(t)||t.status!=='new'))return;
 const mention=message=>{$('detailError').textContent=message;};
 if(step==='special:reminder'){
  if(!guardDraft())return;
  if(editMode||confirming){editMode=confirming='';detail();}
  const menu=$('detailBody').querySelector('.ticket-special');menu.querySelector('summary').focus();menu.open=false;await openPersonalReminder(t);return;
 }
 if(step.startsWith('mode:')){
  const mode=step.slice(5);if(mode===editMode){if(mode==='review'){$('detailBody').querySelector('.ticket-editor')?.focus();return;}($('progress')||$('newCategory')||$('detailBody').querySelector('[name=ticketColor],.ticket-editor[tabindex]'))?.focus();return;}
  if(!guardDraft())return;
  const id=t.id;
  if(mode==='transfer'){
   b.disabled=true;
   try{transferOptions=(await api('tickets/'+id+'/assignees')).staff;}
   catch(e){mention(e.message);return;}finally{b.disabled=false;}
   if(! $('detail').open||current!==id)return;
  }
  detailReturnStep=step;editMode=mode;confirming='';acceptNotice='';detail();$('detail').scrollTop=0;$('detailBody').scrollTop=0;
  ($('rebookAt')||$('transferTo')||$('progress')||$('newCategory')||$('detailBody').querySelector('[name=ticketColor],.ticket-editor[tabindex]'))?.focus();return;
 }
 if(step.startsWith('confirm:')){
  if(!guardDraft())return;detailReturnStep=step;confirming=step.slice(8);editMode='';detail();$('detail').scrollTop=0;$('detailBody').scrollTop=0;$('detailBody').querySelector('[data-step="cancel"]')?.focus();return;
 }
 if(step==='cancel'){
  if(!guardDraft())return;editMode=confirming='';detail();const back=[...$('detailBody').querySelectorAll('[data-step]')].find(el=>el.dataset.step===detailReturnStep);(back?.closest('.ticket-special')?.querySelector('summary')||back||$('detailBody').querySelector('.next-step, summary'))?.focus();detailReturnStep='';return;
 }
 const note=$('progress')?.value.trim()||'',due=$('newDue')?.value||'',category=$('newCategory')?.value,appointment=$('rebookAt')?.value,owner=$('transferTo')?.value,color=$('detailBody').querySelector('[name=ticketColor]:checked')?.value;
 if(completionDraft?.pending)return;
 if(step==='supplement'&&!completionDraft?.photo&&Array.from(note.replace(/\s/g,'')).length<5){mention('請輸入至少五個字的說明，或附上照片。');$('progress')?.focus();return;}
 if(detailForms[step]&&!['supplement','complete'].includes(step)&&!note){mention('請填寫說明。');$('progress')?.focus();return;}
 if(['note','appointment','transfer'].includes(step)&&Array.from(note.replace(/\s/g,'')).length<5){mention('請輸入至少五個字。');$('progress')?.focus();return;}
 if(step==='appointment'&&(!appointment||!$('rebookAt').checkValidity())){mention('請填寫有效的預約日期與時間。');$('rebookAt').focus();return;}
 if(step==='transfer'&&!owner){mention('請選擇新承辦人。');$('transferTo').focus();return;}
 if(step==='reschedule'&&(!due||due<day()||due===t.due)){mention('新期限不可早於今天，也不可與原期限相同。');$('newDue').focus();return;}
 if(step==='categorize'&&(!SGUT_CATEGORIES.isValid(category)||category===t.category)){mention('請選擇不同的分類。');$('newCategory').focus();return;}
 updating=true;
 const buttons=Array.from($('detailBody').querySelectorAll('[data-step],[data-evidence]'));buttons.forEach(x=>x.disabled=true);
 const label=b.textContent;b.textContent='處理中…';mention('');
 $('detailRecovery').hidden=true;recoveryTicket=null;
 try{
  const completionPhoto=['review','note','supplement','close','complete'].includes(step)?completionDraft?.photo||undefined:undefined;
  const payload={step,note,due,category,appointment,owner,completionPhoto};
  const signature=JSON.stringify([t.id,payload]);
  if(step!=='marker'&&detailMutation?.signature!==signature)detailMutation={signature,key:crypto.randomUUID()};
  const r=step==='marker'?await api('tickets/'+t.id+'/marker',{color}):await api(teamTicketPath('tickets/'+t.id),{...payload,writeKey:detailMutation.key,expectedRevision:t.revision});
  detailMutation=null;setBoardData(r);editMode=confirming='';render();
  if(archiveTicket){archiveTicket=r.selected?{...r.selected,closedAt:r.selected.closedAt||archiveTicket.closedAt}:null;if(archiveTicket?.status==='done')updateHistoryEntry(archiveTicket);}
  if(['close','complete'].includes(step))invalidateHistory();
  if(continueAccept&&$('detail').open&&current===t.id){
   const identity=user;
   try{
    const {tickets:pending}=await api('tickets/find?state=new&mine=1');
    if(user!==identity||!$('detail').open||current!==t.id)return;
    const next=pending.find(x=>x.id!==t.id&&x.status==='new'&&actingAsAssignee(x));
    if(next){
     current=next.id;archiveTicket=next;detailTrigger=next.id;acceptNotice='已接單 '+t.id+'，現在是下一件。';
     detail();$('detailBody').scrollTop=0;$('detailBody').querySelector('.next-step')?.focus({preventScroll:true});
     return;
    }
    acceptNotice='已接單 '+t.id+'，目前沒有其他待接單。';
   }catch{acceptNotice='已接單 '+t.id+'，暫時讀不到下一件，可回清單重試。';}
   if(user!==identity||!$('detail').open||current!==t.id)return;
   detail();$('detailBody').scrollTop=0;$('detailBody').querySelector('.next-step')?.focus({preventScroll:true});return;
  }
  if($('detail').open&&current===t.id){if(!currentTicket()){$('detail').close();$('search').focus();}else{
   detail();$('detailBody').scrollTop=0;($('detailBody').querySelector('.ticket-main-button')||$('detailBody').querySelector('summary'))?.focus({preventScroll:true});
  }}
  if(typeof refreshFlowPush==='function')void refreshFlowPush();
  if(['staff','dispatch','reviewer'].includes(role))loadPersonalReminders(true);
  toast(r.entry);
 }catch(e){
  if(e.status===409||e.status===404){
   mention(e.message+' 未清除輸入的文字或照片。');
   $('detailRecoveryText').textContent='可先核對最新狀態，不必關掉這個畫面。';
   $('rebaseTicket').hidden=true;$('detailRecovery').hidden=false;
  }else if(!e.status||e.status>=500){
   mention('尚未確認送出結果，文字與照片仍在。網路恢復後可用原內容再試一次。');
  }else mention(e.message);
 }
 finally{b.textContent=label;buttons.forEach(x=>x.disabled=false);updating=false;}
};
