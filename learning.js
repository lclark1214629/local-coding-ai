/* Continuous training and household volunteer controls. */
let learningBusy=false,lastLearningCycle=-1,wasLearning=false,wasTraining=false;
let blackoutTimer=null;
function showBlackoutControls(){
  if($("#learningBlackout").hidden)return;
  $("#blackoutControls").classList.add("visible");
  clearTimeout(blackoutTimer);
  blackoutTimer=setTimeout(()=>$("#blackoutControls").classList.remove("visible"),4000);
}
function enterBlackout(){
  $("#learningBlackout").hidden=false;
  $("#blackoutControls").classList.remove("visible");
  $("#learningBlackout").focus();
}
function leaveBlackout(){
  $("#learningBlackout").hidden=true;clearTimeout(blackoutTimer);
}
$("#learningBlackout").addEventListener("pointermove",showBlackoutControls);
$("#learningBlackout").addEventListener("pointerdown",showBlackoutControls);
document.addEventListener("keydown",e=>{
  if($("#learningBlackout").hidden)return;
  if(e.key==="Escape"){leaveBlackout();return}
  showBlackoutControls();
});
$("#blackoutShow").onclick=leaveBlackout;
$("#blackoutStop").onclick=async()=>{
  try{
    const s=await localApi("/api/learning");
    await localApi(s.running?"/api/learning/stop":"/api/stop-training",{});
    await pollLearning();
  }catch(e){$("#learningStatus").textContent=e.message;leaveBlackout()}
};
async function refreshSaved(){
  try{
    const {candidates}=await localApi("/api/saved-candidates");
    const select=$("#savedCandidate");const previous=select.value;select.replaceChildren();
    for(const c of candidates){
      const option=document.createElement("option");option.value=c.id;
      option.textContent=c.name+" · "+c.steps+" updates";select.append(option);
    }
    if(candidates.some(c=>c.id===previous))select.value=previous;
    $("#selectCandidate").disabled=!candidates.length;
  }catch(e){$("#savedCandidateStatus").textContent=e.message}
}
async function pollLearning(){
  if(learningBusy)return;learningBusy=true;
  try{
    const s=await localApi("/api/learning");
    const training=!!(s.running||s.trainingRunning);
    if(training&&!wasTraining&&$("#blackPage").checked)enterBlackout();
    if(!training)leaveBlackout();
    $("#learningBanner").hidden=!s.running;
    $("#learningBannerText").textContent=s.stopping?"Learning stopping…":"Continuous learning · "+s.cycles+" cycles saved";
    $("#learningQuickStop").disabled=!!s.stopping;
    $("#learningStart").disabled=!!s.running;
    $("#selectCandidate").disabled=!!s.running||!$("#savedCandidate").value;
    $("#learningStatus").textContent=s.error?"Stopped · "+s.error:s.running?
      (s.stopping?"Stopping after the current step…":"Running · "+s.cycles+" cycles saved · "+
        (s.awake?"Windows awake request active":"Requesting Windows stay awake")+
        (s.screenRequested?" · display-off requested":"")+(s.screenError?" · "+s.screenError:"")):
      (s.cycles?"Stopped · "+s.cycles+" cycles saved":"Off");
    if(s.cycles!==lastLearningCycle||wasLearning&&!s.running){
      lastLearningCycle=s.cycles;await refreshSaved();await refreshLocalStatus();
    }
    if(s.running){
      $("#selectCandidate").disabled=true;$("#promoteCandidate").disabled=true;
    }
    wasLearning=!!s.running;
    wasTraining=training;
  }catch(e){$("#learningStatus").textContent=e.message}
  finally{learningBusy=false}
}
$("#learningForm").onsubmit=async e=>{
  e.preventDefault();
  try{
    const s=await localApi("/api/learning/start",{minutes:Number($("#learningMinutes").value),
      includeCorpus:$("#learningCorpus").checked,blankScreen:$("#blankScreen").checked,
      docs:state.docs,rules:state.rules});
    wasLearning=true;$("#learningStatus").textContent="Starting…";
    if($("#blackPage").checked)enterBlackout();
    await pollLearning();
  }catch(err){$("#learningStatus").textContent=err.message}
};
$("#learningQuickStop").onclick=async()=>{
  try{await localApi("/api/learning/stop",{});await pollLearning()}
  catch(e){$("#learningStatus").textContent=e.message}
};
$("#selectCandidate").onclick=async()=>{
  try{
    const id=$("#savedCandidate").value;if(!id)throw Error("Choose a saved replacement.");
    await localApi("/api/select-candidate",{id});await refreshLocalStatus();
    $("#savedCandidateStatus").textContent="Selected. Review and activate it in Models & training.";
  }catch(e){$("#savedCandidateStatus").textContent=e.message}
};
const startManualTraining=$("#trainButton").onclick;
$("#trainButton").onclick=async e=>{
  await startManualTraining(e);
  await pollLearning();
};
async function showVolunteerLinks(){
  try{
    const x=await localApi("/api/volunteer"),box=$("#volunteerLinks");box.replaceChildren();
    for(const url of [...x.urls.lan,x.urls.local]){
      const link=document.createElement("a");link.href=url;link.target="_blank";link.rel="noreferrer";
      link.textContent=url;box.append(link);
    }
    $("#volunteerStatus").textContent=x.urls.available?
      x.prepared.toLocaleString()+" prepared examples · share a household address with people on your network.":
      "Household page could not start. "+x.urls.error;
    if(x.urls.available&&!x.urls.lan.length)
      $("#volunteerStatus").textContent+=" No household address was reported by Windows.";
  }catch(e){$("#volunteerStatus").textContent=e.message}
}
pollLearning();setInterval(pollLearning,4000);
showVolunteerLinks();setInterval(showVolunteerLinks,30000);
