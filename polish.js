/* Presentation helpers for the workspace and productivity directory. */
document.querySelectorAll(".nav-fold .tab").forEach(button=>{
  button.addEventListener("click",()=>{button.closest(".nav-fold").open=true});
});
const productGrid=document.querySelector("#productivity .product-grid");
if(productGrid){
  const cards=[...productGrid.querySelectorAll(".product-tool")];
  const groups=[
    ["Planning",["Tasks","Study calendar","Project planner"]],
    ["Documents",["PDF reader","CSV chart maker","Dictionary"]],
    ["Files",["File explorer","Folder backup"]],
    ["Utilities",["Weather","Image editor","Code syntax checker","Lab tools"]]
  ];
  const workbench=document.createElement("div");workbench.className="pt-workbench";
  const directory=document.createElement("aside");directory.className="pt-directory";
  directory.setAttribute("aria-label","Productivity tools");
  const caption=document.createElement("p");caption.className="pt-directory-title";caption.textContent="Tool directory";
  const search=document.createElement("input");search.type="search";search.placeholder="Find a tool…";search.setAttribute("aria-label","Find a productivity tool");
  const list=document.createElement("div");list.className="pt-directory-list";
  const empty=document.createElement("p");empty.className="hint";empty.textContent="No matching tools.";empty.hidden=true;
  directory.append(caption,search,list,empty);
  productGrid.before(workbench);workbench.append(directory,productGrid);
  const entries=[];
  for(const [group,names] of groups){
    const section=document.createElement("div");section.className="pt-directory-group";
    const heading=document.createElement("p");heading.textContent=group;section.append(heading);
    for(const name of names){
      const card=cards.find(c=>c.querySelector("h3").textContent===name);if(!card)continue;
      const button=document.createElement("button");button.type="button";button.textContent=name;
      const index=cards.indexOf(card);card.id="product-tool-"+index;
      button.setAttribute("aria-controls",card.id);
      button.onclick=()=>window.selectProductivityTool(card);
      section.append(button);entries.push({card,button,name,section});
    }
    list.append(section);
  }
  window.selectProductivityTool=card=>{
    if(!cards.includes(card))return;
    for(const item of entries){
      const selected=item.card===card;
      item.card.hidden=!selected;item.button.setAttribute("aria-pressed",String(selected));
    }
  };
  search.oninput=()=>{
    const term=search.value.trim().toLowerCase();let matches=0;
    for(const item of entries){
      const found=item.name.toLowerCase().includes(term);item.button.hidden=!found;if(found)matches++;
    }
    for(const section of list.children)section.hidden=![...section.querySelectorAll("button")].some(b=>!b.hidden);
    empty.hidden=matches>0;
  };
  window.selectProductivityTool(cards.find(c=>c.querySelector("h3").textContent==="Tasks")||cards[0]);
}
const assistantGrid=document.querySelector("#tools .assistant-grid");
if(assistantGrid){
  const cards=[...assistantGrid.querySelectorAll(".model-card")];
  const picker=document.createElement("label");picker.className="tool-select";
  picker.append("Choose an assistant tool");
  const select=document.createElement("select");
  for(const [index,card] of cards.entries()){
    const option=document.createElement("option");option.value=index;
    option.textContent=card.querySelector("h3").textContent;select.append(option);
  }
  picker.append(select);assistantGrid.before(picker);
  assistantGrid.classList.add("single-tool-grid");
  function showAssistantTool(){cards.forEach((card,index)=>{card.hidden=index!==Number(select.value)})}
  select.onchange=showAssistantTool;showAssistantTool();
  const panel=document.querySelector("#tools");
  const extra=[...panel.querySelectorAll(":scope > .model-card")].find(c=>c.querySelector("h3")?.textContent==="Additional local tools");
  function fold(nodes,title){
    if(!nodes.length)return;
    const details=document.createElement("details");details.className="panel-fold";
    const summary=document.createElement("summary");summary.textContent=title;
    nodes[0].before(details);details.append(summary,...nodes);
  }
  if(extra)fold([extra],"Chat command reference");
  const heading=[...panel.querySelectorAll(":scope > h3")].find(h=>h.textContent==="Custom tool recipes");
  if(heading){
    const nodes=[heading];let next=heading.nextElementSibling;
    while(next){nodes.push(next);next=next.nextElementSibling}
    fold(nodes,"Custom tool recipes");
  }
}
