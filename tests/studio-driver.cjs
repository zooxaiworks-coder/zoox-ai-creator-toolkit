const fs=require("node:fs");
const Engine=require("../web/engine.js");
const [mode,project,template,manifest]=process.argv.slice(2);
const read=p=>Engine.data(fs.readFileSync(p,"utf8"));
(async()=>{
  try{
    const p=Engine.project(read(project)), prompts=Engine.prompts(p,read(template));
    if(mode==="zip"){
      const b=Engine.zip(Engine.pack(p,read(manifest),prompts));process.stdout.write(Buffer.from(await b.arrayBuffer()));
    }else process.stdout.write("PASS");
  }catch(err){process.stderr.write(err.message+"\n");process.exitCode=1;}
})();
