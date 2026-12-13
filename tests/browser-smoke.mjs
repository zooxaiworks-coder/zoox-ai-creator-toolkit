import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(process.cwd()+'/web/index.html').href);
  assert.equal(await page.locator('#status').textContent(),'2 valid captions');
  assert.ok((await page.locator('#preview').textContent()).includes('സ്വാഗതം'));
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#srt').click()]);
  assert.equal(download.suggestedFilename(),'captions.srt');
  assert.ok((await readFile(await download.path(),'utf8')).includes('00:00:02,500'));
  const [vtt]=await Promise.all([page.waitForEvent('download'),page.locator('#vtt').click()]);
  assert.ok((await readFile(await vtt.path(),'utf8')).startsWith('WEBVTT'));
  await page.locator('#cues').fill('0\t2\tFirst\n1\t3\tOverlap');
  assert.equal(await page.locator('#srt').isDisabled(),true);
  assert.ok((await page.locator('#errors').textContent()).includes('overlaps'));
  await page.locator('#clear').click();
  assert.equal(await page.locator('#vtt').isDisabled(),true);
  await page.locator('#example').click();
  assert.equal(await page.locator('#srt').isEnabled(),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
  console.log('Caption Lab browser smoke passed: preview, Unicode, SRT and VTT downloads, overlap validation, clear/example and mobile width.');
} finally { await browser.close(); }
