'use strict';
const detailForms={
 note:['新增備註','記下這次的處理進度或交接重點。','儲存備註'],
 appointment:['改約','只調整實際作業預約，不會改完成期限。','儲存改約'],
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
  const r=await fetch(flowUrl(path),{headers:flowHeaders(),credentials:'omit',cache:'no-store'});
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
function hasDetailDraft(){return Boolean($('progress')?.value.trim()||completionDraft?.photo||completionDraft?.pending);}
function drawCompletionPhoto(draft){
 const img=$('completionPreview'),remove=$('completionRemove'),submit=$('detailBody').querySelector('.ticket-submit-row [data-step="'+editMode+'"]');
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
const pendingLabel=t=>t.change?.type==='transfer'?'改派':t.change?.type==='appointment'?'改約':'期限變更';
const transferable=t=>['new','active','blocked'].includes(t.status)&&!t.change;
const currentTicket=()=>archiveTicket?.id===current?archiveTicket:tasks.find(t=>t.id===current);
function openTicket(id,archived=null){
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
 completionDraft=(editMode==='review'||editMode==='note'&&actingAsAssignee(t)&&['active','blocked'].includes(t.status))?{photo:'',pending:false,job:0}:null;
 $('taskTitle').textContent=t.title;$('taskRef').textContent=t.id+' · 工單';
 $('detail').dataset.marker=detailColors.some(([key])=>key===t.marker)?t.marker:'';
 const src=t.schedule, due=deadline(t,day(),SGUT_CYCLE.time(new Date()));
 const live=t.status!=='done',staffUser=actingAsAssignee(t),admin=!staffUser&&['dispatch','lead'].includes(role),collab=!staffUser&&!admin&&isCollaborator(t),reviewer=!staffUser&&role==='reviewer',verify=admin||reviewer;
 const editable=live&&(staffUser||admin);
 const staffWorking=staffUser&&['active','blocked'].includes(t.status),supplement=staffWorking&&needsSupplement(t);
 const primary=[],choosing=!editMode&&!confirming;
 let next='';
 if(editable){
  if(choosing){
   if(staffUser&&t.status==='new')next=coreButton('accept:next','接單並看下一件','key next-step');
   else if(verify&&t.status==='review'&&!t.change)next=coreButton('confirm:close','驗收結案','key next-step');
   else if(supplement&&t.change?.type!=='transfer')next=coreButton('mode:review','補件後送驗收','key next-step');
   else if(staffWorking||admin&&!t.change)next=coreButton('mode:note',staffWorking?'回報進度':'新增備註','key next-step');
  }
  if(next.includes('accept:next'))primary.push(coreButton('accept','只接這件'));
  if(!next.includes('mode:note'))primary.push(coreButton('mode:note',supplement?'回報進度':'備註'));
  primary.push(coreButton(t.change?'mode:pending':'mode:appointment','改約'));
  if(staffWorking&&!next.includes('mode:review')){
   primary.push(t.change?.type==='transfer'?'<button type="button" class="ticket-main-button main" disabled aria-describedby="transferReviewHint">送驗收</button>':coreButton('mode:review','送驗收'));
  }
  if(verify&&t.status==='review'&&!next.includes('confirm:close'))primary.push(coreButton('confirm:close','驗收結案'));
  if(!staffWorking&&!(admin&&t.status==='review'))primary.push(coreButton('mode:closure','結案'));
 }
 if(live&&collab)primary.push(coreButton('mode:note','協辦備註'));
 if(live&&reviewer&&t.status==='review') {
  if(choosing)next=coreButton('confirm:close','協助驗收結案','key next-step');
  else primary.push(coreButton('confirm:close','協助驗收結案'));
 }
 const special=[];
 if(staffUser&&t.appointment&&live)special.push(detailsButton('special:reminder','提醒設定'));
 if(editable&&transferable(t))special.push(detailsButton('mode:transfer','修改處理人'));
 if(role!=='manager')special.push(detailsButton('mode:marker','案件顏色'));
 if(editable&&admin&&role==='dispatch')special.push(detailsButton('mode:categorize','調整分類'));
 if(staffWorking){special.push(detailsButton('mode:block','標記卡關'));if(!t.change)special.push(detailsButton('mode:reschedule','變更完成期限'));}
 if(verify&&t.status==='review')special.push(detailsButton('mode:return','退回補件'));
 const specialControl=special.length?'<details class="ticket-special"><summary>特殊操作</summary><div class="ticket-menu">'+special.join('')+'</div></details>':'';
 const stateStrip=staffUser&&t.status==='new'?'<p class="ticket-next-hint">先接單，再回報進度或送驗收。</p>':'';
 const pending=t.change?'<div class="ticket-state"><div><strong>待審'+pendingLabel(t)+'</strong><div>'+esc(t.change.label||t.change.appointment||t.change.due)+'｜'+esc(t.change.note)+'</div></div>'+
  (staffWorking&&t.change.type==='transfer'?'<p id="transferReviewHint">改派審核中，目前仍由你承辦，可繼續備註。審核完成後，由當時的承辦人送驗收。</p>':'')+
  (admin?'<div class="buttonrow">'+coreButton('confirm:approve','同意',editMode||confirming?'main':'key')+detailsButton('confirm:decline','退回')+'</div>':'')+'</div>':'';
 let editor='';
 if(editMode){
  let fields='',title='',hint='',submit='';
  if(editMode==='closure'||editMode==='pending'){
   const description=editMode==='pending'?'已有待審'+pendingLabel(t)+'，請等審核完成再改約。':t.status==='new'?'承辦人要先接單，再回報完工並送驗收。':t.status==='review'?'已送驗收，等待驗收確認。':'承辦人送驗收後，才可以驗收結案。';
   editor='<section class="ticket-editor" aria-label="流程說明" tabindex="-1"><p>'+esc(description)+'</p>'+detailsButton('cancel','知道了')+'</section>';
  }else if(editMode==='marker'){
   title='案件顏色';hint='只改你看到的顏色，不改工單狀態，也不影響同事。';submit='儲存顏色';
   fields='<div class="ticket-colors">'+detailColors.map(([key,label])=>'<label class="ticket-color-choice"><input type="radio" name="ticketColor" value="'+esc(key)+'"'+((t.marker||'')===key?' checked':'')+'><span class="swatch mark-'+key+'" aria-hidden="true"></span>'+esc(label)+'</label>').join('')+'</div>';
  }else if(editMode==='categorize'){
   title='調整分類';hint='修改後會保留異動紀錄。';submit='儲存分類';
   fields='<label for="newCategory">新工作分類</label><select id="newCategory">'+categoryOptions(false,t.category)+'</select>';
  }else if(detailForms[editMode]){
   [title,hint,submit]=detailForms[editMode];
   if(editMode==='appointment'){
    if(staffUser){submit='送出改約申請';hint+='審核前維持原預約。';}
    fields='<label for="rebookAt">新的預約時間</label><input type="datetime-local" id="rebookAt" min="'+day()+'T'+SGUT_CYCLE.time(new Date())+'" max="'+esc(t.due)+'T'+esc(src?.dueTime||'23:59')+'" value="'+esc(t.appointment?.replace(' ','T')||'')+'">';
   }
   if(editMode==='transfer'){
    if(t.scoped&&staffUser){submit='申請改派';hint='核准前仍由你承辦，核准後由新承辦接單。';}
    fields='<label for="transferTo">新承辦人</label><select id="transferTo"><option value="">選擇承辦人</option>'+transferOptions.filter(s=>s.id!==t.ownerId).map(s=>'<option value="'+esc(s.id)+'">'+esc(s.label)+'</option>').join('')+'</select>';
   }
   if(editMode==='reschedule')fields='<label for="newDue">新完成期限</label><input type="date" id="newDue" min="'+day()+'">';
   const reason=['appointment','transfer','return','reschedule'].includes(editMode);
   const min=['note','appointment','transfer'].includes(editMode);
   fields+='<label for="progress">'+(reason?'原因／說明':'備註內容')+'</label><textarea id="progress" rows="3" maxlength="240"'+(min?' aria-describedby="detailMin"':'')+'></textarea>'+(min?'<p class="muted detail-min" id="detailMin">至少五個字。</p>':'');
   if(completionDraft)fields+=completionControls;
  }
  if(title)editor='<section class="ticket-editor" aria-label="'+esc(title)+'" tabindex="-1"><h3>'+esc(title)+'</h3><p class="muted">'+esc(hint)+'</p>'+fields+'<div class="ticket-submit-row">'+coreButton(editMode,submit,editMode==='return'?'caution':'key')+detailsButton('cancel','取消')+'</div></section>';
 }
 if(confirming){
  const m={
   close:['確認結案','這張工單會完成驗收，後續只保留歷程。'],
   approve:['確認同意'+pendingLabel(t),t.change?.type==='transfer'?'新承辦：'+t.change.label:'新時間：'+(t.change?.appointment||t.change?.due||'')],
   decline:['確認退回'+pendingLabel(t),'保留目前的承辦與時程。']
  }[confirming];
  if(m)editor='<section class="ticket-editor" aria-label="'+m[0]+'"><h3>'+m[0]+'</h3><p>'+esc(m[1])+'</p><div class="ticket-submit-row">'+coreButton(confirming,m[0],confirming==='decline'?'caution':'key')+detailsButton('cancel','返回')+'</div></section>';
 }
 const original=t.hasPhoto?'<div><button id="togglePhoto" class="ticket-inline" type="button" aria-expanded="false">查看派單照片</button><img id="detailPhoto" class="detailpic" hidden alt="派單照片"></div>':'';
 const media=src?'<details class="ticket-attachments"><summary>排程來源</summary><div><p>定期開單：'+esc(src.openAt)+'</p>'+(src.checklist?'<p class="schedule-note">'+esc(src.checklist)+'</p>':'')+(src.checkId?'<p>原檢查表：'+esc(src.checkId)+'</p>':'')+(src.checkUrl?.startsWith('https://')?'<a href="'+esc(src.checkUrl)+'" target="_blank" rel="noopener noreferrer">開啟原檢查表</a>':'')+'</div></details>':'';
 const logs=[...(t.log||[])].reverse(), fmt=x=>'<li><p>'+esc(x.note)+'</p>'+(x.evidence?'<details><summary>查看這次回報的照片</summary><img loading="lazy" class="detailpic" alt="回報照片" data-media="'+photoUrl(t).replace(/photo$/,'evidence/'+Number(x.evidence))+'"></details>':'')+'<time>'+esc(x.time)+(!x.actor&&x.kind!=='system'?' · 作者未確認':'')+'</time></li>';
 const recent=logs.slice(0,3).map(fmt).join(''), older=logs.slice(3).map(fmt).join('');
 $('detailBody').innerHTML=(acceptNotice?'<p class="accept-receipt" role="status">'+esc(acceptNotice)+'</p>':'')+'<div class="ticket-facts"><div class="ticket-status">'+badge(t.status)+(due?' '+badge(due,due==='late'?'逾期':'今日到期'):'')+
  '<span class="ticket-fact-label">'+esc(SGUT_CATEGORIES.label(t.category))+' · '+esc(t.owner)+'</span></div>'+(t.collaborators?.length?'<p><strong>協辦</strong> '+esc(t.collaborators.map(p=>p.label).join('、'))+'</p>':'')+
  '<div class="ticket-dates"><span><strong>預約</strong> '+esc(t.appointment||'未設定')+'</span><span><strong>期限</strong> '+esc(t.due)+(src?.dueTime?' '+esc(src.dueTime):'')+'</span></div></div>'+
  (t.location?'<p><strong>地點</strong> '+esc(t.location)+'</p>':'')+(t.instruction?'<details><summary>詳細說明</summary><p class="ticket-instruction">'+esc(t.instruction)+'</p></details>':'')+original+
  (role==='manager'?'<p class="ticket-view-only">主管唯讀</p>':'')+
  (supplement?'<p class="ticket-supplement-reason">'+esc(latestReturn(t)?.note||'這張工單待補件。')+'</p>':'')+
  (next?'<div class="ticket-next" aria-label="建議的下一步">'+next+'</div>':'')+
  '<div class="ticket-control"><div class="ticket-primary" role="group" aria-label="常用操作">'+primary.join('')+'</div>'+specialControl+'</div>'+editor+stateStrip+pending+
  '<p class="error" id="detailError" role="alert"></p>'+
  '<section id="detailRecovery" class="detail-recovery" aria-label="核對工單最新版" hidden><p id="detailRecoveryText" role="status"></p>'+
  '<div class="buttonrow"><button type="button" class="secondary" data-recover="check">核對最新狀態</button>'+
  '<button type="button" class="outline" id="rebaseTicket" data-recover="apply" hidden>保留內容，改用最新版本</button></div></section>'+
  '<section class="ticket-history" aria-labelledby="ticketHistoryTitle"><h3 id="ticketHistoryTitle">進度歷程 <span>'+logs.length+'</span></h3>'+
  (recent?'<ol class="timeline">'+recent+'</ol>':'<p class="muted">尚無進度。</p>')+
  (older?'<details class="ticket-older"><summary>更早的 '+(logs.length-3)+' 筆</summary><ol class="timeline">'+older+'</ol></details>':'')+'</section>'+media;
 for(const image of $('detailBody').querySelectorAll('img[data-media]')){
  const holder=image.closest('details');
  holder.addEventListener('toggle',()=>{if(holder.open)void fetchDetailMedia(image,image.dataset.media);});
 }
 $('togglePhoto')?.addEventListener('click',()=>{
  const b=$('togglePhoto'),pic=$('detailPhoto'),shown=pic.hidden;pic.hidden=!shown;
  b.setAttribute('aria-expanded',String(shown));b.textContent=shown?'收起派單照片':'查看派單照片';
  if(shown&&!pic.getAttribute('src')){
   pic.onerror=()=>{pic.removeAttribute('src');pic.hidden=true;b.textContent='重新載入照片';b.setAttribute('aria-expanded','false');$('detailError').textContent='照片暫時無法載入。可稍後再試。';};
   void fetchDetailMedia(pic,photoUrl(t));
  }
 });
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
   const {ticket}=await api('tickets/'+encodeURIComponent(original.id));
   if(!recover.isConnected||user!==identity||current!==original.id)return;
   if(!ticket){box.textContent='看不到這張工單。請先保留這次填寫的內容。';return;}
   const same=Number.isInteger(ticket.revision)&&ticket.ownerId===original.ownerId&&ticket.status===original.status&&JSON.stringify(ticket.change)===JSON.stringify(original.change);
   const draftMode=['note','review'].includes(editMode)&&same&&actingAsAssignee(ticket)&&['active','blocked'].includes(ticket.status);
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
  editMode=mode;confirming='';acceptNotice='';detail();
  ($('rebookAt')||$('transferTo')||$('progress')||$('newCategory')||$('detailBody').querySelector('[name=ticketColor],.ticket-editor[tabindex]'))?.focus();return;
 }
 if(step.startsWith('confirm:')){
  if(!guardDraft())return;confirming=step.slice(8);editMode='';detail();$('detailBody').querySelector('[data-step="cancel"]')?.focus();return;
 }
 if(step==='cancel'){
  if(!guardDraft())return;editMode=confirming='';detail();($('detailBody').querySelector('.ticket-main-button')||$('detailBody').querySelector('summary'))?.focus();return;
 }
 const note=$('progress')?.value.trim()||'',due=$('newDue')?.value||'',category=$('newCategory')?.value,appointment=$('rebookAt')?.value,owner=$('transferTo')?.value,color=$('detailBody').querySelector('[name=ticketColor]:checked')?.value;
 if(completionDraft?.pending)return;
 if(detailForms[step]&&!note){mention('請填寫說明。');$('progress')?.focus();return;}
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
  const completionPhoto=['review','note'].includes(step)?completionDraft?.photo||undefined:undefined;
  const payload={step,note,due,category,appointment,owner,completionPhoto};
  const signature=JSON.stringify([t.id,payload]);
  if(step!=='marker'&&detailMutation?.signature!==signature)detailMutation={signature,key:crypto.randomUUID()};
  const r=step==='marker'?await api('tickets/'+t.id+'/marker',{color}):await api('tickets/'+t.id,{...payload,writeKey:detailMutation.key,expectedRevision:t.revision});
  detailMutation=null;setBoardData(r);editMode=confirming='';render();
  if(archiveTicket){archiveTicket=r.selected?{...r.selected,closedAt:r.selected.closedAt||archiveTicket.closedAt}:null;if(archiveTicket?.status==='done')updateHistoryEntry(archiveTicket);}
  if(step==='close')invalidateHistory();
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
