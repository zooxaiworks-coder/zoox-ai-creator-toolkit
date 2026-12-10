"use strict";
const $=s=>document.querySelector(s), editor=$("#editor");
const clone=x=>JSON.parse(JSON.stringify(x));
let project=clone(STARTER), template=clone(DEFAULT_TEMPLATE), assets=new Map([[STARTER.assets[0].path ,new Blob([STARTER_ASSET])]]);
let tab="board", shot=0, cue=0, ms=0, playing=false, runId=0, changed=0, exporting=false;
const browserAssetBudget=64*1024*1024;
function el(tag, attrs={}, ...children){
  const n=document.createElement(tag);
  for(const [k,v] of Object.entries(attrs)){if(k==="className")n.className=v;else if(k.startsWith("on"))n.addEventListener(k.slice(2),v);else if(v!==false)n.setAttribute(k,v===true?"":v);}
  n.append(...children);return n;
}
const note=(t,bad=false)=>{ $("#state").textContent=t;$("#state").classList.toggle("error",bad);};
const action=(s,fn,disabled=false,cls="")=>el("button",{type:"button",onclick:fn,disabled,className:cls},s);
const sec=x=>String(x/1000);
const millis=s=>/^[0-9]+(?:\.[0-9]{1,3})?$/.test(s)?Math.round(Number(s)*1000):NaN;
function formField(t,value,change,{wide=false,area=false,numeric=false,lang="",id=""}={}){
  const control=el(area?"textarea":"input",{id,lang,type:numeric?"number":"text",step:numeric?".001":false,min:numeric?"0":false});
  control.value=value;
  control.addEventListener("input",()=>{change(control.value);update(false);});
  return el("label",{className:wide?"full":""},t,control);
}
function download(name, contents, type="application/json"){
  const obj=URL.createObjectURL(contents instanceof Blob?contents:new Blob([contents],{type}));
  const a=el("a",{href:obj,download:name});document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(obj),1500);
}
async function read(file) {
  if(file.size>2_000_000)throw new Error("Input exceeds 2,000,000 bytes");
  return Engine.data(new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer()));
}
function check(){const p=Engine.project(project);return [p,Engine.prompts(p,template)];}
function update(edit=true) {
  if(edit)renderEditor();
  changed++;
  $("#project-name").textContent=project.title;
  try{check();note("Ready · "+project.shots.length+" shots · "+project.captions.length+" captions"+(project.assets.some(a=>!assets.has(a.path))?" · attach the referenced assets to export":""));}
  catch(err){note(err.message,true);}
  drawTimeline();paintPlayhead();
}
function tabTo(name){
  tab=name;document.querySelectorAll("[data-tab]").forEach(n=>n.setAttribute("aria-pressed",n.dataset.tab===tab));
  renderEditor();drawTimeline();
}
function select(s,index){
  if(s==="shots"){shot=index;tabTo("board");}else{cue=index;tabTo("captions");}
  seek(project[s][index].start_ms||0);
}
function drawTimeline(){
  for(const [sel,kind] of [["#tracks","shots"],["#cue-track","captions"]]){
    const row=$(sel);row.replaceChildren();
    for(const [i,s] of project[kind].entries()){
      const a=s.start_ms,b=s.end_ms, total=project.duration_ms;
      if(!(total>0)||!(a>=0&&b>a&&b<=total))continue;
      const title=kind==="shots"?s.id:s.text;
      const n=action(title,()=>select(kind,i),false,"segment"+(kind==="shots"&&i===shot||kind==="captions"&&i===cue?" selected":""));
      n.style.left=(100*a/total)+"%";n.style.width=(100*(b-a)/total)+"%";
      n.setAttribute("aria-label",title+" from "+sec(a)+" to "+sec(b)+" seconds");row.append(n);
    }
  }
}
function paintPlayhead(){
  const max=Math.max(1000,project.duration_ms||0);
  $("#seek").max=max;$("#seek").value=Math.min(ms,max);
  $("#clock").value=Engine.timestamp(ms);$("#duration").value=Engine.timestamp(max);
  const current=project.shots.find(x=>ms>=x.start_ms&&ms<x.end_ms)||project.shots.at(-1);
  $("#frame-name").textContent=current?"SHOT  /  "+current.id:"NO SHOT";
  $("#frame-caption").lang=(project.language.toLowerCase().includes("malayalam")?"ml":"en");
  $("#frame-caption").textContent=project.captions.find(x=>ms>=x.start_ms&&ms<x.end_ms)?.text||"";
}
function seek(v){ms=Math.max(0,Math.min(project.duration_ms||0,Number(v)||0));paintPlayhead();}
function stop(){
  playing=false;cancelAnimationFrame(runId);$("#play").textContent="▶";$("#play").setAttribute("aria-label","Play timeline");
}
function play(){
  if(playing){stop();return;}
  if(ms>=project.duration_ms)seek(0);
  const start=performance.now()-ms;
  playing=true;$("#play").textContent="❚❚";$("#play").setAttribute("aria-label","Pause timeline");
  function frame(now){if(!playing)return;seek(Math.round(now-start));if(ms>=project.duration_ms)stop();else runId=requestAnimationFrame(frame);}
  runId=requestAnimationFrame(frame);
}
function head(label,title,...buttons){return el("div",{className:"section-head"},el("div",{},el("div",{className:"label"},label),el("h2",{},title)),el("div",{className:"group"},...buttons));}
function split(){
  const current=project.shots[shot], at=ms>current.start_ms&&ms<current.end_ms?ms:Math.floor((current.start_ms+current.end_ms)/2);
  if(!(at>current.start_ms&&at<current.end_ms)){note("This shot is too short to split.",true);return;}
  let index=1,id;do{id="shot-"+index++;}while(project.shots.some(x=>x.id.toLowerCase()===id));
  project.shots.splice(shot+1,0,{...current,id,start_ms:at});current.end_ms=at;shot++;update();
}
function removeShot(){
  if(project.shots.length<2)return;
  const [old]=project.shots.splice(shot,1);
  if(shot>0){project.shots[shot-1].end_ms=old.end_ms;shot--;}
  else project.shots[0].start_ms=old.start_ms;
  update();
}
function adjustShot(field,value){
  const row=project.shots[shot],n=millis(value);row[field]=n;
  if(field==="start_ms"&&shot>0)project.shots[shot-1].end_ms=n;
  if(field==="end_ms"&&shot+1<project.shots.length)project.shots[shot+1].start_ms=n;
}
function shotEditor(){
  const row=project.shots[shot], cards=el("div",{className:"cards"});
  for(const [i,s] of project.shots.entries())cards.append(el("button",{type:"button",className:"card","aria-pressed":i===shot,onclick:()=>select("shots",i)},el("small",{},s.id+"  ·  "+sec(s.start_ms)+"s"),el("span",{className:"line"},s.visual)));
  const f=el("div",{className:"form"},formField("Shot ID",row.id,v=>row.id=v,{id:"shot-id"}),
    formField("Start (seconds)",sec(row.start_ms),v=>adjustShot("start_ms",v),{numeric:true,id:"shot-start"}),
    formField("End (seconds)",sec(row.end_ms),v=>adjustShot("end_ms",v),{numeric:true,id:"shot-end"}),
    formField("Transition",row.transition,v=>row.transition=v,{id:"shot-transition"}),
    ...["visual","camera","audio"].map(k=>formField(k[0].toUpperCase()+k.slice(1),row[k],v=>row[k]=v,{wide:true,area:true,id:"shot-"+k})));
  editor.append(head("SHOT LIST","Storyboard",action("Split shot",split),action("Remove shot",removeShot,project.shots.length===1,"danger")),cards,f,
    el("p",{className:"fine hint"},"Select a shot on the timeline or in the card list. Splitting uses the playhead if it is inside the current shot. Editing a shared boundary moves both adjacent shots."));
}
function addCue(){
  const rows=project.captions, total=project.duration_ms;
  let start=0,gap;
  for(const c of [...rows,{start_ms:total,end_ms:total}]){if(c.start_ms-start>=200){gap=[start,Math.min(c.start_ms,start+2000)];break;}start=c.end_ms;}
  if(!gap){note("There is no gap of at least 0.2 seconds to add a caption.",true);return;}
  const next={start_ms:gap[0],end_ms:gap[1],text:project.language.toLowerCase().includes("malayalam")?"പുതിയ വരി":"New caption"};
  rows.push(next);rows.sort((a,b)=>a.start_ms-b.start_ms);cue=rows.indexOf(next);update();seek(next.start_ms);
}
function captionEditor(){
  editor.append(head("TIMED TEXT","Captions",action("Add caption",addCue),...["SRT","VTT"].map(fmt=>action("↓ "+fmt,()=>safe(()=>download("captions."+fmt.toLowerCase(),Engine.subtitles(check()[0].captions,fmt==="SRT"),"text/plain"))))));
  if(!project.captions.length){editor.append(el("p",{className:"fine"},"No captions yet. Add a cue and type Malayalam or English."));return;}
  const row=project.captions[cue]||project.captions[0];
  const cards=el("div",{className:"cards"},...project.captions.map((c,i)=>el("button",{type:"button",className:"card","aria-pressed":i===cue,onclick:()=>select("captions",i)},el("small",{},sec(c.start_ms)+"s – "+sec(c.end_ms)+"s"),el("span",{className:"line"},c.text))));
  editor.append(cards,el("div",{className:"form"},
    formField("Start (seconds)",sec(row.start_ms),v=>row.start_ms=millis(v),{numeric:true,id:"caption-start"}),
    formField("End (seconds)",sec(row.end_ms),v=>row.end_ms=millis(v),{numeric:true,id:"caption-end"}),
    formField("Caption text",row.text,v=>row.text=v,{wide:true,area:true,lang:project.language.toLowerCase().includes("malayalam")?"ml":"en",id:"caption-text"})),
    action("Remove caption",()=>{project.captions.splice(cue,1);cue=Math.max(0,cue-1);update();},false,"danger"),
    el("p",{className:"fine"},"Captions use explicit timestamps. The live preview does not perform speech recognition."));
}
function promptEditor(){
  const file=el("input",{type:"file",accept:".json,application/json",hidden:true});
  file.addEventListener("change",()=>safe(async()=>{const f=file.files[0];if(!f)return;const ticket=++changed;const t=await read(f);if(ticket!==changed)throw new Error("Project changed during template import; try again.");Engine.prompts(Engine.project(project),t);template=t;update();note("Imported and validated prompt template.");}));
  const output=el("pre",{id:"prompt-preview"});
  function preview(){
    try{const [p,g]=check();const active=g.shots[shot]||g.shots[0];output.textContent=Object.entries(active).map(([k,v])=>k.toUpperCase()+"\n"+v).join("\n\n");}
    catch(e){output.textContent=e.message;}
  }preview();
  editor.append(head("REUSABLE TEMPLATES","Prompt workspace",action("Import template",()=>file.click()),action("↓ Template",()=>safe(()=>{check();download("visual-template-v1.json",Engine.json(template));}))),file,
    el("p",{className:"fine"},"Use {title}, {language}, {tone}, {platform}, {visual}, {camera}, {transition} and {constraints}. Output is provider-neutral text."),
    el("div",{className:"form"},formField("Template ID",template.id,v=>{template.id=v;preview();},{id:"tpl-id"}),
      ...["image","motion","negative"].map(k=>formField(k[0].toUpperCase()+k.slice(1),template[k],v=>{template[k]=v;preview();},{area:true,wide:true,id:"tpl-"+k}))),output);
}
function projectEditor(){
  const input=el("input",{type:"file",multiple:true,id:"asset-files"});
  input.addEventListener("change",()=>{
    for(const f of input.files){const candidates=project.assets.filter(a=>a.path.split("/").at(-1)===f.name);if(candidates.length===1)assets.set(candidates[0].path,f);}
    update();
  });
  const aList=el("div");
  if(!project.assets.length)aList.append(el("p",{className:"fine"},"No media references. Add relative paths if you want an asset manifest."));
  for(const [i,x] of project.assets.entries())aList.append(el("div",{className:"form"},
    formField("Relative path",x.path,v=>x.path=v,{id:"asset-path-"+i}),formField("Role",x.role,v=>x.role=v,{id:"asset-role-"+i}),
    action("Remove reference",()=>{project.assets.splice(i,1);update();}),el("p",{className:"fine"},assets.has(x.path)?"Attached for fingerprinting":"File not attached")));
  editor.append(head("PROJECT SETTINGS","Project",
    action("↓ Project JSON",()=>safe(()=>download("project.json",Engine.json(check()[0])))),
    action("Load sample",()=>safe(()=>{if(!window.confirm("Replace the current working project with the original sample?"))return;setProject(clone(STARTER),true);}))),
    el("div",{className:"form"},...[["Title","title"],["Brief","brief"],["Platform","platform"],["Language","language"],["Tone","tone"],["Audience","audience"]]
      .map(([title,k])=>formField(title,project[k],v=>project[k]=v,{wide:k==="brief",area:k==="brief",id:"project-"+k})),
      formField("Runtime (seconds)",sec(project.duration_ms),v=>project.duration_ms=millis(v),{numeric:true,id:"project-duration"}),
      formField("Constraints (one per line)",project.constraints.join("\n"),v=>project.constraints=v.split("\n").filter(s=>s.trim()),{wide:true,area:true,id:"project-constraints"})),
    el("h2",{},"Asset references"),el("p",{className:"fine"},"Attach only the named project files. Files are hashed locally, never included in the ZIP. If two references use the same filename, rename one."),
    aList,action("Add reference",()=>{project.assets.push({path:"assets/reference-"+(project.assets.length+1)+".txt",role:"Reference"});update();}),
    el("label",{className:"fine"}," Attach reference files ",input),
    el("p",{className:"fine hint"},"Use Project JSON to save and reopen later. Closing the tab does not save changes automatically."));
}
function renderEditor(){editor.replaceChildren();({board:shotEditor,captions:captionEditor,templates:promptEditor,project:projectEditor})[tab]();}
function setProject(p, sample=false){stop();project=p;shot=0;cue=0;assets=sample?new Map([[STARTER.assets[0].path,new Blob([STARTER_ASSET])]]):new Map();seek(0);tabTo("board");update();}
function safe(f){try{Promise.resolve(f()).catch(e=>note(e.message,true));}catch(e){note(e.message,true);}}
async function manifest(p, attached, current){
  const entries=[];
  let total=0;
  const selected=p.assets.map(a=>{
    const file=attached.get(a.path);if(!file)throw new Error("Missing asset: "+a.path+" · attach it in Project");
    total+=file.size;
    if(total>browserAssetBudget)throw new Error("Referenced files exceed the total browser fingerprinting budget of 64 MiB. Use the Python CLI for larger assets.");
    return [a,file];
  });
  for(const [a,file] of selected){
    current();
    if(!crypto.subtle)throw new Error("SHA-256 requires a secure local context. Open the downloaded HTML directly.");
    const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer()));
    current();
    entries.push({...a,bytes:file.size,sha256:[...hash].map(b=>b.toString(16).padStart(2,"0")).join("")});
  }
  return {schema_version:1,files_copied:false,assets:entries};
}
$("#export").addEventListener("click",()=>safe(async()=>{
  if(exporting)return;
  exporting=true;$("#export").disabled=true;$("#export").setAttribute("aria-busy","true");
  const request=changed, current=()=>{
    if(request!==changed)throw new Error("Project changed during export; try again.");
  };
  try{
    const [p,g]=check(), attached=new Map(assets);
    note("Preparing production ZIP…");
    const m=await manifest(p,attached,current);
    current();
    download("zoox-production.zip",Engine.zip(Engine.pack(p,m,g)));
    note("Downloaded the nine-file production ZIP.");
  }finally{
    exporting=false;$("#export").disabled=false;$("#export").removeAttribute("aria-busy");
  }
}));
$("#open-project").addEventListener("click",()=>$("#project-file").click());
$("#project-file").addEventListener("change",()=>safe(async()=>{
  const input=$("#project-file"), f=input.files[0];if(!f)return;input.value="";
  const ticket=++changed,p=Engine.project(await read(f));
  if(ticket!==changed)throw new Error("Project changed during import; try again.");
  setProject(p);note("Imported "+p.title+(p.assets.length?" · attach referenced files before exporting":""));
}));
$("#play").addEventListener("click",play);
$("#reset-time").addEventListener("click",()=>{stop();seek(0);});
$("#seek").addEventListener("input",e=>{stop();seek(e.target.value);});
document.querySelectorAll("[data-tab]").forEach(n=>n.addEventListener("click",()=>tabTo(n.dataset.tab)));
update();
