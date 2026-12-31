const $=id=>document.getElementById(id);
let offset=0,total=0,decisions=[],feedbackToken="",savingFeedback=false;
const feedbackDrafts=new Map();
let decisionOffset=0,decisionTotal=0;
const decisionPageSize=6;
const text=(tag,value,cls)=>{const e=document.createElement(tag);e.textContent=value;if(cls)e.className=cls;return e;};
async function get(url){const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error('Request failed');return r.json();}
const imageViewer = $('imageViewer');
function imageLink(url, label) {
  const link = document.createElement('a');
  link.href = url;
  link.textContent = label;
  link.onclick = event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    $('viewerPhoto').src = link.href;
    imageViewer.showModal();
  };
  return link;
}
function photo(url){const img=document.createElement('img');img.src=url;img.loading='lazy';img.alt='Garden evidence frame';return img;}
function captureTime(name){const m=name.match(/motion_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/);return m?`${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}:${m[6]}`:name;}
async function loadCaptures(){const d=await get(`/api/captures?kind=${$('kind').value}&offset=${offset}`);total=d.total;$('gallery').replaceChildren();for(const item of d.items){const card=text('article','','card');const a=imageLink(item.url,'');a.append(photo(item.url));card.append(a,text('p',captureTime(item.name)),text('p',item.folder+' / '+item.name));$('gallery').append(card);}if(!d.items.length)$('gallery').append(text('p','No captures in this view.'));$('captureCount').textContent=`${total} images in this view`;$('page').textContent=`Page ${Math.floor(offset/24)+1}`;$('previous').disabled=offset===0;$('next').disabled=offset+24>=total;}
function feedbackPanel(d){
 const validId=typeof d.decision_id==='string'&&/^[a-f0-9]{64}$/.test(d.decision_id);
 // Older running servers may omit decision_id. Never share their drafts under undefined.
 const draftKey=validId?d.decision_id:`event:${d.event_id}`;
 const panel=text('section','','feedback');
 const status=text('p',d.feedback?`You ${d.feedback.verdict==='agree'?'agreed':'disagreed'} · saved ${new Date(d.feedback.saved_at).toLocaleString()}`:'Not reviewed yet');
 status.setAttribute('role','status');
 const label=text('label','Optional review note');
 const note=document.createElement('textarea');note.rows=2;note.maxLength=2000;
 note.value=feedbackDrafts.get(draftKey)??d.feedback?.note??'';
 note.name=`review-note-${draftKey}`;note.autocomplete='off';
 note.placeholder='What did you see in the evidence?';
 note.oninput=()=>{feedbackDrafts.set(draftKey,note.value);};
 label.append(note);
 const buttons=text('div','','feedback-buttons');
 const agree=text('button','Agree with decision'),disagree=text('button','Disagree with decision');
 for(const [button,verdict] of [[agree,'agree'],[disagree,'disagree']]){
  button.disabled=!validId;
  button.setAttribute('aria-pressed',String(d.feedback?.verdict===verdict));
  button.onclick=async()=>{
   if(!validId)return;
   savingFeedback=true;agree.disabled=disagree.disabled=true;status.textContent='Saving feedback…';
   try{
    const response=await fetch('/api/feedback',{method:'POST',headers:{'Content-Type':'application/json','X-Feedback-Token':feedbackToken},body:JSON.stringify({decision_id:d.decision_id,verdict,note:note.value})});
    if(!response.ok){const detail=await response.json().catch(()=>({}));throw Error(detail.error||`Feedback was not saved (HTTP ${response.status}). Refresh and try again.`);}
    d.feedback=await response.json();feedbackDrafts.delete(draftKey);
    status.textContent=`Saved: you ${verdict==='agree'?'agree':'disagree'} with this decision.`;
    agree.setAttribute('aria-pressed',String(verdict==='agree'));disagree.setAttribute('aria-pressed',String(verdict==='disagree'));
    $('reviewStatus').textContent='Feedback saved.';
    renderDecisions();
   }catch(e){status.textContent=e.message+' Your draft note is retained.';$('reviewStatus').textContent=status.textContent;}
   finally{savingFeedback=false;agree.disabled=disagree.disabled=false;}
  };
 }
 if(!validId)status.textContent='Dashboard update needed: restart garden-dashboard on the Pi, then reload this page. Feedback is disabled until decision IDs are available.';
 buttons.append(agree,disagree);panel.append(text('h4','Your assessment'),status,label,buttons,text('small','A vote applies to this decision and policy. Click a verdict again to save an edited note. Feedback does not change detection settings.'));
 return panel;
}
function clipControl(d) {
  const button = text('button', d.clip_kept ? 'Clip kept' : 'Keep clip');
  button.disabled = d.clip_kept;
  button.onclick = async () => {
    button.disabled = true;
    try {
      const response = await fetch('/api/clip/keep', {
        method: 'POST', headers: {'Content-Type':'application/json', 'X-Feedback-Token':feedbackToken},
        body: JSON.stringify({event_id:d.event_id})
      });
      if (!response.ok) throw Error('Could not keep clip.');
      d.clip_kept = true;
      button.textContent = 'Clip kept';
    } catch (error) {
      $('reviewStatus').textContent = error.message;
      button.disabled = false;
    }
  };
  return button;
}
function renderDecisions(){$('decisionList').replaceChildren();const chosen=decisions.filter(d=>($('verdict').value==='all'||d.would_spray===($('verdict').value==='yes'))&&($('reviewFilter').value==='all'||($('reviewFilter').value==='unreviewed'&&!d.feedback&&d.evidence_retained!==false)||($('reviewFilter').value==='disagree'&&d.feedback?.verdict==='disagree')));decisionTotal=chosen.length;decisionOffset=Math.min(decisionOffset,Math.max(0,(Math.ceil(decisionTotal/decisionPageSize)-1)*decisionPageSize));$('decisionCount').textContent=`${decisionTotal} matching events · showing up to ${decisionPageSize} per page`;$('decisionPage').textContent=`Page ${Math.floor(decisionOffset/decisionPageSize)+1} of ${Math.max(1,Math.ceil(decisionTotal/decisionPageSize))}`;$('decisionPrevious').disabled=decisionOffset===0;$('decisionNext').disabled=decisionOffset+decisionPageSize>=decisionTotal;for(const d of chosen.slice(decisionOffset,decisionOffset+decisionPageSize)){const card=text('article','','decision');card.append(text('span',d.would_spray?'WOULD SPRAY':'NO SPRAY','badge'+(d.would_spray?' yes':'')),text('h3',d.event_id),text('p',d.reason.replaceAll('_',' ')));if(d.policy)card.append(text('p',`Policy: ${d.policy.min_animal_frames} animal frames; animal score ≥ ${d.policy.animal_confidence}; person veto ≥ ${d.policy.person_confidence}.`));if(d.evidence_retained===false)card.append(text('p','Evidence expired under the retention policy. Decision summary and detections are preserved.'));const evidence=text('div','','evidence');for(const frame of d.evidence){const tile=text('div','');const url=frame.annotated||frame.original;if(url){const a=imageLink(url,'');a.append(photo(url));tile.append(a);}tile.append(text('p',`Frame ${frame.index}`));if(frame.original)tile.append(imageLink(frame.original,'Original'));if(frame.annotated){tile.append(document.createTextNode(' · '),imageLink(frame.annotated,'Labels'));}tile.append(text('p',frame.detections.map(x=>`${x.label} ${Number(x.confidence).toFixed(2)}`).join(', ')||'No detections'));evidence.append(tile);}if(d.has_clip)card.append(clipControl(d));card.append(evidence,feedbackPanel(d));$('decisionList').append(card);}if(!chosen.length)$('decisionList').append(text('p',decisions.length?'No decisions match these filters. Choose All to revisit reviewed decisions.':'No decisions yet. Run spray_decisions.py on a YOLO results batch to add a review.'));}
let startingDetection = false;
function updateStartButton(status) {
  const bothActive = status.service.ActiveState === 'active' &&
    status.review_service?.ActiveState === 'active';
  $('startDetection').hidden = bothActive;
  $('startDetection').disabled = startingDetection || bothActive || !feedbackToken;
}
$('startDetection').onclick = async () => {
  startingDetection = true;
  $('startDetection').disabled = true;
  $('startResult').textContent = 'Starting capture and review…';
  try {
    const response = await fetch('/api/detection/start', {
      method: 'POST',
      headers: {'X-Feedback-Token': feedbackToken}
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.error);
    $('startResult').textContent = 'Start request completed.';
  } catch (error) {
    $('startResult').textContent = error.message || 'Could not confirm start.';
  } finally {
    startingDetection = false;
    $('startDetection').disabled = false;
    await refresh();
  }
};
function showStorage(s) {
  const status = $('storageStatus');
  const paused = s && (s.free <= s.reserve || s.used >= s.budget || s.paused);
  status.hidden = !s || (!paused && s.free >= s.warning);
  if (!status.hidden) {
    const message = paused ? 'Recording paused · storage limit' : 'Storage running low';
    status.textContent = message + ' · ' + (s.free / 1024 ** 3).toFixed(1) + ' GiB free';
  }
}
async function refresh(){if(imageViewer.open||savingFeedback||document.activeElement?.tagName==="TEXTAREA")return;try{const [s,d]=await Promise.all([get('/api/status'),get('/api/decisions')]);showStorage(s.storage);$('service').textContent=`${s.service.ActiveState||'unknown'} · ${s.service.SubState||'unknown'}`;$('reviewWorker').textContent=`${s.review_service?.ActiveState||'unknown'} · ${s.review_service?.SubState||'unknown'}`;$('latest').textContent=s.latest_capture?captureTime(s.latest_capture.name):'No captures yet';feedbackToken=d.feedback_token;updateStartButton(s);decisions=d.items;renderDecisions();await loadCaptures();$('connection').textContent=`Updated ${new Date().toLocaleTimeString()}`;}catch(e){$('connection').textContent='Could not refresh. Check your connection to the Pi.';}}
$('refresh').onclick=refresh;$('kind').onchange=()=>{offset=0;refresh();};$('verdict').onchange=()=>{decisionOffset=0;renderDecisions();};$('reviewFilter').onchange=()=>{decisionOffset=0;renderDecisions();};$('decisionPrevious').onclick=()=>{decisionOffset=Math.max(0,decisionOffset-decisionPageSize);renderDecisions();};$('decisionNext').onclick=()=>{decisionOffset+=decisionPageSize;renderDecisions();};$('previous').onclick=()=>{offset=Math.max(0,offset-24);refresh();};$('next').onclick=()=>{offset+=24;refresh();};
for(const [tab,other,section,hidden] of [['capturesTab','decisionsTab','captures','decisions'],['decisionsTab','capturesTab','decisions','captures']])$(tab).onclick=()=>{$(tab).setAttribute('aria-pressed','true');$(other).setAttribute('aria-pressed','false');$(section).hidden=false;$(hidden).hidden=true;};
refresh();setInterval(refresh,30000);
