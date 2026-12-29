/* Workspace presentation, navigation and conversation rendering. */
const studioIcons={
  mark:'<path d="M12 2.5 15 9l6.5 3-6.5 3-3 6.5L9 15l-6.5-3L9 9z"/><path d="m5 5 3 3m8 8 3 3M19 5l-3 3M8 16l-3 3"/>',
  chat:'<path d="M20 11a8 8 0 0 1-8 8H7l-4 3v-6a8 8 0 0 1-1-5 9 9 0 0 1 18 0Z"/><path d="M7 11h10M7 14h6"/>',
  book:'<path d="M12 6c-3-2-6-2-9-1v13c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v13"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 5 6 5 9s-2 6-5 9c-3-3-5-6-5-9s2-6 5-9Z"/>',
  users:'<circle cx="9" cy="8" r="3"/><path d="M3 19v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5"/>',
  repeat:'<path d="M4 9a8 8 0 0 1 14-3l2 2m0-5v5h-5M20 15a8 8 0 0 1-14 3l-2-2m0 5v-5h5"/>',
  spark:'<path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5L12 2Z"/>',
  bot:'<rect x="4" y="7" width="16" height="13" rx="4"/><path d="M12 3v4M8 13h.1m7.9 0h.1M9 17h6"/>',
  tools:'<path d="M14 6a5 5 0 0 0-6 6L3 17l4 4 5-5a5 5 0 0 0 6-6l-3 3-4-4 3-3Z"/>',
  activity:'<path d="M2 12h5l3-8 4 16 3-8h5"/>',
  boxes:'<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
  sliders:'<path d="M4 6h10m4 0h2M4 12h3m4 0h9M4 18h10m4 0h2"/><circle cx="16" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>',
  home:'<path d="m3 11 9-8 9 8M5 10v10h14V10M9 20v-7h6v7"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>',
  drive:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 14h18m-4 3h1"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  code:'<path d="m8 7-5 5 5 5m8-10 5 5-5 5m-3-13-2 16"/>',
  plan:'<rect x="4" y="4" width="16" height="17" rx="3"/><path d="M8 9h8m-8 4h8m-8 4h5"/>',
  learn:'<path d="m2 9 10-5 10 5-10 5L2 9Zm4 3v5c4 3 8 3 12 0v-5m4-3v6"/>',
  arrow:'<path d="M5 12h14m-5-5 5 5-5 5"/>'
};
function studioIcon(name){
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(studioIcons[name]||"")+"</svg>";
}
document.querySelectorAll("[data-icon]").forEach(el=>{el.innerHTML=studioIcon(el.dataset.icon)});
const sidebar=$("#sidebar"),scrim=$("#sidebarScrim"),menu=$("#menuToggle");
function closeSidebar(){sidebar.classList.remove("open");scrim.hidden=true;menu.setAttribute("aria-expanded","false")}
menu.onclick=()=>{const open=!sidebar.classList.contains("open");sidebar.classList.toggle("open",open);scrim.hidden=!open;menu.setAttribute("aria-expanded",String(open))};
scrim.onclick=closeSidebar;
document.querySelectorAll(".tab").forEach(button=>button.addEventListener("click",()=>{
  $("#currentPage").textContent=button.textContent.trim();
  document.querySelectorAll(".tab").forEach(b=>b.removeAttribute("aria-current"));
  button.setAttribute("aria-current","page");closeSidebar();
}));
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeSidebar()});
const statusNode=$("#baseStatusShort");
function syncStatus(){
  const status=statusNode.textContent.toLowerCase();
  $(".model-pill").dataset.state=status.includes("ready")?"ready":status.includes("load")?"loading":"off";
}
new MutationObserver(syncStatus).observe(statusNode,{childList:true,subtree:true,characterData:true});syncStatus();
const loadNotice=document.createElement("div");
loadNotice.className="load-notice";
loadNotice.setAttribute("role","status");
const loadMessage=document.createElement("span");
const retryLoad=document.createElement("button");
retryLoad.type="button";retryLoad.className="secondary";retryLoad.textContent="Retry loading";
loadNotice.append(loadMessage,retryLoad);
$(".chat-head").after(loadNotice);
let loadStarted=Date.now();
function syncLoadNotice(){
  const status=statusNode.textContent.toLowerCase();
  loadNotice.hidden=status==="ready";
  retryLoad.hidden=status!=="error";
  if(status==="loading"){
    const seconds=Math.floor((Date.now()-loadStarted)/1000);
    loadMessage.textContent="Loading Qwen from your drive · "+Math.floor(seconds/60)+"m "+seconds%60+"s. The first load can take several minutes.";
  }else if(status==="error"){
    loadMessage.textContent=$("#localModelHint").textContent;
  }else if(status!=="ready"){
    loadMessage.textContent="Local server unavailable. Start the app with start-local-ai.bat on H:.";
  }
}
retryLoad.onclick=async()=>{
  try{loadStarted=Date.now();await localApi("/api/load-model",{});await refreshLocalStatus()}
  catch(e){loadMessage.textContent=e.message}
};
new MutationObserver(syncLoadNotice).observe(statusNode,{childList:true,subtree:true,characterData:true});
setInterval(syncLoadNotice,1000);
setInterval(refreshLocalStatus,10000);
syncLoadNotice();
const generationNotice=document.createElement("div");
generationNotice.className="generation-notice";
generationNotice.hidden=true;
generationNotice.textContent="Generating a local reply…";
$("#chatForm").before(generationNotice);
let generationStarted=0;
function updateGenerationNotice(){
  if(!$("#chatForm .primary").disabled){
    generationNotice.hidden=true;generationStarted=0;return;
  }
  if(!generationStarted)generationStarted=Date.now();
  const seconds=Math.floor((Date.now()-generationStarted)/1000);
  generationNotice.hidden=false;
  generationNotice.textContent="Generating locally · "+Math.floor(seconds/60)+"m "+seconds%60+"s. Large replies can take several minutes on a CPU.";
}
new MutationObserver(updateGenerationNotice).observe($("#chatForm .primary"),{attributes:true,attributeFilter:["disabled"]});
setInterval(updateGenerationNotice,1000);
const welcomeCards=[
  ["code","Write a function","Turn an idea into a small function.","Write a Python function that sorts a list of names alphabetically."],
  ["learn","Explain a concept","Break down a programming idea.","Explain Python list comprehensions with a simple example."],
  ["plan","Plan a project","Map out the steps to get started.","Help me plan a simple study planner web app."],
  ["spark","Explore an example","See a concept in action.","Show a simple JavaScript example using an array and a loop."]
];
function welcomeArtwork(){
  return '<svg class="welcome-art" viewBox="0 0 128 104" fill="none" aria-hidden="true"><defs><linearGradient id="petal" x1="22" y1="16" x2="102" y2="88" gradientUnits="userSpaceOnUse"><stop stop-color="#81c8ab"/><stop offset=".52" stop-color="#34846e"/><stop offset="1" stop-color="#185b4c"/></linearGradient></defs><ellipse cx="64" cy="52" rx="55" ry="31" transform="rotate(-22 64 52)" stroke="#b9d5c5" stroke-width="1" stroke-dasharray="3 4"/><ellipse cx="64" cy="52" rx="44" ry="44" stroke="#d5e6da"/><g fill="url(#petal)" stroke="#f2faf5" stroke-width="1.2"><ellipse cx="64" cy="33" rx="10" ry="23"/><ellipse cx="64" cy="33" rx="10" ry="23" transform="rotate(60 64 52)"/><ellipse cx="64" cy="33" rx="10" ry="23" transform="rotate(120 64 52)"/><ellipse cx="64" cy="33" rx="10" ry="23" transform="rotate(180 64 52)"/><ellipse cx="64" cy="33" rx="10" ry="23" transform="rotate(240 64 52)"/><ellipse cx="64" cy="33" rx="10" ry="23" transform="rotate(300 64 52)"/></g><circle cx="64" cy="52" r="8" fill="#ff9a73" stroke="#fff3e9" stroke-width="2"/><circle cx="113" cy="31" r="4" fill="#f58d68"/><circle cx="20" cy="73" r="3" fill="#68a68e"/></svg>';
}
renderChat=function(){
  const box=$("#messages");box.replaceChildren();
  if(!state.chat.length){
    box.classList.add("is-welcome");
    const hero=document.createElement("div");hero.className="welcome";
    hero.innerHTML=welcomeArtwork()+'<p class="welcome-kicker">LOCAL AI WORKSPACE</p><h2>What are we building today?</h2><p class="welcome-copy">Ask a question, explore an idea, or start a coding project with your local model.</p>';
    const grid=document.createElement("div");grid.className="starter-grid";
    for(const [icon,title,description,prompt] of welcomeCards){
      const b=document.createElement("button");b.className="starter-card";b.type="button";
      b.innerHTML='<span class="starter-icon">'+studioIcon(icon)+'</span><span class="starter-text"><strong>'+title+'</strong><small>'+description+'</small></span><span class="starter-arrow">'+studioIcon("arrow")+'</span>';
      b.onclick=()=>{$("#prompt").value=prompt;$("#prompt").focus()};
      grid.append(b);
    }
    hero.append(grid);box.append(hero);return;
  }
  box.classList.remove("is-welcome");
  for(const message of state.chat){
    const row=document.createElement("article");row.className="message-row "+(message.role==="user"?"from-user":"from-ai");
    const avatar=document.createElement("span");avatar.className="message-avatar";
    avatar.innerHTML=message.role==="user"?"Y":studioIcon("mark");
    const content=document.createElement("div");content.className="message-content";
    const name=document.createElement("strong");name.className="message-name";name.textContent=message.role==="user"?"You":"Local AI";
    content.append(name);
    const parts=String(message.text||"").split(/```/);
    parts.forEach((part,i)=>{
      if(i%2){const pre=document.createElement("pre"),code=document.createElement("code");code.textContent=part.replace(/^\w*\n/,"");pre.append(code);content.append(pre)}
      else if(part.trim()){const p=document.createElement("p");p.textContent=part.trim();content.append(p)}
    });
    if(message.sources?.length){
      const refs=document.createElement("div");refs.className="message-refs";refs.append("References  ");
      for(const source of message.sources){const url=safeUrl(source.url);if(!url)continue;const a=document.createElement("a");a.href=url;a.textContent=source.title;a.target="_blank";a.rel="noreferrer";refs.append(a)}
      content.append(refs);
    }
    if(message.tokens?.length){const hint=document.createElement("small");hint.textContent="Tokens · "+message.tokens.join(" · ");content.append(hint)}
    row.append(avatar,content);box.append(row);
  }
  box.scrollTop=box.scrollHeight;
};
renderChat();
$("#runChecks").onclick=async()=>{
  const button=$("#runChecks"),results=$("#checkResults");
  button.disabled=true;results.replaceChildren();
  const services=[
    ["Qwen model","/api/status"],["Workspace storage","/api/workspace"],
    ["Learning mode","/api/learning"],["Self-talk","/api/selftalk"],
    ["Background jobs","/api/jobs"],["Household page","/api/volunteer"],
    ["Prompt library","/api/prompts"],["Bot builder","/api/bots"],
    ["Online collection","/api/corpus"]
  ];
  await Promise.all(services.map(async([name,path])=>{
    const row=document.createElement("div");row.className="check-result";
    row.textContent=name+" · Checking";results.append(row);
    try{
      const response=await fetch(path,{signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw Error("HTTP "+response.status);
      const data=await response.json();
      const state=path==="/api/status"?(data.ready?"Ready":data.loading?"Loading":data.error||"Unavailable"):"Responding";
      row.textContent=name+" · "+state;
      row.dataset.state=path==="/api/status"&&!data.ready?"waiting":"ok";
    }catch(e){row.textContent=name+" · "+e.message;row.dataset.state="error"}
  }));
  button.disabled=false;
};
