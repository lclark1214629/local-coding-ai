/* Workspace lab, review queue and the self-talk screen saver. */
const ev=id=>document.getElementById(id);
let evRunning=false,evSaverActive=false,evIdleTimer=null,evControlsTimer=null,evLastState=null,evFingerprint="";
function evHideSaver(){
  evSaverActive=false;ev("selfScreenSaver").hidden=true;
  ev("saverControls").classList.remove("visible");evSchedule();
}
function evSchedule(){
  clearTimeout(evIdleTimer);
  if(!evRunning||!ev("selfSaver").checked||evSaverActive||document.hidden)return;
  evIdleTimer=setTimeout(()=>{
    const active=document.activeElement;
    if(active&&["INPUT","TEXTAREA","SELECT"].includes(active.tagName)){evSchedule();return}
    evShowSaver();
  },60000);
}
function evControls(){
  if(!evSaverActive)return;
  ev("saverControls").classList.add("visible");clearTimeout(evControlsTimer);
  evControlsTimer=setTimeout(()=>{
    if(!ev("saverControls").contains(document.activeElement))ev("saverControls").classList.remove("visible");
  },4000);
}
function evShowSaver(){
  if(!evRunning)return;
  evSaverActive=true;clearTimeout(evIdleTimer);ev("selfScreenSaver").hidden=false;
  ev("selfScreenSaver").focus();evControls();
}
for(const type of ["pointermove","pointerdown","keydown","touchstart"])
  document.addEventListener(type,e=>{
    if(evSaverActive){
      evControls();
      if(e.type==="keydown"&&e.key==="Escape"){e.preventDefault();evHideSaver()}
    }else evSchedule();
  },{passive:type!=="keydown"});
document.addEventListener("visibilitychange",()=>{if(document.hidden&&evSaverActive)evHideSaver();else evSchedule()});
ev("selfSaver").onchange=evSchedule;
ev("selfSaverNow").onclick=evShowSaver;
ev("saverShow").onclick=evHideSaver;
ev("selfStop").onclick=()=>ev("selfQuickStop").click();
ev("saverStop").onclick=()=>ev("selfQuickStop").click();
const evRenderSelf=renderSelf;
renderSelf=function(s){
  evRenderSelf(s);evLastState=s;
  const changed=evRunning!==!!s.running;evRunning=!!s.running;
  ev("selfStop").disabled=!evRunning||!!s.stopping;
  ev("selfSaverNow").disabled=!evRunning;
  if(s.phase&&evRunning)ev("selfStatus").textContent+=" · "+s.phase;
  if(s.awakeWarning&&evRunning)ev("selfStatus").textContent+=" · Awake request unavailable: "+s.awakeWarning;
  if(changed){
    if(evRunning)evSchedule();else evHideSaver();
  }
};
ev("selfLab").onchange=()=>{ev("selfLabOptions").hidden=!ev("selfLab").checked};
ev("labLearn").onchange=()=>{
  ev("labTrain").disabled=!ev("labLearn").checked;
  if(!ev("labLearn").checked)ev("labTrain").checked=false;
};
ev("selfForm").onsubmit=async e=>{
  e.preventDefault();const lab=ev("selfLab").checked;
  try{
    if(lab)await localApi("/api/evolution");
    const actions=[...document.querySelectorAll('[name="labAction"]:checked')].map(x=>x.value);
    const s=await localApi("/api/selftalk/start",{topic:ev("selfTopic").value,rules:state.rules,lab,
      options:{actions,target:ev("labTarget").value,learn:ev("labLearn").checked,train:ev("labTrain").checked}});
    selfWasRunning=true;renderSelf(s);await pollSelf();
  }catch(err){ev("selfStatus").textContent=lab?
    "Workspace lab could not start. Restart start-local-ai.bat if the app is still running an older version. "+err.message:err.message}
};
function evButton(text,fn){
  const b=document.createElement("button");b.type="button";b.className="secondary";b.textContent=text;b.onclick=fn;return b;
}
async function evAction(action,id){
  if(["approve","rollback","remove_tool"].includes(action)&&!confirm(
    action==="approve"?"Approve this proposal? UI changes take effect after refreshing the page.":
      action==="rollback"?"Restore the previous UI file?":"Remove this installed tool?"))return;
  try{await localApi("/api/evolution/action",{action,id});ev("labStatus").textContent="Done. Refresh the page to see applied UI changes.";await evRefresh()}
  catch(e){ev("labStatus").textContent=e.message}
}
async function evRefresh(){
  try{
    const data=await localApi("/api/evolution"),box=ev("labProposals");
    const fingerprint=JSON.stringify(data);
    if(fingerprint===evFingerprint)return;
    evFingerprint=fingerprint;
    box.replaceChildren();
    const pending=data.proposals.filter(p=>p.status==="pending").length;
    ev("labPending").textContent=pending?" · "+pending+" pending":"";
    if(!data.proposals.length){const p=document.createElement("p");p.className="hint";p.textContent="No proposals yet.";box.append(p)}
    for(const p of data.proposals){
      const card=document.createElement("article");card.className="entry";
      const h=document.createElement("h3");h.textContent=(p.kind==="change"?p.target:p.name)+" · "+p.status;
      const reason=document.createElement("p");reason.textContent=p.reason||"No reason provided.";
      card.append(h,reason);
      if(p.diff){const pre=document.createElement("pre");pre.className="lab-diff";pre.textContent=p.diff;card.append(pre)}
      if(p.kind==="tool"){const d=document.createElement("p");d.textContent=p.tool+" · input prefix: "+(p.prefix||"(none)");card.append(d)}
      const actions=document.createElement("div");actions.className="actions";
      if(p.status==="pending")actions.append(evButton("Approve",()=>evAction("approve",p.id)),evButton("Reject",()=>evAction("reject",p.id)));
      if(p.status==="applied")actions.append(evButton("Roll back",()=>evAction("rollback",p.id)));
      if(p.status==="installed")actions.append(evButton("Remove tool",()=>evAction("remove_tool",p.id)));
      card.append(actions);box.append(card);
    }
    const select=ev("labToolSelect"),previous=select.value;select.replaceChildren();
    if(!data.tools.length){const option=document.createElement("option");option.textContent="No approved tools yet";option.value="";select.append(option)}
    for(const t of data.tools){const option=document.createElement("option");option.value=t.id;option.textContent=t.name;select.append(option)}
    if(data.tools.some(t=>t.id===previous))select.value=previous;
    ev("labToolRun").disabled=!data.tools.length;
  }catch(e){ev("labStatus").textContent="Restart the local app to enable the workspace lab. "+e.message;ev("labToolRun").disabled=true}
}
ev("labRefresh").onclick=evRefresh;
ev("labReview").ontoggle=()=>{if(ev("labReview").open)evRefresh()};
ev("labToolRun").onclick=async()=>{
  const id=ev("labToolSelect").value;if(!id)return;
  try{const r=await localApi("/api/evolution/action",{action:"run",id,input:ev("labToolInput").value});ev("labToolResult").textContent=r.result}
  catch(e){ev("labToolResult").textContent=e.message}
};
document.querySelector('[data-panel="productivity"]').addEventListener("click",evRefresh);
ev("labToolRun").disabled=true;
setInterval(()=>{
  if(evRunning&&!document.hidden&&(ev("labReview").open||ev("selftalk").classList.contains("active")))evRefresh();
},15000);
