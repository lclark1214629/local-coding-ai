/* Explicit, bounded Qwen tool sessions. */
const agentSessionKey="local-coding-ai-agent-session";
let agentId=null,agentPoll=null,agentBusy=false,agentPolling=false;
let useBrowserAgent=false;
async function agentPost(action,data={}){
  if(useBrowserAgent)return browserAgentPost(action,data);
  try{return await localApi("/api/agent/"+action,data)}
  catch(err){
    if(/404|not found|unknown endpoint/i.test(err.message)&&["start","tool"].includes(action)){
      useBrowserAgent=true;return browserAgentPost(action,data);
    }
    throw err;
  }
}
function agentLine(message){$("#agentStatus").textContent=message}
function agentControls(busy){
  agentBusy=busy;$("#chatForm .primary").disabled=busy;
  $("#agentPanel").hidden=!busy;$("#agentStop").disabled=!busy;$("#agentStop").hidden=!busy;
  $("#agentDismiss").hidden=true;
}
function renderAgent(job){
  const log=$("#agentLog");log.replaceChildren();
  for(const entry of job.log){
    const line=document.createElement("p");
    line.textContent=entry.tool+" · "+entry.argument+" → "+entry.result;
    log.append(line);
    if(["draft_code","model_preview"].includes(entry.tool)){
      const button=document.createElement("button");button.className="quiet";button.textContent="Open workshop";
      button.onclick=()=>{
        if(entry.tool==="draft_code"&&!entry.result.startsWith("Code draft is ready"))
          showCodeDraft(entry.result,entry.argument.split("|")[0].trim(),false);
        if(entry.tool==="model_preview"){
          try{showModelPreview(JSON.parse(entry.result),false)}catch{}
        }
        selectWorkshop();
      };
      log.append(button);
    }
  }
  agentLine(job.status==="approval"?"Approval needed for the next tool.":
    "Step "+job.steps+" · "+job.status+". Qwen may take several minutes per step.");
  const pending=job.pending;
  $("#agentApproval").hidden=!pending;
  if(pending){
    $("#agentRequest").textContent="Allow "+pending.tool+" with: "+pending.argument+
      (pending.tool==="wiki"?" (sends this search to Wikipedia)":
       "");
  }
}
async function pollAgent(){
  if(!agentId||agentPolling)return;
  agentPolling=true;
  try{
    const job=agentId.startsWith("browser-")?browserAgentStatus(agentId):
      await localApi("/api/agent/status?id="+encodeURIComponent(agentId));
    renderAgent(job);
    if(["done","stopped","error"].includes(job.status)){
      clearInterval(agentPoll);agentPoll=null;
      const answer=job.answer||job.error||"Tool session ended.";
      state.chat.push({role:"ai",text:answer});await save();renderChat();speakLocal(answer);
      localStorage.removeItem(agentSessionKey);agentId=null;agentControls(false);
      $("#agentPanel").hidden=false;$("#agentDismiss").hidden=false;agentLine("Tool session "+job.status+".");
    }
  }catch(err){
    clearInterval(agentPoll);agentPoll=null;
    localStorage.removeItem(agentSessionKey);agentId=null;agentControls(false);
    assistantStatus("Tool session unavailable: "+err.message);
  }finally{agentPolling=false}
}
function watchAgent(id){
  agentId=id;localStorage.setItem(agentSessionKey,id);agentControls(true);
  clearInterval(agentPoll);agentPoll=setInterval(pollAgent,3000);pollAgent();
}
$("#agentDismiss").onclick=()=>{$("#agentPanel").hidden=true};
$("#agentStop").onclick=async()=>{
  if(!agentId)return;
  try{await agentPost("stop",{id:agentId});agentLine("Stopping after the current model operation…");await pollAgent()}
  catch(err){agentLine(err.message)}
};
for(const [selector,approved] of [["#agentAllow",true],["#agentDeny",false]]){
  $(selector).onclick=async()=>{
    if(!agentId)return;
    $("#agentApproval").hidden=true;
    try{await agentPost("approve",{id:agentId,approved});await pollAgent()}
    catch(err){agentLine(err.message)}
  };
}
const extraCommands={
  time:"time",convert:"convert",date:"date_add",stats:"text_stats",sort:"sort_lines",
  listnotes:"list_notes",reminders:"list_reminders",...extraToolCommands
};
const priorAgentSubmit=$("#chatForm").onsubmit;
$("#chatForm").onsubmit=async e=>{
  e.preventDefault();if(agentBusy)return;
  const q=$("#prompt").value.trim();if(!q)return;
  const code=q.match(/^\/code\s+(python|javascript|html|css|text)\s*\|\s*([\s\S]+)$/i)||
    q.match(/^(?:please\s+)?(?:write|create|draft)\s+(?:me\s+)?(?:a\s+)?(python|javascript|html|css)\s+(?:program|script|file|code)\s+(?:(?:that|to|for)\s+)?([\s\S]+)$/i);
  if(code){
    $("#codeLanguage").value=({python:"py",javascript:"js",html:"html",css:"css",text:"txt"})[code[1].toLowerCase()];
    $("#codeRequest").value=code[2];$("#prompt").value="";selectWorkshop();$("#codeDraftForm").requestSubmit();return;
  }
  const design=q.match(/^\/design\s+([\s\S]+)$/i)||
    q.match(/^(?:please\s+)?(?:make|create|design)\s+(?:me\s+)?(?:a\s+)?3d\s+(?:model|object|design)\s+(?:of\s+)?([\s\S]+)$/i);
  if(design){
    $("#modelRequest").value=design[1];$("#prompt").value="";selectWorkshop();$("#modelDraftForm").requestSubmit();return;
  }
  const direct=q.match(/^\/([a-z]+)(?:\s+([\s\S]*))?$/i);
  if(direct&&Object.hasOwn(extraCommands,direct[1].toLowerCase())){
    const name=extraCommands[direct[1].toLowerCase()];
    try{
      const r=await agentPost("tool",{tool:name,argument:direct[2]||""});
      $("#prompt").value="";state.chat.push({role:"user",text:q},{role:"ai",text:String(r.result)});
      await save();renderChat();speakLocal(String(r.result));
    }catch(err){assistantStatus(err.message);alert(err.message)}
    return;
  }
  const explicit=q.match(/^\/agent\s+([\s\S]+)$/i);
  if(!explicit&&(!$("#agentMode").checked||q.startsWith("/")))return priorAgentSubmit(e);
  const task=explicit?explicit[1]:q;
  // Productivity tools operate in the browser session on the loaded workspace.
  if(/\b(tasks?|calendar|schedule|projects?|dictionary|words?|pdf|csv|charts?|weather|images?|backup|syntax|file explorer|productivity)\b/i.test(task))useBrowserAgent=true;
  agentControls(true);agentLine("Starting Qwen tool session…");
  try{
    const r=await agentPost("start",{task});
    $("#prompt").value="";state.chat.push({role:"user",text:q});await save();renderChat();
    watchAgent(r.id);
  }catch(err){agentControls(false);alert(err.message)}
};
try{
  const previous=localStorage.getItem(agentSessionKey);
  if(previous&&!previous.startsWith("browser-"))watchAgent(previous);
  else if(previous)localStorage.removeItem(agentSessionKey);
}catch{}
