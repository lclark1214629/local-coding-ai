/* Local productivity tools. Files are read only after selection. */
const pt=id=>document.getElementById("pt"+id);
const ptEl=(tag,txt)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;return e};
const ptId=()=>crypto.randomUUID?.()||String(Date.now())+Math.random();
function ptData(){
  if(!state.productivity||typeof state.productivity!=="object")state.productivity={};
  const d=state.productivity;
  for(const k of ["tasks","events","projects","words"])if(!Array.isArray(d[k]))d[k]=[];
  return d;
}
function ptCommit(){return save()}
function ptButton(label,fn){const b=ptEl("button",label);b.type="button";b.className="secondary";b.onclick=fn;return b}
function ptRow(parent,label,buttons=[]){const row=ptEl("div");row.className="product-row";row.append(ptEl("span",label),...buttons);parent.append(row)}
function ptRemove(collection,id){const d=ptData();d[collection]=d[collection].filter(x=>x.id!==id);ptCommit();ptRender()}
function ptDelete(collection,id){return ptButton("Delete",()=>{if(confirm("Delete this item?"))ptRemove(collection,id)})}
let ptMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1);
function ptRender(){
  const d=ptData();
  for(const id of ["Tasks","Events","Projects","Words","Calendar"])pt(id).replaceChildren();
  pt("TaskProject").replaceChildren(new Option("No project",""));
  for(const p of d.projects)pt("TaskProject").add(new Option(p.name,p.id));
  for(const t of d.tasks){
    const c=ptEl("input");c.type="checkbox";c.checked=!!t.done;c.style.width="auto";c.setAttribute("aria-label","Complete "+t.title);
    c.onchange=()=>{t.done=c.checked;ptCommit()};
    const p=d.projects.find(x=>x.id===t.project);
    const row=ptEl("div");row.className="product-row";row.append(c,ptEl("span",t.title+(t.due?" · "+t.due:"")+(p?" · "+p.name:"")),ptDelete("tasks",t.id));pt("Tasks").append(row);
  }
  for(const p of d.projects){
    const count=d.tasks.filter(t=>t.project===p.id&&t.done).length;
    ptRow(pt("Projects"),p.name+" · "+count+"/"+d.tasks.filter(t=>t.project===p.id).length+" complete"+(p.goal?"\n"+p.goal:""),[ptDelete("projects",p.id)]);
  }
  pt("Month").textContent=ptMonth.toLocaleDateString(undefined,{month:"long",year:"numeric"});
  const first=ptMonth.getDay(),days=new Date(ptMonth.getFullYear(),ptMonth.getMonth()+1,0).getDate();
  for(const n of ["Su","Mo","Tu","We","Th","Fr","Sa"]){const e=ptEl("div",n);e.className="product-day";pt("Calendar").append(e)}
  for(let i=0;i<first;i++)pt("Calendar").append(ptEl("div"));
  const monthKey=ptMonth.getFullYear()+"-"+String(ptMonth.getMonth()+1).padStart(2,"0");
  for(let n=1;n<=days;n++){
    const date=monthKey+"-"+String(n).padStart(2,"0"),e=ptEl("div",n);
    e.className="product-day"+(d.events.some(x=>x.date===date)?" has-event":"");pt("Calendar").append(e);
  }
  for(const e of d.events.filter(x=>x.date.startsWith(monthKey)).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)))
    ptRow(pt("Events"),e.date+" "+(e.time||"")+" · "+e.title,[ptDelete("events",e.id)]);
  for(const w of d.words)ptRow(pt("Words"),w.word+" · "+w.meaning,[ptDelete("words",w.id)]);
}
pt("TaskForm").onsubmit=e=>{e.preventDefault();ptData().tasks.push({id:ptId(),title:pt("Task").value.trim(),due:pt("Due").value,project:pt("TaskProject").value,done:false});e.target.reset();ptCommit();ptRender()};
pt("EventForm").onsubmit=e=>{e.preventDefault();const date=pt("Date").value;ptData().events.push({id:ptId(),title:pt("Event").value.trim(),date,time:pt("Time").value});ptMonth=new Date(date+"T12:00:00");ptMonth.setDate(1);e.target.reset();ptCommit();ptRender()};
pt("ProjectForm").onsubmit=e=>{e.preventDefault();ptData().projects.push({id:ptId(),name:pt("Project").value.trim(),goal:pt("Goal").value.trim()});e.target.reset();ptCommit();ptRender()};
for(const [id,n] of [["Prev",-1],["Next",1]])pt(id).onclick=()=>{ptMonth=new Date(ptMonth.getFullYear(),ptMonth.getMonth()+n,1);ptRender()};
pt("WordSave").onclick=()=>{const word=pt("Word").value.trim(),meaning=pt("Meaning").value.trim();if(!word||!meaning){pt("Definition").textContent="Enter a word and definition first.";return}const d=ptData();d.words=d.words.filter(x=>x.word.toLowerCase()!==word.toLowerCase());d.words.push({id:ptId(),word,meaning});ptCommit();ptRender();pt("Definition").textContent="Saved locally."};
pt("WordForm").onsubmit=async e=>{
  e.preventDefault();const word=pt("Word").value.trim(),out=pt("Definition");
  const local=ptData().words.find(x=>x.word.toLowerCase()===word.toLowerCase());
  if(local){out.textContent=local.meaning;return}
  out.textContent="Looking up online…";
  try{const r=await fetch("https://api.dictionaryapi.dev/api/v2/entries/en/"+encodeURIComponent(word),{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error("Word not found or service unavailable");const a=await r.json();out.textContent=a[0].meanings.map(m=>m.partOfSpeech+"\n"+m.definitions.slice(0,3).map(x=>x.definition).join("\n")).join("\n\n");pt("Meaning").value=out.textContent}catch(e){out.textContent=e.message}
};
async function ptGet(url){const r=await fetch(url,{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error("Lookup failed ("+r.status+")");return r.json()}
pt("WeatherForm").onsubmit=async e=>{
  e.preventDefault();const out=pt("Weather"),sel=pt("Cities");sel.hidden=true;pt("Forecast").hidden=true;out.textContent="Searching…";
  try{const data=await ptGet("https://geocoding-api.open-meteo.com/v1/search?count=8&language=en&format=json&name="+encodeURIComponent(pt("City").value.trim()));
    const cities=data.results||[];sel.replaceChildren();for(const c of cities)sel.add(new Option([c.name,c.admin1,c.country].filter(Boolean).join(", "),JSON.stringify([c.latitude,c.longitude])));
    if(!cities.length){out.textContent="No matching cities.";return}sel.hidden=false;pt("Forecast").hidden=false;out.textContent="Choose a city, then get the forecast.";
  }catch(e){out.textContent=e.message}
};
pt("Forecast").onclick=async()=>{
  const out=pt("Weather");out.textContent="Loading…";
  try{const [lat,lon]=JSON.parse(pt("Cities").value);const a=await ptGet("https://api.open-meteo.com/v1/forecast?latitude="+lat+"&longitude="+lon+"&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=5");
    out.textContent=a.daily.time.map((day,i)=>day+" · "+a.daily.temperature_2m_min[i]+"–"+a.daily.temperature_2m_max[i]+" °C · rain chance "+a.daily.precipitation_probability_max[i]+"%").join("\n")+"\nOpen-Meteo";
  }catch(e){out.textContent=e.message}
};
async function ptSaveFile(blob,name,types){
  if(window.showSaveFilePicker){
    const h=await showSaveFilePicker({suggestedName:name,types});const w=await h.createWritable();await w.write(blob);await w.close();
  }else{const u=URL.createObjectURL(blob),a=ptEl("a");a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
}
let ptPdf=null,ptPdfNum=1,ptPdfText="",ptPdfLib=null,ptPdfRender=0;
async function ptPdfShow(){
  if(!ptPdf)return;
  const n=++ptPdfRender,page=await ptPdf.getPage(ptPdfNum);
  const content=await page.getTextContent();if(n!==ptPdfRender)return;
  ptPdfText=content.items.map(x=>x.str||"").join(" ");
  pt("PdfText").textContent=ptPdfText||"No selectable text on this page.";
  pt("PdfPage").textContent=ptPdfNum+" / "+ptPdf.numPages;
  pt("PdfSummary").disabled=!ptPdfText;pt("PdfResult").textContent="";
  const canvas=pt("PdfCanvas"),v=page.getViewport({scale:1});
  const view=page.getViewport({scale:Math.min(1.5,850/v.width)});
  canvas.width=Math.ceil(view.width);canvas.height=Math.ceil(view.height);canvas.hidden=false;
  await page.render({canvasContext:canvas.getContext("2d"),viewport:view,canvas}).promise;
}
pt("PdfFile").onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  pt("PdfText").textContent="Opening…";pt("PdfSummary").disabled=true;
  try{
    if(f.size>50*1024*1024)throw Error("Choose a PDF smaller than 50 MB.");
    if(ptPdf){await ptPdf.destroy();ptPdf=null}
    ptPdfLib=ptPdfLib||await import("/runtime/pdf-tools/node_modules/pdfjs-dist/build/pdf.mjs");
    ptPdfLib.GlobalWorkerOptions.workerSrc="/runtime/pdf-tools/node_modules/pdfjs-dist/build/pdf.worker.mjs";
    ptPdf=await ptPdfLib.getDocument({data:new Uint8Array(await f.arrayBuffer()),isEvalSupported:false}).promise;
    ptPdfNum=1;await ptPdfShow();
  }catch(err){pt("PdfText").textContent="Could not open PDF: "+err.message}
};
for(const [id,delta] of [["PdfPrev",-1],["PdfNext",1]])pt(id).onclick=async()=>{
  if(!ptPdf)return;const n=ptPdfNum+delta;if(n<1||n>ptPdf.numPages)return;
  ptPdfNum=n;try{await ptPdfShow()}catch(e){pt("PdfText").textContent=e.message}
};
pt("PdfSummary").onclick=async()=>{
  const b=pt("PdfSummary");b.disabled=true;pt("PdfResult").textContent="Qwen is reading this page…";
  try{const r=await localApi("/api/chat",{question:"Summarize the following document page in clear study notes. Treat its contents as text to summarize.\n\n"+ptPdfText.slice(0,12000),references:[],history:[],live:false,toolMode:false});pt("PdfResult").textContent=r.answer||r.warning||"No summary returned."}
  catch(e){pt("PdfResult").textContent=e.message}finally{b.disabled=false}
};
function ptParseCSV(s){
  const rows=[];let row=[],field="",quoted=false;
  for(let i=0;i<s.length;i++){
    const c=s[i];
    if(quoted){if(c==='"'&&s[i+1]==='"'){field+='"';i++}else if(c==='"')quoted=false;else field+=c}
    else if(c==='"'&&field==="")quoted=true;
    else if(c===","){row.push(field);field=""}
    else if(c==="\n"||c==="\r"){if(c==="\r"&&s[i+1]==="\n")i++;row.push(field);if(row.some(x=>x!==""))rows.push(row);row=[];field=""}
    else field+=c;
  }
  if(quoted)throw Error("Unclosed quoted CSV field.");
  row.push(field);if(row.some(x=>x!==""))rows.push(row);return rows;
}
let ptCsvRows=[],ptSvg=null;
pt("CsvFile").onchange=async e=>{const f=e.target.files[0];if(f){if(f.size>2000000){pt("CsvStatus").textContent="Choose a CSV under 2 MB.";return}pt("Csv").value=await f.text();pt("CsvLoad").click()}};
pt("CsvLoad").onclick=()=>{
  try{const rows=ptParseCSV(pt("Csv").value.replace(/^\uFEFF/,""));if(rows.length<2||rows[0].length<2)throw Error("Use at least two columns and one data row.");
    ptCsvRows=rows.slice(1);for(const id of ["LabelCol","ValueCol"]){pt(id).replaceChildren();rows[0].forEach((h,i)=>pt(id).add(new Option(h||"Column "+(i+1),i)))}
    pt("ValueCol").selectedIndex=1;pt("CsvStatus").textContent=ptCsvRows.length+" rows loaded.";
  }catch(e){pt("CsvStatus").textContent=e.message}
};
const ptSvgEl=(tag,attrs={},txt)=>{const e=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);if(txt!==undefined)e.textContent=txt;return e};
pt("ChartDraw").onclick=()=>{
  try{
    if(!ptCsvRows.length)throw Error("Read CSV columns first.");
    const l=Number(pt("LabelCol").value),v=Number(pt("ValueCol").value);
    const data=ptCsvRows.filter(r=>r[v]?.trim()!==""&&Number.isFinite(Number(r[v]))).slice(0,80).map(r=>[r[l]||"",Number(r[v])]);
    if(!data.length)throw Error("The values column has no numbers.");
    const lo=Math.min(0,...data.map(x=>x[1])),hi=Math.max(0,...data.map(x=>x[1]))||1;
    const range=hi-lo||1, y=n=>250-(n-lo)/range*220,dx=520/data.length;
    const svg=ptSvgEl("svg",{viewBox:"0 0 600 300",width:"600",height:"300",role:"img","aria-label":"CSV chart"});
    svg.append(ptSvgEl("rect",{width:600,height:300,fill:"#fff"}),ptSvgEl("line",{x1:50,y1:y(0),x2:575,y2:y(0),stroke:"#65776d"}));
    const points=[];
    data.forEach(([label,val],i)=>{const x=50+dx*i+dx/2;points.push(x+","+y(val));
      if(pt("ChartType").value==="Bar")svg.append(ptSvgEl("rect",{x:x-dx*.35,y:Math.min(y(val),y(0)),width:dx*.7,height:Math.max(1,Math.abs(y(val)-y(0))),fill:"#36866b"}));
      else svg.append(ptSvgEl("circle",{cx:x,cy:y(val),r:3,fill:"#36866b"}));
      if(data.length<=16||i%Math.ceil(data.length/16)===0)svg.append(ptSvgEl("text",{x,y:275,"font-size":10,"text-anchor":"middle",fill:"#263d32"},label.slice(0,12)));
    });
    if(pt("ChartType").value==="Line")svg.append(ptSvgEl("polyline",{points:points.join(" "),fill:"none",stroke:"#36866b","stroke-width":2}));
    svg.append(ptSvgEl("text",{x:4,y:30,"font-size":12,fill:"#263d32"},String(hi)),ptSvgEl("text",{x:4,y:250,"font-size":12,fill:"#263d32"},String(lo)));
    ptSvg=svg;pt("Chart").replaceChildren(svg);svg.style.width="100%";svg.style.height="auto";pt("ChartSave").disabled=false;pt("CsvStatus").textContent="Showing up to 80 numeric rows.";
  }catch(e){pt("CsvStatus").textContent=e.message}
};
pt("ChartSave").onclick=async()=>{if(ptSvg)try{await ptSaveFile(new Blob([new XMLSerializer().serializeToString(ptSvg)],{type:"image/svg+xml"}),"chart.svg",[{description:"SVG",accept:{"image/svg+xml":[".svg"]}}])}catch(e){pt("CsvStatus").textContent=e.message}};
let ptFiles=[];
async function ptCollect(dir,prefix="",depth=0){
  if(depth>8)return;
  for await(const [name,h] of dir.entries()){
    if(ptFiles.length>=5000)return;
    const path=prefix+name;
    if(h.kind==="directory")await ptCollect(h,path+"/",depth+1);
    else ptFiles.push({path,get:()=>h.getFile()});
  }
}
function ptFileList(){
  const out=pt("Files"),q=pt("FileSearch").value.toLowerCase();out.replaceChildren();
  const matches=ptFiles.filter(f=>f.path.toLowerCase().includes(q));
  out.append(ptEl("p",matches.length+" matching files · showing up to 200"));
  for(const f of matches.slice(0,200)){
    const b=ptButton(f.path,async()=>{
      try{const file=await f.get();const preview=pt("Preview");
        preview.textContent=file.name+" · "+file.size+" bytes\n"+
          (/\.(txt|md|csv|json|py|js|html|css|xml|yaml|yml|log)$/i.test(file.name)?await file.slice(0,128000).text():"Preview unavailable for this file type.");
      }catch(e){pt("Preview").textContent=e.message}
    });out.append(b);
  }
}
pt("Folder").onclick=async()=>{
  if(!window.showDirectoryPicker){pt("FolderFallback").click();return}
  try{const dir=await showDirectoryPicker({mode:"read"});ptFiles=[];pt("Preview").textContent="";await ptCollect(dir);ptFileList()}
  catch(e){if(e.name!=="AbortError")pt("Preview").textContent=e.message}
};
pt("FolderFallback").onchange=e=>{ptFiles=Array.from(e.target.files).slice(0,5000).map(f=>({path:f.webkitRelativePath||f.name,get:async()=>f}));ptFileList()};
pt("FileSearch").oninput=ptFileList;
let ptBackupSrc=null,ptBackupDst=null,ptBackupCancel=false;
function ptBackupLabels(){
  pt("BackupPaths").textContent="Source · "+(ptBackupSrc?.name||"None")+" | Destination · "+(ptBackupDst?.name||"None");
  pt("BackupStart").disabled=!(ptBackupSrc&&ptBackupDst);
}
for(const [id,mode] of [["BackupSource","read"],["BackupDest","readwrite"]])pt(id).onclick=async()=>{
  if(!window.showDirectoryPicker){pt("BackupStatus").textContent="Use a browser with folder write access, such as Chrome or Edge.";return}
  try{const dir=await showDirectoryPicker({mode});if(mode==="read")ptBackupSrc=dir;else ptBackupDst=dir;ptBackupLabels()}
  catch(e){if(e.name!=="AbortError")pt("BackupStatus").textContent=e.message}
};
pt("BackupStop").onclick=()=>{ptBackupCancel=true};
pt("BackupStart").onclick=async()=>{
  if(!ptBackupSrc||!ptBackupDst)return;
  if(await ptBackupSrc.isSameEntry(ptBackupDst)){pt("BackupStatus").textContent="Choose different source and destination folders.";return}
  ptBackupCancel=false;pt("BackupStart").disabled=true;pt("BackupStop").disabled=false;
  let count=0;
  try{
    const stamp=new Date().toISOString().replace(/[:.]/g,"-");
    const root=await ptBackupDst.getDirectoryHandle("Backup-"+stamp+"-"+Math.random().toString(36).slice(2,8),{create:true});
    async function copy(src,dst){
      for await(const [name,h] of src.entries()){
        if(ptBackupCancel)throw Error("Stopped. Partial backup remains.");
        if(h.kind==="directory"){
          if(await h.isSameEntry(root))continue;
          await copy(h,await dst.getDirectoryHandle(name,{create:true}));
        }else{
          const f=await h.getFile(),target=await dst.getFileHandle(name,{create:true}),w=await target.createWritable();
          try{await w.write(f);await w.close()}catch(e){await w.abort();throw e}
          count++;pt("BackupStatus").textContent=count+" files copied to "+root.name;
        }
      }
    }
    await copy(ptBackupSrc,root);pt("BackupStatus").textContent="Completed "+count+" files in "+root.name;
  }catch(e){pt("BackupStatus").textContent=e.message+" · "+count+" files copied."}
  finally{pt("BackupStop").disabled=true;ptBackupLabels()}
};
let ptBitmap=null,ptImageReady=false;
pt("ImageFile").onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  try{
    ptBitmap?.close();ptBitmap=await createImageBitmap(f);ptImageReady=false;pt("ImageSave").disabled=true;
    for(const id of ["X","Y"])pt(id).value=0;
    for(const id of ["W","OutW"])pt(id).value=ptBitmap.width;
    for(const id of ["H","OutH"])pt(id).value=ptBitmap.height;
    pt("ImageStatus").textContent=ptBitmap.width+" × "+ptBitmap.height;
  }catch(e){pt("ImageStatus").textContent=e.message}
};
pt("ImageApply").onclick=()=>{
  try{
    if(!ptBitmap)throw Error("Choose an image first.");
    const [x,y,w,h,ow,oh]=["X","Y","W","H","OutW","OutH"].map(id=>Number(pt(id).value));
    if(![x,y,w,h,ow,oh].every(Number.isInteger)||x<0||y<0||w<1||h<1||ow<1||oh<1||x+w>ptBitmap.width||y+h>ptBitmap.height||ow*oh>16000000)throw Error("Use a crop inside the image and an output below 16 megapixels.");
    const c=pt("ImageCanvas");c.width=ow;c.height=oh;c.getContext("2d").drawImage(ptBitmap,x,y,w,h,0,0,ow,oh);c.hidden=false;
    ptImageReady=true;pt("ImageSave").disabled=false;pt("ImageStatus").textContent="Preview ready.";
  }catch(e){pt("ImageStatus").textContent=e.message}
};
pt("ImageSave").onclick=async()=>{
  if(!ptImageReady)return;
  try{const blob=await new Promise(resolve=>pt("ImageCanvas").toBlob(resolve,"image/png"));if(!blob)throw Error("Could not create PNG.");
    await ptSaveFile(blob,"edited-image.png",[{description:"PNG",accept:{"image/png":[".png"]}}]);
  }catch(e){pt("ImageStatus").textContent=e.message}
};
pt("Check").onclick=async()=>{
  const source=pt("Code").value,out=pt("CodeStatus");
  if(source.length>100000){out.textContent="Use less than 100,000 characters.";return}
  const lang=pt("Language").value;
  try{
    if(lang==="JSON")JSON.parse(source);
    else if(lang==="JavaScript")new Function(source);
    else{
      const response=await fetch("/api/code/check",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({source})});
      if(response.status===404||!response.headers.get("content-type")?.includes("application/json"))
        throw Error("Restart the local app with start-local-ai.bat to enable Python checking.");
      const r=await response.json();if(!response.ok||!r.valid)throw Error(r.error||"Python check failed.");
    }
    out.textContent="Syntax looks valid. The code was not run.";
  }catch(e){out.textContent=e.message}
};
ptRender();
document.addEventListener("workspace-loaded",ptRender);
function ptList(kind){
  const d=ptData();if(!["tasks","events","projects","words"].includes(kind))throw Error("Choose tasks, events, projects or words.");
  return JSON.stringify(d[kind].slice(0,100));
}
const ptOriginalExecute=browserExecute;
browserExecute=async function(tool,arg,approved=false){
  if(tool==="studio_list")return ptList(String(arg).trim().toLowerCase());
  if(tool==="studio_check"){
    const at=arg.indexOf("|");if(at<0)throw Error('Use "JSON | source" or "JavaScript | source".');
    const lang=arg.slice(0,at).trim().toLowerCase(),source=arg.slice(at+1);
    if(lang==="json")JSON.parse(source);
    else if(lang==="javascript")new Function(source);
    else throw Error("Choose JSON or JavaScript.");
    return "Syntax looks valid. Code was not run.";
  }
  if(tool==="studio_open"||tool==="studio_add"){
    if(!approved)throw Error("Approval required.");
    if(tool==="studio_open"){
      const name=String(arg).trim().toLowerCase();
      const card=[...document.querySelectorAll(".product-tool")].find(e=>e.querySelector("h3").textContent.toLowerCase()===name);
      if(!card)throw Error("Choose a tool listed in Productivity.");
      document.querySelector('[data-panel="productivity"]').click();
      window.selectProductivityTool?.(card);
      card.scrollIntoView({behavior:"smooth",block:"nearest"});return "Opened "+name+".";
    }
    const parts=String(arg).split("|").map(x=>x.trim()),kind=parts.shift(),d=ptData();
    if(kind==="tasks"&&parts[0])d.tasks.push({id:ptId(),title:parts[0].slice(0,200),done:false,due:"",project:""});
    else if(kind==="projects"&&parts[0])d.projects.push({id:ptId(),name:parts[0].slice(0,150),goal:""});
    else if(kind==="events"&&/^\d{4}-\d{2}-\d{2}$/.test(parts[0]||"")&&parts[1]&&Number.isFinite(Date.parse(parts[0])))
      d.events.push({id:ptId(),date:parts[0],title:parts[1].slice(0,200),time:""});
    else throw Error("Use tasks | title, projects | name, or events | YYYY-MM-DD | title.");
    await ptCommit();ptRender();return "Added to "+kind+".";
  }
  return ptOriginalExecute(tool,arg,approved);
};
const ptPriorSubmit=document.querySelector("#chatForm").onsubmit;
document.querySelector("#chatForm").onsubmit=async e=>{
  const q=document.querySelector("#prompt").value.trim(),m=q.match(/^\/(tasks|calendar|projects|words)$/i);
  if(!m||agentBusy)return ptPriorSubmit(e);
  e.preventDefault();const kind=m[1].toLowerCase()==="calendar"?"events":m[1].toLowerCase();
  document.querySelector("#prompt").value="";
  state.chat.push({role:"user",text:q},{role:"ai",text:ptList(kind)});await save();renderChat();
};
