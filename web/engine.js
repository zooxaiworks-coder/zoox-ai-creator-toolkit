/* Browser implementation of schema v1. tests/test_studio.py compares it against
   the Python CLI, including byte-level production exports. */
const Engine = (() => {
  const version = 1, limit = 2_000_000, enc = new TextEncoder();
  const fields = ["title","brief","platform","language","tone","audience","duration_ms","constraints"];
  const shot = ["id","start_ms","end_ms","visual","camera","audio","transition"];
  const variables = ["title","language","tone","platform","visual","camera","transition","constraints"];
  const token = /\{([a-z_][a-z0-9_]*)\}/g;
  const control = /[\x00-\x1f\x7f]/;
  const pyspace = /[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/;
  const len = x => [...x].length;
  function trim(x) {
    let a = 0, b = x.length;
    while (a < b && pyspace.test(x[a])) a++;
    while (b > a && pyspace.test(x[b-1])) b--;
    return x.slice(a,b);
  }
  const trimLeft = x => {let i=0;while(i<x.length && pyspace.test(x[i])) i++;return x.slice(i);};
  function fail(msg) { throw new Error(msg); }
  function data(text) {
    // JSON.parse alone silently accepts duplicate keys and loses 1 vs 1.0.
    if (enc.encode(text).length > limit) fail("Input exceeds 2,000,000 bytes");
    let i=0;
    if (text.charCodeAt(0)===0xfeff) i++;
    const skip=()=>{while(/[ \r\n\t]/.test(text[i]||"")) i++;};
    function val(depth=0) {
      if (depth>200) fail("JSON is too deeply nested");
      skip();
      const ch=text[i];
      if (ch==='"') {
        const st=i++;
        while (i<text.length) {
          if (text[i]==="\\") {i+=2;continue;}
          if (text[i++]==='"') return JSON.parse(text.slice(st,i));
        }
        fail("Unclosed JSON string");
      }
      if (ch==="{" || ch==="[") {
        const obj=ch==="{", close=obj?"}":"]", result=obj?Object.create(null):[];
        i++;skip();
        if(text[i]===close){i++;return result;}
        while(i<text.length){
          if(obj){
            if(text[i]!=='"') fail("Expected JSON object key");
            const k=val(depth+1);
            if(Object.hasOwn(result,k)) fail("Duplicate JSON key: "+k);
            skip(); if(text[i++]!==":") fail("Expected colon");
            result[k]=val(depth+1);
          } else result.push(val(depth+1));
          skip();
          if(text[i]===close){i++;return result;}
          if(text[i++]!==",") fail("Expected comma");
          skip();
        }
        fail("Incomplete JSON");
      }
      const m=/^(?:true|false|null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)/.exec(text.slice(i));
      if(!m) fail("Invalid JSON at character "+(i+1));
      i+=m[0].length;
      return /[.eE]/.test(m[0]) && /^[-0-9]/.test(m[0]) ? Object.freeze({notAnInteger:true}) : JSON.parse(m[0]);
    }
    const item=val();
    skip();if(i!==text.length) fail("Unexpected text after JSON");
    return item;
  }
  function keys(o, where, required, optional=[]) {
    if(!o || typeof o!=="object" || Array.isArray(o)) fail(where+": expected an object");
    const missing=required.filter(k=>!Object.hasOwn(o,k)), unknown=Object.keys(o).filter(k=>![...required,...optional].includes(k));
    if(missing.length || unknown.length) fail(where+": missing "+(missing.sort().join(", ")||"none")+"; unknown "+(unknown.sort().join(", ")||"none"));
  }
  function string(x,k) {
    if(typeof x!=="string" || !trim(x) || len(x)>1800 || control.test(x)) fail(k+": expected non-empty, single-line text (maximum 1800 characters)");
    if([...x.matchAll(token)].length) fail(k+": fill in unresolved template variables");
    if([...x].some(c=>c.length===1&&/[\ud800-\udfff]/.test(c))) fail(k+": invalid Unicode");
    return trim(x);
  }
  function integer(x,k,min,max) {
    if(!Number.isSafeInteger(x) || x<min || x>max) fail(k+": expected integer milliseconds in ["+min+", "+max+"]");
    return x;
  }
  function list(x,k,max,nonempty=false) {if(!Array.isArray(x)||x.length>max||(nonempty&&!x.length)) fail(k+": expected an ordered array with at most "+max+" entries"); return x;}
  function normalVersion(o) {if(o.schema_version!==version) fail("schema_version must be 1");}
  function timeline(rows,duration,captions) {
    let prev=0;const seen=new Set(), kind=captions?"captions":"shots", required=captions?["start_ms","end_ms","text"]:shot;
    const result=list(rows,kind,1000,!captions).map((o,i)=>{
      const p=kind+"["+i+"]"; keys(o,p,required);
      const start=integer(o.start_ms,p+".start_ms",0,duration), end=integer(o.end_ms,p+".end_ms",0,duration);
      if(start<prev || end<=start) fail(p+": overlapping, unsorted, or empty interval");
      if(!captions && start!==prev) fail(p+": shot timeline has a gap; expected start_ms="+prev);
      const row=Object.fromEntries(required.map(k=>[k,k.endsWith("_ms") ? o[k] : string(o[k],p+"."+k)]));
      if(captions&&row.text.includes("-->")) fail(p+": caption text contains a time-arrow delimiter");
      if(!captions){let id=row.id.toLowerCase();if(!/^[a-z0-9][a-z0-9_-]{0,47}$/i.test(row.id)||seen.has(id))fail(p+": invalid or duplicate shot ID");seen.add(id);}
      prev=end;return row;
    });
    if(!captions&&prev!==duration)fail("shots: end_ms must match duration_ms ("+duration+")");
    return result;
  }
  function path(value) {
    value=string(value,"asset path");
    if(value.split("/").some(p=>!(/^[a-z0-9][a-z0-9_. -]{0,119}$/i.test(p)) || /[. ]$/.test(p) || /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(p.split(".")[0].replace(/ +$/,""))))
      fail("Unsafe asset path "+JSON.stringify(value)+"; use portable relative paths such as assets/board.txt");
    return value;
  }
  function project(o) {
    keys(o,"project",["schema_version",...fields,"shots"],["captions","assets"]);normalVersion(o);
    const head={schema_version:version};
    for(const k of fields.slice(0,-2))head[k]=string(o[k],k);
    const d=head.duration_ms=integer(o.duration_ms,"duration_ms",1000,3600000);
    head.constraints=list(o.constraints,"constraints",30).map((s,i)=>string(s,"constraints["+i+"]"));
    head.shots=timeline(o.shots,d,false);
    head.captions=timeline(Object.hasOwn(o,"captions")?o.captions:[],d,true);
    const seen=new Set();
    head.assets=list(Object.hasOwn(o,"assets")?o.assets:[],"assets",100).map((e,i)=>{
      keys(e,"assets["+i+"]",["path","role"]);const name=path(e.path),fold=name.toLowerCase();
      if(seen.has(fold))fail("Duplicate asset: "+name);seen.add(fold);
      return {path:name,role:string(e.role,"asset role")};
    });
    return head;
  }
  function prompts(info,t) {
    keys(t,"template",["schema_version","id","variables","image","motion","negative"]);normalVersion(t);
    keys(t.variables,"template.variables",variables);for(const k of variables)string(t.variables[k],"template.variables."+k);
    const name=string(t.id,"template.id");
    let generatedBytes=0;
    return {schema_version:1,template_id:name,shots:info.shots.map(s=>{
      const values={...info,...s,constraints:info.constraints.join("; ")||"None specified"}, row={shot_id:s.id};
      for(const k of ["image","motion","negative"]){
        const v=t[k];
        if(typeof v!=="string"||!trim(v)||len(v)>1800||control.test(v))fail("template."+k+": expected non-empty, single-line template text");
        if([...v].some(c=>c.length===1&&/[\ud800-\udfff]/.test(c)))fail("template."+k+": invalid Unicode");
        if([...v.matchAll(token)].some(m=>!variables.includes(m[1]))||/[{}]/.test(v.replace(token,"")))fail("template."+k+": unresolved or malformed variable");
        row[k]=v.replace(token,(_,key)=>values[key]);
        generatedBytes+=enc.encode(row[k]).length;
        if(generatedBytes>8*1024*1024)fail("Expanded prompts exceed the browser budget of 8 MiB");
      }
      return row;
    })};
  }
  function timestamp(ms, comma=false) {
    const pad=(n,l=2)=>String(n).padStart(l,"0");
    return pad(Math.floor(ms/3600000))+":"+pad(Math.floor(ms/60000)%60)+":"+pad(Math.floor(ms/1000)%60)+(comma?",":".")+pad(ms%1000,3);
  }
  const json = x => JSON.stringify(x,null,2)+"\n";
  const md = x => x.replace(/[\\`*_{}\[\]<>|#!]/g,m=>"\\"+m);
  const html=x=>x.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  const title=x=>x[0].toUpperCase()+x.slice(1);
  const csv=x=>{x=String(x);if(/^[=+\-@]/.test(trimLeft(x)))x="'"+x;return /[",\n]/.test(x)?'"'+x.replace(/"/g,'""')+'"':x;};
  function subtitles(rows,srt) {
    const out=srt?[]:["WEBVTT",""];
    rows.forEach((r,i)=>{if(srt)out.push(String(i+1));out.push(timestamp(r.start_ms,srt)+" --> "+timestamp(r.end_ms,srt),html(r.text),"");});
    return out.length?out.join("\n")+"\n":"";
  }
  function pack(info,manifest,generated) {
    const b=["# "+md(info.title),"",md(info.brief),""];
    for(const k of ["platform","language","tone","audience"])b.push("- **"+title(k)+":** "+md(info[k]));
    b.push("- **Runtime:** "+timestamp(info.duration_ms),"","## Constraints","");
    b.push(...(info.constraints.length?info.constraints.map(c=>"- "+md(c)):["- None specified."]));
    const sb=["# Shot list: "+md(info.title),""];
    for(const s of info.shots){sb.push("## "+s.id+" | "+timestamp(s.start_ms)+" to "+timestamp(s.end_ms),"");for(const k of shot.slice(3))sb.push("- **"+title(k)+":** "+md(s[k]));sb.push("");}
    const list=["# Before production","","- [ ] Verify the hook and payoff.","- [ ] Verify character and prop continuity.","- [ ] Review the rights of any media you add.","- [ ] Review captions in the target editor.","- [ ] Check that the export stays inside the delivery runtime.","- [ ] Bring referenced assets separately; the manifest lists fingerprints, not media.",""];
    return {"project.json":json(info),"production-brief.md":b.join("\n")+"\n","storyboard.md":sb.join("\n")+"\n",
      "shots.csv":[shot.join(","),...info.shots.map(x=>shot.map(k=>csv(x[k])).join(","))].join("\n")+"\n",
      "prompts.json":json(generated),"captions.srt":subtitles(info.captions,true),"captions.vtt":subtitles(info.captions,false),
      "asset-manifest.json":json(manifest),"checklist.md":list.join("\n")};
  }
  function zip(files) {
    const payload=[],directory=[];let offset=0, centralSize=0;
    function crc32(bytes){let c=0xffffffff;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
    for(const [key,val] of Object.entries(files)){
      if(!/^[a-z0-9_-]+\.[a-z0-9]+$/i.test(key))fail("Unsafe production file name");
      const name=enc.encode(key),bytes=enc.encode(val);
      if(offset+bytes.length>16*1024*1024)fail("Production ZIP exceeds the browser budget of 16 MiB");
      const c=crc32(bytes);
      const local=new Uint8Array(30),d=new DataView(local.buffer);
      d.setUint32(0,0x04034b50,true);d.setUint16(4,20,true);d.setUint16(6,0x800,true);d.setUint16(12,33,true);d.setUint32(14,c,true);d.setUint32(18,bytes.length,true);d.setUint32(22,bytes.length,true);d.setUint16(26,name.length,true);
      const dir=new Uint8Array(46),v=new DataView(dir.buffer);
      v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);v.setUint16(6,20,true);v.setUint16(8,0x800,true);v.setUint16(14,33,true);v.setUint32(16,c,true);
      v.setUint32(20,bytes.length,true);v.setUint32(24,bytes.length,true);v.setUint16(28,name.length,true);v.setUint32(42,offset,true);
      payload.push(local,name,bytes);directory.push(dir,name);offset+=local.length+name.length+bytes.length;centralSize+=dir.length+name.length;
    }
    const end=new Uint8Array(22),e=new DataView(end.buffer),count=directory.length/2;
    e.setUint32(0,0x06054b50,true);e.setUint16(8,count,true);e.setUint16(10,count,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);
    return new Blob([...payload,...directory,end],{type:"application/zip"});
  }
  return {data, project, prompts, pack, zip, timestamp, path, json, subtitles};
})();
if(typeof module!=="undefined")module.exports=Engine;
