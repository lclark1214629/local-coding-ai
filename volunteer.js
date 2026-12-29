let worker=null;
const statusBox=document.querySelector("#status");
const startButton=document.querySelector("#start");
const stopButton=document.querySelector("#stop");
function stopHelping(message="Stopped. Browser worker released."){
  if(worker){worker.terminate();worker=null}
  startButton.disabled=false;stopButton.disabled=true;
  document.querySelector("#budget").disabled=false;statusBox.textContent=message;
}
startButton.onclick=()=>{
  if(worker)return;
  try{
    worker=new Worker("/volunteer-worker.js");
    worker.onmessage=e=>{statusBox.textContent=e.data.message};
    worker.onerror=e=>stopHelping("Worker stopped: "+e.message);
    worker.postMessage({budget:Number(document.querySelector("#budget").value)});
    startButton.disabled=true;stopButton.disabled=false;document.querySelector("#budget").disabled=true;
    statusBox.textContent="Starting…";
  }catch(e){stopHelping("Could not start: "+e.message)}
};
stopButton.onclick=()=>stopHelping();
window.addEventListener("pagehide",()=>{if(worker)worker.terminate()});
fetch("/api/status").then(r=>r.json()).then(x=>{
  if(!worker)statusBox.textContent="Off · "+x.prepared.toLocaleString()+" examples prepared on the host";
}).catch(()=>{});
