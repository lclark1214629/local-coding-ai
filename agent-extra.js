/* Additional read-only tools available even while Qwen is loading. */
const extraToolCommands={percent:"percentage",numbers:"number_summary",split:"split_bill",
  duration:"duration",days:"days_between",json:"format_json",unique:"unique_lines",
  frequency:"word_frequency",case:"change_case",replace:"replace_text",
  readtime:"reading_time",choose:"choose"};
const extraToolNames=new Set(Object.values(extraToolCommands));
function extraNumbers(text){
  const values=text.trim().split(/[,\s]+/).filter(Boolean).map(Number);
  if(!values.length||values.length>1000||values.some(v=>!Number.isFinite(v)||Math.abs(v)>1e15))
    throw Error("Enter up to 1,000 finite numbers.");
  return values;
}
function runExtraTool(name,arg){
  const text=String(arg||"").slice(0,10000);
  if(name==="percentage"){
    const m=text.match(/^\s*(-?\d+(?:\.\d+)?)\s*%?\s+of\s+(-?\d+(?:\.\d+)?)\s*$/i);
    if(!m)throw Error('Use "15% of 240".');
    const [a,b]=extraNumbers(m[1]+" "+m[2]);return a+"% of "+b+" = "+Number((a*b/100).toPrecision(10));
  }
  if(name==="number_summary"){
    const v=extraNumbers(text),s=v.slice().sort((a,b)=>a-b),n=s.length,sum=v.reduce((a,b)=>a+b,0);
    const median=n%2?s[(n-1)/2]:(s[n/2-1]+s[n/2])/2;
    return "Count: "+n+"\nMean: "+sum/n+"\nMedian: "+median+"\nMin: "+s[0]+"\nMax: "+s[n-1]+"\nSum: "+sum;
  }
  if(name==="split_bill"){
    const p=text.split("|");if(p.length<2||p.length>3)throw Error('Use "120 | 4 | 15".');
    const v=extraNumbers(p.join(" "));if(v.length!==p.length)throw Error("Enter one number per field.");
    const [total,people,tip=0]=v;
    if(total<0||!Number.isInteger(people)||people<1||tip<0||tip>100)throw Error("Invalid total, people or tip.");
    const amount=total*(1+tip/100);return "Total with tip: "+amount.toFixed(2)+"\nPer person: "+(amount/people).toFixed(2);
  }
  if(name==="duration"){
    const v=extraNumbers(text);if(v.length!==1||v[0]<0||!Number.isInteger(v[0]))throw Error("Enter whole seconds.");
    const n=v[0];return Math.floor(n/3600)+"h "+Math.floor(n%3600/60)+"m "+n%60+"s";
  }
  if(name==="days_between"){
    const p=text.split("|").map(x=>x.trim());
    if(p.length!==2||p.some(x=>!/^\d{4}-\d\d-\d\d$/.test(x)))throw Error('Use "YYYY-MM-DD | YYYY-MM-DD".');
    const dates=p.map(x=>new Date(x+"T00:00:00Z"));
    if(dates.some((d,i)=>!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==p[i]))throw Error("Invalid date.");
    return (dates[1]-dates[0])/86400000+" days";
  }
  if(name==="format_json"){try{return JSON.stringify(JSON.parse(text),null,2)}catch{throw Error("Invalid JSON.")}}
  if(name==="unique_lines")return [...new Set(text.split(/\r?\n/))].join("\n");
  if(name==="word_frequency"){
    const counts=new Map();for(const word of text.toLowerCase().match(/\p{L}+/gu)||[])counts.set(word,(counts.get(word)||0)+1);
    return [...counts].sort((a,b)=>b[1]-a[1]).slice(0,20).map(([w,n])=>w+": "+n).join("\n")||"No words.";
  }
  if(name==="change_case"){
    const at=text.indexOf("|"),mode=text.slice(0,at).trim().toLowerCase(),value=text.slice(at+1).trim();
    if(at<0||!["upper","lower","title"].includes(mode))throw Error('Use "upper | text", "lower | text" or "title | text".');
    return mode==="upper"?value.toUpperCase():mode==="lower"?value.toLowerCase():
      value.toLowerCase().replace(/\b\p{L}/gu,c=>c.toUpperCase());
  }
  if(name==="replace_text"){
    const p=text.split("|");if(p.length<3||!p[0].trim())throw Error('Use "old | new | text".');
    return p.slice(2).join("|").trim().split(p[0].trim()).join(p[1].trim());
  }
  if(name==="reading_time"){
    const n=text.trim()?text.trim().split(/\s+/).length:0;
    return n+" words · about "+Math.ceil(n/200)+" minute(s) at 200 words/min";
  }
  if(name==="choose"){
    const p=text.split("|").map(x=>x.trim()).filter(Boolean);if(p.length<2)throw Error('Use "A | B".');
    return p[Math.floor(Math.random()*p.length)];
  }
  throw Error("Unknown tool.");
}
