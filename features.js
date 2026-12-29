/* Collection, bot builder and round-table controls for the local app. */
const trackedJobs=new Set(), handledJobs=new Set();
let jobsTimer=null, jobsBusy=false, firstJobsPoll=true;
async function updateCollection(){
  try{
    const x=await localApi("/api/corpus");
    $("#corpusCount").textContent=x.count.toLocaleString()+" downloaded articles · stored on the drive";
  }catch(e){$("#corpusCount").textContent="Collection unavailable: "+e.message}
}
async function updateBots(){
  try{
    const x=await localApi("/api/bots"), list=$("#botList");
    list.replaceChildren();
    for(const bot of x.bots){
      const card=document.createElement("article");card.className="entry";
      const title=document.createElement("h3");title.textContent=bot.name+" · "+bot.kind;
      const path=document.createElement("p");path.textContent=bot.folder+"\\start-bot.bat";
      card.append(title,path);list.append(card);
    }
  }catch(e){$("#botStatus").textContent=e.message}
}
async function createBot(name,description,kind="auto"){
  const bot=await localApi("/api/bots",{name,description,kind});
  $("#botStatus").textContent="Created "+bot.name+" in "+bot.folder;
  await updateBots();return bot;
}
$("#botForm").onsubmit=async e=>{
  e.preventDefault();
  try{await createBot($("#botName").value,$("#botDescription").value,$("#botKind").value);e.target.reset()}
  catch(err){$("#botStatus").textContent=err.message}
};
async function beginCollection(topics,limit){
  $("#corpusStatus").textContent="Connecting to Wikipedia…";
  const x=await localApi("/api/collect",{topics,limit});
  trackedJobs.add(x.id);startJobPolling();
}
$("#collectPreset").onclick=async()=>{
  try{await beginCollection([],100)}catch(e){$("#corpusStatus").textContent=e.message}
};
$("#collectForm").onsubmit=async e=>{
  e.preventDefault();
  try{await beginCollection($("#collectTopics").value.split("\n").map(x=>x.trim()).filter(Boolean),Number($("#collectLimit").value))}
  catch(err){$("#corpusStatus").textContent=err.message}
};
$("#collectionSearchForm").onsubmit=async e=>{
  e.preventDefault();
  const box=$("#collectionResults");box.textContent="Searching…";
  try{
    const x=await localApi("/api/corpus/search?q="+encodeURIComponent($("#collectionQuery").value));
    box.replaceChildren();
    if(!x.results.length){box.textContent="No matching articles.";return}
    for(const article of x.results){
      const card=document.createElement("article");card.className="entry";
      const title=document.createElement("h3");title.textContent=article.title;
      const text=document.createElement("p");text.textContent=article.text;
      const link=document.createElement("a");link.href=safeUrl(article.url);link.textContent="Wikipedia · CC BY-SA 4.0";
      link.target="_blank";link.rel="noreferrer";
      card.append(title,text,link);box.append(card);
    }
  }catch(err){box.textContent=err.message}
};
let activeRoundId=null;
$("#roundStop").onclick=async()=>{
  if(!activeRoundId)return;
  $("#roundStop").disabled=true;
  try{await localApi("/api/jobs/stop",{id:activeRoundId});startJobPolling()}
  catch(e){$("#roundStatus").textContent=e.message;$("#roundStop").disabled=false}
};
$("#roundForm").onsubmit=async e=>{
  e.preventDefault();$("#roundStart").disabled=true;
  try{
    await driveSaveQueue;
    const x=await localApi("/api/roundtable",{topic:$("#roundTopic").value,rules:state.rules});
    activeRoundId=x.id;$("#roundStop").disabled=false;trackedJobs.add(x.id);startJobPolling();
  }catch(err){$("#roundStatus").textContent=err.message;$("#roundStart").disabled=false}
};
function showDiscussion(result){
  const box=$("#roundResults");box.replaceChildren();
  if(!result?.turns)return;
  const heading=document.createElement("h3");heading.textContent=result.topic;box.append(heading);
  for(const turn of result.turns){
    const card=document.createElement("article");card.className="entry";
    const title=document.createElement("h3");title.textContent="Round "+turn.round+" · "+turn.role;
    const p=document.createElement("p");p.textContent=turn.text;card.append(title,p);box.append(card);
  }
}
async function pollJobs(){
  if(jobsBusy)return;jobsBusy=true;
  try{
    const {jobs}=await localApi("/api/jobs");
    let running=false,shownRound=false,shownCorpus=false;
    for(const j of jobs){
      if(["running","stopping"].includes(j.state)){running=true;trackedJobs.add(j.id)}
      const label=j.state==="error"?j.error:["running","stopping"].includes(j.state)?j.progress:
        j.kind==="corpus"?("Downloaded "+j.result.added+" new articles; "+j.result.total+" total"+
          (j.result.warnings?.length?" · Some topics could not be fetched.":"")):"Discussion saved to library.";
      if(j.kind==="corpus"&&!shownCorpus){$("#corpusStatus").textContent=label;shownCorpus=true}
      if(j.kind==="roundtable"&&!shownRound){
        const active=["running","stopping"].includes(j.state);
        activeRoundId=active?j.id:null;
        $("#roundStatus").textContent=label;$("#roundStart").disabled=active;
        $("#roundStop").disabled=!active||j.state==="stopping";
        if(active&&j.recent?.length)showDiscussion({topic:j.topic,turns:j.recent});
        if(j.state==="complete")showDiscussion(j.result);
        shownRound=true;
      }
      if(j.kind==="roundtable"&&j.state==="complete"&&(trackedJobs.has(j.id)||!firstJobsPoll)&&!handledJobs.has(j.id)){
        handledJobs.add(j.id);
        const id="roundtable-"+j.id;
        if(!state.docs.some(d=>d.id===id)){
          const text=j.result.turns.map(t=>"Round "+t.round+" · "+t.role+": "+t.text).join("\n\n");
          state.docs.unshift({id,title:"Round table · "+j.result.topic.slice(0,120),text,url:"",generated:true});
          await save();renderDocs();
        }
      }
    }
    firstJobsPoll=false;
    await updateCollection();
    if(!running&&jobsTimer){clearInterval(jobsTimer);jobsTimer=null}
  }catch(e){$("#roundStatus").textContent=e.message}
  finally{jobsBusy=false}
}
function startJobPolling(){
  if(!jobsTimer)jobsTimer=setInterval(pollJobs,4000);
  pollJobs();
}
const originalChatSubmit=$("#chatForm").onsubmit;
$("#chatForm").onsubmit=async e=>{
  e.preventDefault();
  const q=$("#prompt").value.trim();if(!q)return;
  const button=$("#chatForm .primary");button.disabled=true;
  $("#chatActivity").textContent="Working on your reply…";
  try{
    if(q.toLowerCase().startsWith("/makebot ")){
      const [name,...rest]=q.slice(9).split("|");
      if(!name.trim()||!rest.join("|").trim())throw Error("Use /makebot name | purpose");
      $("#prompt").value="";
      state.chat.push({role:"user",text:q});
      const bot=await createBot(name.trim(),rest.join("|").trim());
      state.chat.push({role:"ai",text:"Created "+bot.name+" in "+bot.folder+". Open Bot builder for the launcher."});
      await save();renderChat();
    }else await originalChatSubmit(e);
  }catch(err){$("#chatActivity").textContent=err.message;return}
  finally{button.disabled=false;if($("#chatActivity").textContent==="Working on your reply…")$("#chatActivity").textContent=""}
};
$("#prompt").addEventListener("keydown",e=>{
  if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();$("#chatForm").requestSubmit()}
});
updateCollection();updateBots();pollJobs();setInterval(pollJobs,15000);
async function showModelInfo(){
  try{
    const s=await localApi("/api/status");
    $("#baseParamCount").textContent=Math.round(Number(s.parameters)/1000000)+"M";
  }catch{}
}
showModelInfo();
