/* Review model-drafted training questions before saving them. */
let promptDrafts=[];
function renderDrafts(){
  const box=$("#promptDrafts");box.replaceChildren();
  promptDrafts.forEach((draft,i)=>{
    const card=document.createElement("article");card.className="entry prompt-draft";
    const label=document.createElement("label");label.className="check-label";
    const check=document.createElement("input");check.type="checkbox";check.checked=true;check.dataset.index=i;
    label.append(check,document.createTextNode(" Include this example"));
    const q=document.createElement("textarea");q.rows=2;q.value=draft.prompt;q.setAttribute("aria-label","Training question");
    const a=document.createElement("textarea");a.rows=5;a.value=draft.text;a.setAttribute("aria-label","Training answer");
    const source=document.createElement("a");source.href=safeUrl(draft.url);source.target="_blank";
    source.rel="noreferrer";source.textContent="Source · "+draft.title;
    card.append(label,q,a,source);box.append(card);
  });
  $("#approvePrompts").disabled=!promptDrafts.length;
}
async function showApproved(){
  try{
    const {prompts}=await localApi("/api/prompts"),box=$("#approvedPrompts");box.replaceChildren();
    for(const p of prompts){
      const card=document.createElement("article");card.className="entry";
      const title=document.createElement("h3");title.textContent=p.prompt;
      const text=document.createElement("p");text.textContent=p.text;
      const remove=document.createElement("button");remove.textContent="Remove";
      remove.onclick=async()=>{
        try{await localApi("/api/prompts/remove",{id:p.id});await showApproved()}
        catch(e){$("#promptLabStatus").textContent=e.message}
      };
      card.append(remove,title,text);box.append(card);
    }
  }catch(e){$("#promptLabStatus").textContent=e.message}
}
$("#promptLabForm").onsubmit=async e=>{
  e.preventDefault();const button=e.target.querySelector("button");button.disabled=true;
  $("#promptLabStatus").textContent="The base model is drafting questions…";
  try{
    const x=await localApi("/api/prompts/draft",{topic:$("#promptTopic").value,count:Number($("#promptCount").value)});
    promptDrafts=x.drafts.map(d=>({...d,prompt:d.prompt.replace(/^[\s?*"\[\]0-9.\-]+/,"").replace(/[?\s*"\[\]]+$/,"")+"?"}));renderDrafts();
    $("#promptLabStatus").textContent="Review the questions and source-based answers before approving.";
  }catch(err){$("#promptLabStatus").textContent=err.message}
  finally{button.disabled=false}
};
$("#approvePrompts").onclick=async()=>{
  const cards=[...document.querySelectorAll(".prompt-draft")];
  const items=cards.flatMap((card,i)=>{
    if(!card.querySelector("input").checked)return [];
    const [q,a]=card.querySelectorAll("textarea");
    return [{...promptDrafts[i],prompt:q.value,text:a.value}];
  });
  if(!items.length)return;
  try{
    const x=await localApi("/api/prompts/approve",{items});
    $("#promptLabStatus").textContent="Added "+x.added+" reviewed examples to training.";
    promptDrafts=[];renderDrafts();await showApproved();
  }catch(e){$("#promptLabStatus").textContent=e.message}
};
showApproved();
