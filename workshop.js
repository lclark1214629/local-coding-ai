/* Editable code drafts and local, parametric 3D meshes. */
let workshopMesh=null,workshopSpec=null,viewYaw=-.65,viewPitch=.55;
let modelSaveOnDrive=false;
localApi("/api/assistant").then(s=>{modelSaveOnDrive=!!s.capabilities?.saveModels}).catch(()=>{});
const workshopShapes=["box","sphere","cylinder","cone","torus"];
const languageNames={py:"Python",js:"JavaScript",html:"HTML",css:"CSS",txt:"plain text"};
function selectWorkshop(){
  document.querySelector('.tab[data-panel="workshop"]').click();
}
function showCodeDraft(raw,language="py",navigate=true){
  const match=String(raw).match(/```[^\n]*\n([\s\S]*?)(?:```|$)/);
  const ext=({python:"py",javascript:"js",html:"html",css:"css",py:"py",js:"js",txt:"txt"})[String(language).toLowerCase()]||"py";
  $("#codeEditor").value=match?match[1].trimEnd():String(raw).trim();
  $("#codeLanguage").value=ext;$("#codeFilename").value="draft."+ext;
  $("#codeStatus").textContent="Draft ready. Review and edit before saving.";
  if(navigate)selectWorkshop();
}
$("#codeDraftForm").onsubmit=async e=>{
  e.preventDefault();
  const button=$("#codeDraftForm button"),ext=$("#codeLanguage").value,request=$("#codeRequest").value.trim();
  button.disabled=true;$("#codeStatus").textContent="Qwen is drafting locally. This may take several minutes.";
  try{
    const r=await localApi("/api/chat",{question:"Write a small, complete "+languageNames[ext]+
      " source file for this request: "+request+". Return only the source code in a code block.",
      references:[],history:[],live:false,toolMode:false,maxTokens:768});
    showCodeDraft(r.answer,ext,false);
  }catch(err){$("#codeStatus").textContent=err.message}
  finally{button.disabled=false}
};
$("#continueCode").onclick=async()=>{
  const button=$("#continueCode"),source=$("#codeEditor").value.trim();
  if(!source){$("#codeStatus").textContent="Enter or generate a draft first.";return}
  button.disabled=true;$("#codeStatus").textContent="Qwen is continuing the draft locally.";
  try{
    const r=await localApi("/api/chat",{question:"Continue this source code from where it ends. "+
      "Return only new code, without repeating existing lines. Request: "+$("#codeRequest").value.slice(0,500)+
      "\nSource so far:\n"+source.slice(-2200),references:[],history:[],live:false,toolMode:false,maxTokens:768});
    const block=String(r.answer).match(/```[^\n]*\n([\s\S]*?)```/);
    const continuation=block?block[1].trimEnd():String(r.answer).trim();
    $("#codeEditor").value=source+"\n"+continuation;
    $("#codeStatus").textContent="Continuation added. Review for repeated or incomplete lines.";
  }catch(err){$("#codeStatus").textContent=err.message}
  finally{button.disabled=false}
};
$("#saveCode").onclick=async()=>{
  try{
    const filename=$("#codeFilename").value.trim(),text=$("#codeEditor").value;
    if(!/^[\w .-]+\.(py|js|html|css|txt)$/i.test(filename)||!text.trim())
      throw Error("Enter code and a filename ending in .py, .js, .html, .css or .txt.");
    const r=await assistantCall("import",{title:filename,text});
    $("#codeStatus").textContent="Saved on H: in data/documents/"+r.imported;
  }catch(err){$("#codeStatus").textContent=err.message}
};
function validateScene(spec){
  if(!spec||!Array.isArray(spec.parts)||spec.parts.length<1||spec.parts.length>12)
    throw Error("Use 1 to 12 parts.");
  const parts=spec.parts.map(p=>{
    if(!p||!workshopShapes.includes(p.shape)||!Array.isArray(p.size)||p.size.length!==3)
      throw Error("Each part needs a shape and three dimensions.");
    const size=p.size.map(Number),position=(p.position||[0,0,0]).map(Number);
    if(position.length!==3||size.some(n=>!Number.isFinite(n)||n<=0||n>10000)||
       position.some(n=>!Number.isFinite(n)||Math.abs(n)>10000))throw Error("Invalid dimensions or position.");
    return {shape:p.shape,size,position};
  });
  return {name:String(spec.name||"Model").slice(0,80),parts};
}
function normalizeDraftScene(spec){
  if(!spec||!Array.isArray(spec.parts))throw Error("Qwen did not return a parts list.");
  const aliases={cube:"box",cuboid:"box",rectangular_prism:"box",ball:"sphere",tube:"cylinder",donut:"torus"};
  const parts=spec.parts.map(p=>{
    const shape=aliases[String(p.shape).toLowerCase()]||String(p.shape).toLowerCase();
    let size=Array.isArray(p.size)?p.size.map(Number):[];
    if(!size.length&&Number(p.radius)>0){
      const diameter=Number(p.radius)*2;size=[diameter,diameter,Number(p.height)||diameter];
    }
    if(size.length===1)size=[size[0],size[0],size[0]];
    if(size.length===2)size=[size[0],size[1],size[1]];
    const position=Array.isArray(p.position)?p.position.slice(0,3).map(Number):[0,0,0];
    while(position.length<3)position.push(0);
    return {shape,size,position};
  });
  return validateScene({name:spec.name||"Model",parts});
}
function simpleShapeDesign(request){
  const m=request.trim().match(/^(?:a |an )?(\d+(?:\.\d+)?)\s*mm\s+(cube|box|sphere|ball|cylinder|cone|torus)$/i);
  if(!m)return null;
  const n=Number(m[1]),shape=({cube:"box",ball:"sphere"})[m[2].toLowerCase()]||m[2].toLowerCase();
  return validateScene({name:m[1]+"mm "+m[2],parts:[{shape,size:[n,n,n],position:[0,0,0]}]});
}
function createMesh(spec){
  const vertices=[],faces=[];
  for(const part of spec.parts){
    const base=vertices.length,[sx,sy,sz]=part.size,[px,py,pz]=part.position;
    const vertex=(x,y,z)=>{vertices.push([px+x*sx,py+y*sy,pz+z*sz]);return vertices.length-1};
    const face=(a,b,c)=>faces.push([a,b,c]);
    if(part.shape==="box"){
      for(const z of [-.5,.5])for(const y of [-.5,.5])for(const x of [-.5,.5])vertex(x,y,z);
      for(const [a,b,c,d] of [[0,2,3,1],[4,5,7,6],[0,1,5,4],[2,6,7,3],[0,4,6,2],[1,3,7,5]]){
        face(base+a,base+b,base+c);face(base+a,base+c,base+d);
      }
    }else if(part.shape==="cylinder"||part.shape==="cone"){
      const n=24;
      for(let i=0;i<n;i++){const t=i*2*Math.PI/n;vertex(.5*Math.cos(t),.5*Math.sin(t),-.5)}
      const bottom=vertex(0,0,-.5);
      if(part.shape==="cone"){
        const top=vertex(0,0,.5);
        for(let i=0;i<n;i++){const j=(i+1)%n;face(base+i,base+j,top);face(bottom,base+j,base+i)}
      }else{
        const topStart=vertices.length;
        for(let i=0;i<n;i++){const t=i*2*Math.PI/n;vertex(.5*Math.cos(t),.5*Math.sin(t),.5)}
        const top=vertex(0,0,.5);
        for(let i=0;i<n;i++){const j=(i+1)%n;
          face(base+i,base+j,topStart+j);face(base+i,topStart+j,topStart+i);
          face(bottom,base+j,base+i);face(top,topStart+i,topStart+j);
        }
      }
    }else{
      const nu=24,nv=part.shape==="sphere"?12:16;
      for(let i=0;i<nu;i++)for(let j=0;j<=nv;j++){
        const u=i*2*Math.PI/nu;
        if(part.shape==="sphere"){
          const v=-Math.PI/2+j*Math.PI/nv;
          vertex(.5*Math.cos(v)*Math.cos(u),.5*Math.cos(v)*Math.sin(u),.5*Math.sin(v));
        }else{
          const v=j*2*Math.PI/nv,r=.35+.15*Math.cos(v);
          vertex(r*Math.cos(u),r*Math.sin(u),.5*Math.sin(v));
        }
      }
      const at=(i,j)=>base+(i%nu)*(nv+1)+j;
      for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){
        const a=at(i,j),b=at(i+1,j),c=at(i+1,j+1),d=at(i,j+1);
        if(part.shape!=="sphere"||j>0)face(a,b,c);
        if(part.shape!=="sphere"||j<nv-1)face(a,c,d);
      }
    }
  }
  return {vertices,faces};
}
function faceNormal(a,b,c){
  const u=b.map((v,i)=>v-a[i]),v=c.map((x,i)=>x-a[i]);
  const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  const length=Math.hypot(...n);return length?n.map(x=>x/length):[0,0,0];
}
function drawWorkshop(){
  const canvas=$("#modelCanvas"),ctx=canvas.getContext("2d"),w=canvas.width,h=canvas.height;
  ctx.fillStyle="#152b30";ctx.fillRect(0,0,w,h);
  if(!workshopMesh)return;
  const vs=workshopMesh.vertices;
  const center=[0,1,2].map(i=>(Math.min(...vs.map(v=>v[i]))+Math.max(...vs.map(v=>v[i])))/2);
  const radius=Math.max(...vs.map(v=>Math.hypot(...v.map((n,i)=>n-center[i]))),.01);
  const scale=Math.min(w,h)*.38/radius,cy=Math.cos(viewYaw),sy=Math.sin(viewYaw),
    cp=Math.cos(viewPitch),sp=Math.sin(viewPitch);
  const projected=vs.map(v=>{
    const [x,y,z]=v.map((n,i)=>n-center[i]),a=cy*x-sy*y,b=sy*x+cy*y;
    return [w/2+a*scale,h/2-(cp*z-sp*b)*scale,sp*z+cp*b];
  });
  const sorted=workshopMesh.faces.map(f=>({f,z:f.reduce((s,i)=>s+projected[i][2],0)/3})).sort((a,b)=>a.z-b.z);
  for(const {f} of sorted){
    const p=f.map(i=>projected[i]),n=faceNormal(p[0],p[1],p[2]);
    const light=Math.max(.18,Math.min(1,.55+Math.abs(n[2])*.4));
    ctx.fillStyle="rgb("+[95,183,151].map(c=>Math.round(c*light)).join(",")+")";
    ctx.beginPath();ctx.moveTo(p[0][0],p[0][1]);ctx.lineTo(p[1][0],p[1][1]);ctx.lineTo(p[2][0],p[2][1]);ctx.closePath();ctx.fill();
  }
}
function showModelPreview(spec,navigate=true){
  const clean=validateScene(spec);workshopSpec=clean;workshopMesh=createMesh(clean);
  $("#modelEditor").value=JSON.stringify(clean,null,2);
  $("#modelStatus").textContent=clean.parts.length+" part(s) · "+workshopMesh.faces.length+" triangles.";
  drawWorkshop();if(navigate)selectWorkshop();
}
$("#updateModel").onclick=()=>{
  try{showModelPreview(JSON.parse($("#modelEditor").value),false)}
  catch(err){$("#modelStatus").textContent=err.message}
};
$("#modelPreset").onclick=()=>{
  try{
    const spec=validateScene(JSON.parse($("#modelEditor").value));
    if(spec.parts.length>=12)throw Error("A design can contain up to 12 parts.");
    const edge=Math.max(...spec.parts.map(p=>p.position[0]+p.size[0]/2));
    spec.parts.push({shape:$("#modelShape").value,size:[20,20,20],position:[edge+12,0,0]});
    showModelPreview(spec,false);
  }catch(err){$("#modelStatus").textContent=err.message}
};
$("#modelDraftForm").onsubmit=async e=>{
  e.preventDefault();const button=$("#modelDraftForm button");button.disabled=true;
  $("#modelStatus").textContent="Qwen is designing locally. This may take several minutes.";
  try{
    const request=$("#modelRequest").value.trim(),simple=simpleShapeDesign(request);
    if(simple){showModelPreview(simple,false);return}
    const r=await localApi("/api/chat",{question:'Create a simple 3D design for: '+request+
      '. Return only JSON like {"name":"Object","parts":[{"shape":"box","size":[20,20,20],"position":[0,0,0]}]}. '+
      "Shapes are box, sphere, cylinder, cone, torus. Each size and position must have three numbers. "+
      "Dimensions are in millimeters. Include only requested parts, at most 12.",
      references:[],history:[],live:false,toolMode:false,maxTokens:512});
    const start=r.answer.indexOf("{"),end=r.answer.lastIndexOf("}");
    if(start<0||end<start)throw Error("Qwen did not return a design. Edit the JSON below or try again.");
    showModelPreview(normalizeDraftScene(JSON.parse(r.answer.slice(start,end+1))),false);
  }catch(err){$("#modelStatus").textContent=err.message}
  finally{button.disabled=false}
};
function exportMesh(format){
  if(!workshopMesh)throw Error("Update the preview first.");
  const {vertices,faces}=workshopMesh;
  if(format==="obj")return "# Local Coding AI · millimeters\n"+
    vertices.map(v=>"v "+v.join(" ")).join("\n")+"\n"+
    faces.map(f=>"f "+f.map(i=>i+1).join(" ")).join("\n")+"\n";
  let out="solid local_model\n";
  for(const f of faces){
    const [a,b,c]=f.map(i=>vertices[i]),n=faceNormal(a,b,c);
    out+=" facet normal "+n.join(" ")+"\n  outer loop\n"+
      [a,b,c].map(v=>"   vertex "+v.join(" ")).join("\n")+"\n  endloop\n endfacet\n";
  }
  return out+"endsolid local_model\n";
}
async function saveMesh(format){
  try{
    const name=(workshopSpec?.name||"model").replace(/[^a-z0-9_-]+/gi,"-").slice(0,60)||"model";
    if(modelSaveOnDrive){
      const r=await assistantCall("save-model",{filename:name+"."+format,content:exportMesh(format)});
      $("#modelStatus").textContent="Saved on H: in "+r.saved;return;
    }
    if(!("showSaveFilePicker" in window))throw Error("Use a browser with Save As support to choose your H: drive.");
    const handle=await window.showSaveFilePicker({suggestedName:name+"."+format,
      types:[{description:format.toUpperCase()+" model",accept:{"text/plain":["."+format]}}]});
    const stream=await handle.createWritable();await stream.write(exportMesh(format));await stream.close();
    $("#modelStatus").textContent="Model saved. Choose H: in Save As to keep it on the drive.";
  }catch(err){if(err.name!=="AbortError")$("#modelStatus").textContent=err.message}
}
$("#saveObj").onclick=()=>saveMesh("obj");$("#saveStl").onclick=()=>saveMesh("stl");
let dragPoint=null;
$("#modelCanvas").onpointerdown=e=>{dragPoint=[e.clientX,e.clientY];e.target.setPointerCapture(e.pointerId)};
$("#modelCanvas").onpointermove=e=>{
  if(!dragPoint)return;
  viewYaw+=(e.clientX-dragPoint[0])*.012;viewPitch+=(e.clientY-dragPoint[1])*.012;
  dragPoint=[e.clientX,e.clientY];drawWorkshop();
};
$("#modelCanvas").onpointerup=$("#modelCanvas").onpointercancel=()=>{dragPoint=null};
try{showModelPreview(JSON.parse($("#modelEditor").value),false)}catch{}
