import {shotProvenance,SHOT_PROVENANCE} from "./evidence.mjs";
import {auditVisibleEvidence,compareVisibleEvidence} from "./coverage.mjs";
import {FACTS,SHOTS,PERSPECTIVES,makeCut} from "./story.mjs";
import {acceptEditProposal,parseExternalProposal} from "./edit-contract.mjs";
import {shotDuration,nextShotIndex,shotAnnouncement,filmstripKeyTarget} from "./playback.mjs";

const $=selector=>document.querySelector(selector);
const $$=selector=>Array.from(document.querySelectorAll(selector));
const state={demoPace:"measured",pov:"friend",focus:"auto",index:0,compare:false,preview:null,previewOrigin:"demo",playing:false};
let playbackTimer=null;
function stopPlayback(){
  if(playbackTimer!==null){clearTimeout(playbackTimer);playbackTimer=null}
  state.playing=false;
}
function schedulePlayback(){
  if(!state.playing)return;
  const cut=state.preview?state.preview.shotOrder:makeCut(state.pov,state.focus).shotOrder;
  const pace=state.preview?.pace||PERSPECTIVES[state.pov].tempo;
  playbackTimer=setTimeout(()=>{
    playbackTimer=null;
    if(!state.playing)return;
    const next=nextShotIndex(state.index,cut.length);
    if(next===null){stopPlayback();render();return}
    state.index=next;render();schedulePlayback();
  },shotDuration(pace));
}

const labels={friend:"A",worker:"B",leaver:"C"};

function el(tag,className,text){
  const node=document.createElement(tag);
  if(className)node.className=className;
  if(text!==undefined)node.textContent=text;
  return node;
}

function drawFactLedger(){
  const root=$("#facts");
  root.replaceChildren();
  FACTS.forEach(text=>{
    const item=el("li","fact",text);
    root.append(item);
  });
}

function makeCompareCard(id,pov){
  const card=el("article","compare-card");
  card.append(el("div","identifier",labels[id]+" / "+pov.role.toUpperCase()));
  card.append(el("h3","",pov.quote));
  const p=el("p");
  const factLabel=el("b","","BELIEF / ");
  p.append(factLabel,document.createTextNode(pov.inference));
  const u=el("p");
  u.append(el("b","","UNKNOWABLE / "),document.createTextNode(pov.uncertainty));
  card.append(p,u);
  return card;
}

function renderComparison(){
  const grid=$("#compareGrid");
  grid.replaceChildren();
  Object.entries(PERSPECTIVES).forEach(([id,pov])=>grid.append(makeCompareCard(id,pov)));
  const section=$("#comparison");
  section.hidden=!state.compare;
  const button=$("#compareButton");
  button.setAttribute("aria-expanded",String(state.compare));
  button.textContent=state.compare?"HIDE THE COMPARISON ↑":"COMPARE ALL THREE CUTS ↗";
}

/** A readable before/after audit: only editorial choices change, never the event ledger. */
function renderEditAudit(authored,active){
  const panel=$("#editAudit");
  if(!panel)return;
  const isPreview=!!state.preview;
  panel.hidden=!isPreview;
  if(!isPreview){panel.replaceChildren();return}
  panel.replaceChildren();
  const title=el("strong","audit-title","WHAT CHANGED IN THIS CUT");
  const description=el("p","hint","The six canonical facts remain locked. However, an edit can hide facts from the viewer: what the film shows is not the complete event.");
  const columns=el("div","audit-grid");
  for(const [heading,cut] of [["ORIGINAL",authored],[state.previewOrigin==="import"?"VALIDATED IMPORT":"VALIDATED DEMO",active]]){
    const block=el("div","audit-column");
    block.append(el("span","small-label",heading));
    block.append(el("p","audit-order",cut.shotOrder.map(id=>SHOTS[id].label).join(" → ")));
    block.append(el("p","audit-caption", "“"+cut.caption+"”"));
    const pace=heading==="ORIGINAL"?PERSPECTIVES[state.pov].tempo:state.preview.pace;
    block.append(el("p","audit-caption","PACE: "+pace.toUpperCase()+" · "+(shotDuration(pace)/1000)+" s per shot"));
    const coverage=auditVisibleEvidence(cut.shotOrder,SHOT_PROVENANCE,FACTS.length);
    block.append(el("p","audit-caption","VISIBLE EVIDENCE: "+coverage.shown.length+" / "+FACTS.length+" facts; "+coverage.contextual.length+" contextual inserts."));
    if(coverage.notShown.length)block.append(el("p","audit-caption","NOT SHOWN: "+coverage.notShown.map(i=>"Fact "+String(i+1).padStart(2,"0")).join(", ")));
    columns.append(block);
  }
  const delta=compareVisibleEvidence(authored.shotOrder,active.shotOrder,SHOT_PROVENANCE,FACTS.length);
  const deltaText=delta.newlyShown.length||delta.newlyHidden.length
    ? "NEWLY VISIBLE: "+(delta.newlyShown.map(i=>"Fact "+String(i+1).padStart(2,"0")).join(", ")||"none")+
      " · NEWLY HIDDEN: "+(delta.newlyHidden.map(i=>"Fact "+String(i+1).padStart(2,"0")).join(", ")||"none")
    : "SAME OBSERVABLE FACTS IN BOTH CUTS · ONLY ORDER, CONTEXT OR CAPTION MAY DIFFER";
  const deltaLabel=el("p","audit-caption",deltaText);
  deltaLabel.setAttribute("aria-label","Change in visible evidence between the original and demonstration edit");
  const lock=el("p","audit-lock",FACTS.length+" / "+FACTS.length+" CANONICAL FACTS UNCHANGED IN THE LEDGER · NOT ALL FACTS ARE VISIBLE IN THE CUT");
  panel.append(title,description,columns,deltaLabel,lock);
}

