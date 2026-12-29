/* Local assistant tools and optional browser voice input. */
const assistantCall=(action,data={})=>localApi("/api/assistant",{action,...data});
function assistantStatus(message){$("#assistantStatus").textContent=message}
function showLocalResults(results){
  const box=$("#localResults");box.replaceChildren();
  for(const item of results){
    const row=document.createElement("article");row.className="entry";
    const title=document.createElement("strong");title.textContent=item.title+" · "+item.kind;
    const text=document.createElement("p");text.textContent=item.text;row.append(title,text);box.append(row);
  }
  if(!results.length)box.textContent="No matching notes or documents.";
}
async function refreshAssistant(){
  try{
    const data=await localApi("/api/assistant");
    const prefs=$("#rememberList");prefs.replaceChildren();
    for(const text of data.preferences){
      const row=document.createElement("p");row.textContent=text+" ";
      const button=document.createElement("button");button.className="quiet";button.textContent="Forget";
      button.onclick=async()=>{try{await assistantCall("forget",{text});await refreshAssistant()}catch(e){assistantStatus(e.message)}};
      row.append(button);prefs.append(row);
    }
    if(!data.preferences.length)prefs.textContent="No saved preferences yet.";
    const list=$("#reminderList");list.replaceChildren();
    for(const r of data.reminders.filter(r=>!r.delivered).sort((a,b)=>a.due-b.due)){
      const row=document.createElement("p");row.textContent=r.text+" · "+new Date(r.due*1000).toLocaleString()+" ";
      const button=document.createElement("button");button.className="quiet";button.textContent="Cancel";
      button.onclick=async()=>{try{await assistantCall("cancel-reminder",{id:r.id});await refreshAssistant()}catch(e){assistantStatus(e.message)}};
      row.append(button);list.append(row);
    }
    if(!list.children.length)list.textContent="No upcoming reminders.";
  }catch{}
}
function bindAssistantForm(id,fn){
  $(id).onsubmit=async e=>{
    e.preventDefault();
    try{await fn();await refreshAssistant()}catch(err){assistantStatus(err.message)}
  };
}
bindAssistantForm("#calcForm",async()=>{
  const r=await assistantCall("calculate",{expression:$("#calcInput").value});assistantStatus("Result · "+r.result);
});
bindAssistantForm("#openForm",async()=>{
  const app=$("#approvedApp").value;
  if(!confirm("Open "+app+" on this computer?"))return;
  await assistantCall("open",{app,confirmed:true});assistantStatus("Opened "+app+".");
});
bindAssistantForm("#rememberForm",async()=>{
  await assistantCall("remember",{text:$("#rememberInput").value});$("#rememberForm").reset();assistantStatus("Preference saved on H:.");
});
bindAssistantForm("#noteForm",async()=>{
  await assistantCall("note",{title:$("#noteTitle").value,text:$("#noteText").value});$("#noteForm").reset();assistantStatus("Note saved on H:.");
});
bindAssistantForm("#localSearchForm",async()=>{
  const r=await assistantCall("search",{query:$("#localSearchInput").value});showLocalResults(r.results);assistantStatus("Found "+r.results.length+" matches.");
});
bindAssistantForm("#reminderForm",async()=>{
  await assistantCall("remind",{text:$("#reminderText").value,seconds:Number($("#reminderMinutes").value)*60});
  assistantStatus("Reminder saved. Keep the app open to see it on time.");
});
$("#documentImport").onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
    if(file.size>250000)throw Error("Choose a text file under 250 KB.");
    await assistantCall("import",{title:file.name,text:await file.text()});
    assistantStatus("Imported "+file.name+" to H:.");
  }catch(err){assistantStatus(err.message)}
  finally{e.target.value=""}
};
function speakLocal(text){
  if(!$("#speakReplies").checked||!("speechSynthesis" in window))return;
  const voice=speechSynthesis.getVoices().find(v=>v.localService&&v.lang.startsWith("en"));
  if(!voice){$("#voiceStatus").textContent="No local English voice is available on this browser.";return}
  speechSynthesis.cancel();
  const utterance=new SpeechSynthesisUtterance(text.slice(0,2000));utterance.voice=voice;speechSynthesis.speak(utterance);
}
$("#voiceInput").onclick=()=>{
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  const status=$("#voiceStatus");
  if(!Recognition){status.textContent="Voice input is unavailable in this browser. Try Edge or Chrome.";return}
  const recognition=new Recognition();
  if($("#onlineVoice").checked||!("processLocally" in recognition)){
    if(!confirm("This browser may send microphone audio to its speech service. Continue?"))return;
    if("processLocally" in recognition)recognition.processLocally=false;
  }else recognition.processLocally=true;
  recognition.lang="en-US";recognition.interimResults=false;recognition.maxAlternatives=1;
  recognition.onstart=()=>{status.textContent="Listening…";$("#voiceInput").disabled=true};
  recognition.onresult=e=>{
    $("#prompt").value=e.results[0][0].transcript;
    status.textContent="Voice text is ready to review and send.";$("#prompt").focus();
    if($("#voiceAutoSend").checked)$("#chatForm").requestSubmit();
  };
  recognition.onerror=e=>{status.textContent="Voice input: "+e.error+". Check microphone permission or local speech availability."};
  recognition.onend=()=>{$("#voiceInput").disabled=false};
  try{recognition.start()}catch(e){status.textContent=e.message}
};
function studyPlan(topic){
  return "Study plan for "+topic+"\nDay 1: Identify the main ideas and write questions.\nDay 2: Read an introductory reference and summarize it.\nDay 3: Practice with three examples.\nDay 4: Review mistakes and make flashcards.\nDay 5: Test yourself and review the answers.";
}
async function createStudyPlan(topic){
  const status=await localApi("/api/status");
  let text=studyPlan(topic);
  if(status.ready){
    const reply=await localApi("/api/chat",{
      question:"Create a practical five-day beginner study plan for "+topic+
        ". Give specific learning goals and exercises for each day.",
      references:[],history:[],rules:state.rules||"",live:false,toolMode:false
    });
    text=reply.answer;
  }
  await assistantCall("note",{title:"Study plan · "+topic.slice(0,90),text});
  return text;
}
bindAssistantForm("#planForm",async()=>{
  const topic=$("#planTopic").value.trim();
  if(!topic)return;
  const button=$("#planForm button");button.disabled=true;
  assistantStatus("Creating a study plan locally. Qwen may take several minutes.");
  try{await createStudyPlan(topic);$("#planForm").reset();assistantStatus("Study plan saved on H:.")}
  finally{button.disabled=false}
});
async function localCommand(q){
  q=q.trim().replace(/^please\s+/i,"").replace(/^use (?:the )?calculator to\s+/i,"");
  let m;
  if((m=q.match(/^\/(?:calc|calculate)\s+(.+)$/i))||(m=q.match(/^(?:calculate|what is)\s+([\d\s()+*\/%.-]+)\??$/i))){
    const r=await assistantCall("calculate",{expression:m[1]});return "Result: "+r.result;
  }
  if((m=q.match(/^\/remember\s+(.+)$/i))||(m=q.match(/^remember (?:that )?(.+)$/i))){
    await assistantCall("remember",{text:m[1]});await refreshAssistant();return "Saved that preference on H:.";
  }
  if(/^(?:\/preferences|what do you remember(?: about me)?\??)$/i.test(q)){
    const r=await localApi("/api/assistant");return r.preferences.length?r.preferences.join("\n"):"No saved preferences yet.";
  }
  if((m=q.match(/^\/open\s+(notepad|calculator)$/i))||(m=q.match(/^open\s+(notepad|calculator)$/i))){
    const app=m[1].toLowerCase();if(!confirm("Open "+app+" on this computer?"))return "Opening the app was cancelled.";
    await assistantCall("open",{app,confirmed:true});return "Opened "+app+".";
  }
  if((m=q.match(/^\/note\s+([^|]+)\|\s*([\s\S]+)$/i))){
    await assistantCall("note",{title:m[1].trim(),text:m[2].trim()});return "Note saved on H:.";
  }
  if((m=q.match(/^(?:make|create|save) (?:a )?note(?: that| about)?\s+(.+)$/i))){
    await assistantCall("note",{title:m[1].slice(0,80),text:m[1]});return "Note saved on H:.";
  }
  if((m=q.match(/^\/plan\s+(.+)$/i))||(m=q.match(/^(?:make|create) (?:a )?study plan (?:for|about) (.+)$/i))){
    const text=await createStudyPlan(m[1].trim());return text+"\n\nSaved on H:.";
  }
  if((m=q.match(/^\/search\s+(.+)$/i))||(m=q.match(/^search my (?:notes|documents)(?: for)?\s+(.+)$/i))||(m=q.match(/^search for (.+) in my (?:notes|documents)$/i))){
    const r=await assistantCall("search",{query:m[1]});return r.results.length?r.results.map(x=>x.title+" · "+x.kind+"\n"+x.text).join("\n\n"):"No matching local notes or documents.";
  }
  if((m=q.match(/^\/(?:remind|timer)\s+(\d+)\s*(.*)$/i))||(m=q.match(/^set (?:a )?timer (?:for )?(\d+)\s*(?:minutes?|mins?)\s*(.*)$/i))){
    const minutes=Number(m[1]);await assistantCall("remind",{seconds:minutes*60,text:m[2].trim()||"Timer finished"});
    await refreshAssistant();return "Reminder set for "+minutes+" minute(s). Keep the app open for on-time delivery.";
  }
  if((m=q.match(/^remind me (?:in|after) (\d+)\s*(?:minutes?|mins?)\s+(?:to\s+)?(.+)$/i))){
    await assistantCall("remind",{seconds:Number(m[1])*60,text:m[2]});await refreshAssistant();
    return "Reminder set for "+m[1]+" minute(s).";
  }
  if((m=q.match(/^look up (?:on )?wikipedia\s+(.+)$/i)))return {wiki:m[1]};
  if((m=q.match(/^look up (.+) on wikipedia\??$/i)))return {wiki:m[1]};
  return null;
}
async function resolveAssistantReply(answer){
  let call;
  try{
    const clean=String(answer).trim().replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/,"");
    call=JSON.parse(clean);
  }catch{return answer}
  if(!call||typeof call.argument!=="string"||call.argument.length>1200)return answer;
  const commands={calculate:"calc",search:"search",remember:"remember",open:"open",
    remind:"remind",note:"note",plan:"plan"};
  const tool=String(call.assistant_tool||"").toLowerCase(),argument=call.argument.trim();
  if(!argument||(!commands[tool]&&tool!=="wiki"))return answer;
  if(!confirm("Qwen suggests using "+tool+" with: "+argument.slice(0,200)+
      (tool==="wiki"?"\nThis sends the search to Wikipedia.":"")+"\nContinue?"))return "Tool use cancelled.";
  if(tool==="wiki"){
    const pages=await searchWikipedia(argument,5);
    return pages.length?pages.map(p=>p.title+": "+p.text+"\n"+p.url).join("\n\n"):"No Wikipedia matches.";
  }
  const result=await localCommand("/"+commands[tool]+" "+argument);
  return typeof result==="string"?result:answer;
}
const previousChatHandler=$("#chatForm").onsubmit;
$("#chatForm").onsubmit=async e=>{
  e.preventDefault();
  const q=$("#prompt").value.trim();if(!q)return;
  let result;
  const send=$("#chatForm .primary");send.disabled=true;
  try{result=await localCommand(q)}catch(err){result="Tool could not run: "+err.message}
  finally{send.disabled=false}
  if(result?.wiki){$("#prompt").value="/wiki "+result.wiki;await previousChatHandler(e)}
  else if(result!==null){
    $("#prompt").value="";state.chat.push({role:"user",text:q},{role:"ai",text:result});
    await save();renderChat();
  }else await previousChatHandler(e);
  const last=state.chat.at(-1);if(last?.role==="ai")speakLocal(last.text);
};
async function checkReminders(){
  try{
    const r=await assistantCall("check");
    for(const reminder of r.due){
      const banner=document.createElement("div");banner.className="self-banner reminder-banner";banner.setAttribute("role","alert");
      const text=document.createElement("span");text.textContent="Reminder · "+reminder.text;
      const dismiss=document.createElement("button");dismiss.className="secondary";dismiss.textContent="Dismiss";dismiss.onclick=()=>banner.remove();
      banner.append(text,dismiss);$(".workspace-body").prepend(banner);speakLocal("Reminder. "+reminder.text);
    }
    if(r.due.length)await refreshAssistant();
  }catch{}
}
refreshAssistant();checkReminders();setInterval(checkReminders,10000);
