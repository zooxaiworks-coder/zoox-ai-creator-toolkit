/* Optional real browser end-to-end test. Install Playwright separately,
   or set PLAYWRIGHT_MODULE and CHROMIUM_PATH for your local installation. */
const assert=require("node:assert/strict"), fs=require("node:fs"), path=require("node:path");
const {pathToFileURL}=require("node:url");
const browserType=process.env.STUDIO_BROWSER||"chromium";
const runtime=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const root=path.resolve(__dirname,".."), output=path.resolve(process.env.STUDIO_EVIDENCE||path.join(root,"evidence"));
fs.mkdirSync(output,{recursive:true});
(async()=>{
  const browser=await runtime[browserType].launch({headless:true,executablePath:browserType==="chromium"?process.env.CHROMIUM_PATH:undefined,args:browserType==="chromium"?["--disable-dev-shm-usage"]:[]});
  try{
    const context=await browser.newContext({viewport:{width:1365,height:1024},acceptDownloads:true,offline:true});
    const page=await context.newPage(), errors=[], network=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.on("request",request=>{if(/^https?:/i.test(request.url()))network.push(request.url());});
    await page.goto(pathToFileURL(path.join(root,"studio.html")).href);
    await page.locator("#shot-id").waitFor();
    assert.equal(await page.evaluate(async()=>{const f=await document.fonts.load('16px "Studio Malayalam"', "മലയാളം");return f.length>0&&f.every(x=>x.status==="loaded");}),true);
    assert.match(await page.locator("#state").textContent(),/3 shots · 2 captions/);
    await page.screenshot({path:path.join(output,"creator-studio-desktop.png"),fullPage:true});
    async function download(p,selector,file) {
      const receipt=p.waitForEvent("download");
      await p.locator(selector).click();
      await (await receipt).saveAs(path.join(output,file));
    }
    const inlineDenied=await page.evaluate(async()=>{
      const s=document.createElement("script");
      s.textContent="window.inlinePolicyDiagnostic = true;";
      const result=new Promise(ok=>{
        document.addEventListener("securitypolicyviolation",e=>ok(e.effectiveDirective),{once:true});
        setTimeout(()=>ok("no violation"),1000);
      });
      document.body.append(s);
      const directive=await result;s.remove();
      return /^script-src/.test(directive)&&!window.inlinePolicyDiagnostic;
    });
    assert.equal(inlineDenied,true);
    await page.evaluate(()=>{
      const d=crypto.subtle.digest.bind(crypto.subtle);
      crypto.subtle.digest=async(...args)=>{await new Promise(resolve=>{window.testReleaseDigest=resolve});return d(...args);};
    });
    let calls=0;
    page.on("download",()=>calls++);
    const first=page.waitForEvent("download");
    await page.locator("#export").evaluate(button=>{button.click();button.click();});
    await page.waitForFunction(()=>typeof window.testReleaseDigest==="function");
    assert.equal(await page.locator("#export").isDisabled(),true);
    await page.evaluate(()=>{window.testReleaseDigest();window.testReleaseDigest=null;});
    await (await first).saveAs(path.join(output,"creator-studio-original.zip"));
    assert.equal(calls,1);
    await page.locator("#export").click();
    await page.waitForFunction(()=>typeof window.testReleaseDigest==="function");
    await page.locator("#project-file").setInputFiles(path.join(root,"examples/product-demo-15.json"));
    await page.waitForFunction(()=>document.querySelector("#project-name").textContent==="The one-page notebook test");
    await page.evaluate(()=>window.testReleaseDigest());
    await page.waitForFunction(()=>document.querySelector("#state").textContent.includes("Project changed during export"));
    assert.equal(calls,1);
    await page.reload();
    await page.locator("#shot-id").waitFor();
    await page.getByRole("button",{name:"Split shot"}).click();
    assert.equal(await page.locator("#tracks button").count(),4);
    await page.locator("#shot-visual").fill("A handwritten note appears under the lamp.");
    await page.locator("#shot-start").fill("2.4");
    assert.match(await page.locator("#state").textContent(),/^Ready/);
    await page.locator("#shot-start").fill("99");
    assert.match(await page.locator("#state").textContent(),/expected integer/);
    await page.locator("#shot-start").fill("2.4");
    await page.locator('[data-tab="captions"]').click();
    await page.locator("#caption-text").fill("വിളക്ക് ഇനിയും തെളിയുന്നു.");
    await page.locator("#seek").evaluate(input=>{input.value="2600";input.dispatchEvent(new Event("input"));});
    assert.equal(await page.locator("#frame-caption").textContent(),"വിളക്ക് ഇനിയും തെളിയുന്നു.");
    await page.getByRole("button",{name:"Add caption"}).click();
    assert.equal(await page.locator("#cue-track button").count(),3);
    await page.locator('[data-tab="templates"]').click();
    await page.locator("#tpl-image").fill("{visual} — {language}.");
    assert.match(await page.locator("#prompt-preview").textContent(),/A handwritten note appears under the lamp. — Malayalam/);
    await page.locator("#tpl-image").fill("{undeclared}");
    assert.match(await page.locator("#state").textContent(),/unresolved or malformed variable/);
    await page.locator("#tpl-image").fill("{visual} — {language}.");
    await download(page,'button:has-text("↓ Template")',"edited-template.json");
    await page.locator('[data-tab="project"]').click();
    await download(page,'button:has-text("↓ Project JSON")',"edited-project.json");
    await download(page,"#export","creator-studio-edited.zip");
    const p=JSON.parse(fs.readFileSync(path.join(output,"edited-project.json"),"utf8"));
    assert.equal(p.shots[1].start_ms,2400);
    assert.equal(p.captions[1].text,"വിളക്ക് ഇനിയും തെളിയുന്നു.");
    const malformed=JSON.stringify({...p,schema_version:false});
    await page.locator("#project-file").setInputFiles({name:"broken.json",mimeType:"application/json",buffer:Buffer.from(malformed)});
    await page.waitForFunction(()=>document.querySelector("#state").textContent.includes("schema_version"));
    assert.equal(await page.locator("#tracks button").count(),4);
    await page.locator("#project-file").setInputFiles(path.join(root,"examples/product-demo-15.json"));
    await page.waitForFunction(()=>document.querySelector("#project-name").textContent==="The one-page notebook test");
    assert.equal(await page.locator("#tracks button").count(),3);
    await page.locator('[data-tab="templates"]').click();
    await page.locator('#editor input[type="file"]').setInputFiles(path.join(output,"edited-template.json"));
    await page.waitForFunction(()=>document.querySelector("#state").textContent.includes("Imported and validated"));
    assert.match(await page.locator("#prompt-preview").textContent(),/ — English/);
    await download(page,"#export","creator-studio-imported.zip");
    const track=await page.evaluate(async()=>{
      const v=document.createElement("video"),t=document.createElement("track");
      t.kind="subtitles";t.src=URL.createObjectURL(new Blob(
        [Engine.subtitles(STARTER.captions,false)],{type:"text/vtt"}));
      v.append(t);document.body.append(v);
      await new Promise((ok,err)=>{t.addEventListener("load",ok,{once:true});t.addEventListener("error",err,{once:true});setTimeout(()=>err(new Error("VTT timeout")),2000);t.track.mode="hidden";});
      const result=Array.from(t.track.cues).map(c=>[c.startTime,c.endTime,c.text]);v.remove();URL.revokeObjectURL(t.src);return result;
    });
    assert.deepEqual(track,[[2,4.8,"ആ വിളക്ക് ആരാണ് തെളിയിച്ചത്?"],[20.1,24.2,"അതിൽ നാളത്തെ തീയതിയായിരുന്നു."]]);
    assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
    await context.close();
    const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:browserType==="chromium",hasTouch:true,offline:true,deviceScaleFactor:1});
    const m=await mobile.newPage();
    await m.goto(pathToFileURL(path.join(root,"studio.html")).href);
    assert.equal(await m.evaluate(()=>document.documentElement.scrollWidth),390);
    await m.locator('[data-tab="captions"]').click();
    await m.locator("#seek").evaluate(input=>{input.value="2600";input.dispatchEvent(new Event("input"));});
    await m.screenshot({path:path.join(output,"creator-studio-mobile.png"),fullPage:true});
    console.log("PASS "+browserType+": offline file; desktop + 390px viewport; timeline, captions, template and project roundtrips; 3 ZIPs; Malayalam VTT; blocked untrusted inline script; duplicate click and import-during-hash cancelled safely; no errors or HTTP requests.");
  } finally { await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