function render(){
  const pov=PERSPECTIVES[state.pov];
  const authored=makeCut(state.pov,state.focus);
  const cut=state.preview&&state.preview.perspective===state.pov
    ? {...authored,shotOrder:[...state.preview.shotOrder],caption:state.preview.caption}
    : authored;
  renderEditAudit(authored,cut);
  const visibleEvidence=auditVisibleEvidence(cut.shotOrder,SHOT_PROVENANCE,FACTS.length);
  const coverageLabel=$("#evidenceCoverage");
  if(coverageLabel)coverageLabel.textContent="THIS CUT SHOWS "+visibleEvidence.shown.length+" OF "+FACTS.length+
    " OBSERVABLE FACTS. "+visibleEvidence.notShown.length+" FACTS ARE NOT SHOWN. THE FULL EVENT LEDGER REMAINS LOCKED.";
  state.index=Math.max(0,Math.min(state.index,cut.shotOrder.length-1));
  const shotId=cut.shotOrder[state.index];
  const shot=SHOTS[shotId];

  $$(".pov").forEach(button=>{
    const active=button.dataset.pov===state.pov;
    button.classList.toggle("selected",active);
    button.setAttribute("aria-pressed",String(active));
  });

  $("#frame").dataset.palette=pov.palette;
  $("#frame").dataset.shot=shotId;
  $("#frame").setAttribute("aria-label","Storyboard shot "+(state.index+1)+": "+shot.label+". Press Left and Right arrow keys to navigate.");
  $("#cutLabel").textContent="CUT "+labels[state.pov]+" · "+pov.name.toUpperCase()+(state.preview?(state.previewOrigin==="import"?" / IMPORTED EDIT":" / DEMO EDIT"):"");
  const previewStatus=$("#previewStatus");
  if(previewStatus)previewStatus.textContent=state.preview?(state.previewOrigin==="import"?"Imported proposal active · source unverified · ":"Authored demonstration active · ")+state.preview.pace+" pace.":"Original director-authored cut active.";
  $("#frameTitle").textContent=shot.label.toUpperCase();
  $("#frameDetail").textContent=shot.detail;
  const provenance=shotProvenance(shotId);
  const provenanceLabel=$("#shotEvidence");
  if(provenanceLabel){
    provenanceLabel.replaceChildren();
    provenanceLabel.append(el("strong","",provenance.kind==="observed"?"OBSERVED EVENT / ":"EDITORIAL CONTEXT / "));
    provenanceLabel.append(document.createTextNode(provenance.note));
    provenanceLabel.dataset.kind=provenance.kind;
  }
  $("#frameCount").textContent=String(state.index+1).padStart(2,"0")+" / "+String(cut.shotOrder.length).padStart(2,"0");
  $("#filmSubtitle").textContent=cut.caption;
  $("#shotPosition").textContent=(state.index+1)+" / "+cut.shotOrder.length;
  $("#progressBar").style.width=((state.index+1)/cut.shotOrder.length*100)+"%";
  $("#quote").textContent="“"+pov.quote+"”";
  $("#povSubtitle").textContent=pov.subtitle;
  $("#directorNote").textContent=pov.notes;
  $("#assumption").textContent=pov.inference;
  $("#uncertainty").textContent=pov.uncertainty;
  $("#focusSelect").value=state.focus;
  // A provenance note follows the current shot, including autoplay and manual re-edits.
  const previewButton=$("#previewButton");
  if(previewButton){previewButton.textContent=state.preview?"RESTORE ORIGINAL CUT":"PREVIEW VALIDATED EDIT";previewButton.setAttribute("aria-pressed",String(!!state.preview));}
  const playButton=$("#playCut");
  if(playButton){playButton.textContent=state.playing?"PAUSE CUT":"PLAY CUT";playButton.setAttribute("aria-pressed",String(state.playing));}
  $("#prevShot").disabled=state.index<=0;
  $("#nextShot").disabled=state.index>=cut.shotOrder.length-1;

  const strip=$("#filmstrip");
  strip.replaceChildren();
  cut.shotOrder.forEach((id,index)=>{
    const b=el("button","strip-shot"+(index===state.index?" active":""));
    b.type="button";
    b.setAttribute("aria-label","View shot "+(index+1)+": "+SHOTS[id].label);
    b.setAttribute("aria-pressed",String(index===state.index));
    b.append(el("span","",String(index+1).padStart(2,"0")+" / SHOT"));
    b.append(el("strong","",SHOTS[id].label));
    b.addEventListener("click",()=>{
      stopPlayback();state.index=index;render();
      // render() replaces filmstrip buttons; return focus to the newly active button.
      strip.children[index]?.focus();
    });
    b.addEventListener("keydown",event=>{
      const target=filmstripKeyTarget(event.key,index,cut.shotOrder.length);
      if(target===null)return;
      event.preventDefault();
      stopPlayback();state.index=target;render();
      // The old button has been replaced; preserve keyboard focus on the selected shot.
      strip.children[target]?.focus();
    });
    strip.append(b);
  });

  const announce=$("#screenAnnounce");
  if(announce){
    const message=shotAnnouncement(state.playing,pov.name,state.index,shot.label);
    if(message!==null)announce.textContent=message;
  }
}

