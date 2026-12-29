/* Controls for the continuous two-copy discussion. */
let selfPollTimer=null,selfWasRunning=false,selfPollBusy=false;
function renderSelf(s){
  const running=!!s.running;
  $("#selfBanner").hidden=!running;
  $("#selfBannerText").textContent=s.stopping?"Self-talk stopping…":"Self-talk running · "+s.turns+" turns";
  $("#selfStart").disabled=running;
  $("#selfQuickStop").disabled=!!s.stopping;
  $("#selfStatus").textContent=s.error?"Stopped · "+s.error:running?
    (s.stopping?"Stopping after the current generation…":"Running · "+s.turns+" turns · "+s.log):
    (s.id?"Stopped · "+s.turns+" turns · "+s.log:"Off");
  const box=$("#selfTurns");box.replaceChildren();
  for(const turn of (s.recent||[]).slice().reverse()){
    const card=document.createElement("article");card.className="entry";
    const title=document.createElement("h3");title.textContent=turn.speaker+" · turn "+turn.number;
    const text=document.createElement("p");text.textContent=turn.text;
    card.append(title,text);box.append(card);
  }
}
async function pollSelf(){
  if(selfPollBusy)return;selfPollBusy=true;
  try{
    const s=await localApi("/api/selftalk");
    renderSelf(s);
    if(selfWasRunning&&!s.running&&s.id){
      await driveSaveQueue;
      const workspace=await localApi("/api/workspace");
      const doc=workspace.data?.docs?.find(d=>d.id==="selftalk-"+s.id);
      if(doc&&!state.docs.some(d=>d.id===doc.id)){state.docs.unshift(doc);renderDocs()}
    }
    selfWasRunning=!!s.running;
  }catch(e){$("#selfStatus").textContent=e.message}
  finally{selfPollBusy=false}
}
$("#selfForm").onsubmit=async e=>{
  e.preventDefault();
  try{
    const s=await localApi("/api/selftalk/start",{topic:$("#selfTopic").value,rules:state.rules});
    selfWasRunning=true;renderSelf(s);await pollSelf();
  }catch(err){$("#selfStatus").textContent=err.message}
};
$("#selfQuickStop").onclick=async()=>{
  try{renderSelf(await localApi("/api/selftalk/stop",{}));await pollSelf()}
  catch(e){$("#selfStatus").textContent=e.message}
};
pollSelf();selfPollTimer=setInterval(pollSelf,3000);
