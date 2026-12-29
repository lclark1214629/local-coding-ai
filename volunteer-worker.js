/* Prepare short, verbatim excerpts from public articles in a browser worker. */
async function post(path,body){
  const r=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const data=await r.json();if(!r.ok)throw Error(data.error||"Request failed");return data;
}
function excerpt(text){
  let part=String(text).slice(0,1300).trim();
  if(/[\uD800-\uDBFF]$/.test(part))part=part.slice(0,-1);
  if(part.length>600){
    let end=-1;
    for(const match of part.matchAll(/[.!?](?:\s|$)/g))if(match.index>=200)end=match.index+1;
    if(end>0)part=part.slice(0,end);
  }
  return part;
}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
onmessage=async e=>{
  const limit=Math.min(1500,Math.max(100,Math.floor(Number(e.data.budget)*1024*1024/12000)));
  let total=0;
  while(true){
    try{
      const work=await post("/api/claim",{limit});
      if(!work.articles.length){
        postMessage({message:"Helping · "+total+" prepared · waiting for more articles"});
        await delay(30000);continue;
      }
      for(let i=0;i<work.articles.length;i+=100){
        const examples=work.articles.slice(i,i+100).map(a=>({id:a.id,text:excerpt(a.text)}));
        const result=await post("/api/submit",{token:work.token,examples});
        total+=result.added;
        postMessage({message:"Helping · "+total+" examples prepared in this session"});
      }
      await delay(1000);
    }catch(err){
      postMessage({message:"Connection paused · "+err.message+" · retrying in 30 seconds"});
      await delay(30000);
    }
  }
};