function navigate(delta){
  const len=state.preview?state.preview.shotOrder.length:makeCut(state.pov,state.focus).shotOrder.length;
  const next=Math.min(len-1,Math.max(0,state.index+delta));
  // Always repaint: a boundary-key press can stop playback without changing shots.
  state.index=next;
  render();
}

function init(){
  drawFactLedger();
  const shotEvidence=el("p","shot-evidence");
  shotEvidence.id="shotEvidence";
  shotEvidence.setAttribute("aria-label","Current shot evidence classification");
  $("#frame").insertAdjacentElement("afterend",shotEvidence);
  const coverageLabel=el("p","shot-evidence");
  coverageLabel.id="evidenceCoverage";
  coverageLabel.setAttribute("aria-label","Evidence visible in this edit");
  shotEvidence.insertAdjacentElement("afterend",coverageLabel);
  const announcer=el("div","visually-hidden");
  announcer.id="screenAnnounce";
  announcer.setAttribute("role","status");
  announcer.setAttribute("aria-live","polite");
  document.body.append(announcer);

  $$(".pov").forEach(button=>button.addEventListener("click",()=>{
    stopPlayback();
    state.pov=button.dataset.pov;
    state.focus="auto";
    state.preview=null;
    state.index=0;
    render();
  }));

  $("#focusSelect").addEventListener("change",e=>{
    stopPlayback();
    state.focus=e.target.value;
    state.preview=null;
    state.index=0;
    render();
  });

  const playButton=el("button","play-cut-button","PLAY CUT");
  playButton.type="button";playButton.id="playCut";playButton.setAttribute("aria-pressed","false");
  playButton.setAttribute("aria-label","Play or pause the authored storyboard cut");
  $("#nextShot").parentNode.append(playButton);
  playButton.addEventListener("click",()=>{
    if(state.playing){stopPlayback();render();return}
    // Respect OS reduced-motion preference: do not start automatic timed cuts.
    if(window.matchMedia("(prefers-reduced-motion: reduce)").matches){
      stopPlayback();render();
      const status=$("#previewStatus");
      if(status)status.textContent="Reduced motion is enabled. Use the shot buttons or arrow keys to advance manually.";
      return;
    }
    const total=state.preview?state.preview.shotOrder.length:makeCut(state.pov,state.focus).shotOrder.length;
    if(state.index===total-1)state.index=0;
    state.playing=true;render();schedulePlayback();
  });
  $("#prevShot").addEventListener("click",()=>{stopPlayback();navigate(-1)});
  $("#nextShot").addEventListener("click",()=>{stopPlayback();navigate(1)});
  $("#frame").addEventListener("keydown",e=>{
    if(e.key==="ArrowLeft"){e.preventDefault();stopPlayback();navigate(-1)}
    if(e.key==="ArrowRight"){e.preventDefault();stopPlayback();navigate(1)}
  });
  $("#compareButton").addEventListener("click",()=>{
    state.compare=!state.compare;
    renderComparison();
    if(state.compare)$("#comparison").scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});
  });
  // An intentionally authored fixture demonstrates the exact validator path a future
  // model response must pass. No API request is made and no output is attributed to AI.
  const previewButton=el("button","secondary-button");
  previewButton.type="button";
  previewButton.id="previewButton";
  previewButton.setAttribute("aria-pressed","false");
  const previewStatus=el("p","hint","Original director-authored cut active.");
  previewStatus.id="previewStatus";
  const demoNote=el("p","hint","This is a pre-written test proposal, not an AI response. The validator rejects invented facts and unapproved captions.");
  const editAudit=el("section","edit-audit");
  editAudit.id="editAudit";
  editAudit.hidden=true;
  editAudit.setAttribute("aria-label","Original versus validated edit comparison");
  const anchor=$("#compareButton");
  const paceLabel=el("label","hint","Demonstration edit pace (manual, not AI): ");
  const paceSelect=el("select");
  for(const pace of ["linger","measured","brisk"]){
    const option=el("option","",pace);
    option.value=pace;paceSelect.append(option);
  }
  paceSelect.value=state.demoPace;
  paceLabel.append(paceSelect);
  paceSelect.addEventListener("change",()=>{
    stopPlayback();state.demoPace=paceSelect.value;
    state.preview=null;state.index=0;render();
  });
  anchor.parentNode.insertBefore(paceLabel,anchor);
  anchor.parentNode.insertBefore(previewButton,anchor);
  anchor.parentNode.insertBefore(previewStatus,anchor);
  anchor.parentNode.insertBefore(demoNote,anchor);
  anchor.parentNode.insertBefore(editAudit,anchor);
  const importLabel=el("label","hint","External edit proposal (JSON; source unverified, no live AI): ");
  const importInput=el("textarea");
  importInput.rows=5;importInput.maxLength=4096;
  importInput.placeholder='{"perspective":"friend","shot_order":["chair","door","envelope","hand"],"caption_id":"absence","pace":"linger"}';
  importLabel.append(importInput);
  const importButton=el("button","secondary-button","VALIDATE AND PREVIEW JSON");
  importButton.type="button";
  const importStatus=el("p","hint");
  importStatus.setAttribute("role","status");
  for(const node of [importLabel,importButton,importStatus])anchor.parentNode.insertBefore(node,anchor);
  const exampleLabel=el("label","hint","December 5 offline comparison (Friend only): ");
  const exampleSelect=el("select");
  const examples=[{"perspective":"friend","shot_order":["chair","door","envelope","hand"],"caption_id":"absence","pace":"linger"},{"perspective":"friend","shot_order":["envelope","hand","door","chair"],"caption_id":"absence","pace":"measured"},{"perspective":"friend","shot_order":["envelope","hand","door","chair"],"caption_id":"silence","pace":"measured"}];
  for(const [i,name] of ["Existing authored reference","Manually instantiated rule","ChatGPT offline proposal"].entries()){
    const option=el("option","",name);option.value=String(i);exampleSelect.append(option);
  }
  exampleLabel.append(exampleSelect);
  const loadExample=el("button","secondary-button","LOAD EXAMPLE JSON");
  loadExample.type="button";
  const exampleNote=el("p","hint","Loads text only. Select Friend and validate to preview. The ChatGPT example was generated offline on December 5; no live model or fresh human comparison.");
  for(const node of [exampleLabel,loadExample,exampleNote])anchor.parentNode.insertBefore(node,anchor);
  loadExample.addEventListener("click",()=>{
    importInput.value=JSON.stringify(examples[Number(exampleSelect.value)],null,2);
    importStatus.textContent="Example loaded; select Friend and validate. Current cut unchanged.";
  });
  importButton.addEventListener("click",()=>{
    const result=parseExternalProposal(importInput.value,state.pov);
    if(!result.ok){importStatus.textContent="Rejected: "+result.errors.join("; ")+". Current cut unchanged.";return}
    stopPlayback();state.preview=result.edit;state.previewOrigin="import";
    state.focus="auto";state.index=0;render();
    importStatus.textContent="Accepted for selected witness. Source unverified; no model was called.";
  });
  previewButton.addEventListener("click",()=>{
    stopPlayback();
    if(state.preview){state.preview=null;state.index=0;render();return}
    const original=PERSPECTIVES[state.pov];
    const captionIds={friend:"silence",worker:"clock",leaver:"pause"};
    const source=[...original.shots].reverse();
    const proposal={perspective:state.pov,shot_order:source,caption_id:captionIds[state.pov],pace:state.demoPace};
    const result=acceptEditProposal(proposal,state.pov);
    if(!result.ok){previewStatus.textContent="Proposal rejected: "+result.errors.join("; ");return}
    state.preview=result.edit;state.previewOrigin="demo";
    state.focus="auto";
    state.index=0;
    render();
  });
  render();
  renderComparison();
}
init();
