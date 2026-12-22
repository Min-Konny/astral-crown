import {readFileSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import runtime from './runtime.cjs';
const {test,expect}=runtime;
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const KEY='astral-crown-save-v1';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp'};
const fixture=name=>readFileSync(path.join(root,'test/fixtures',`save-v1-${name}.json`),'utf8');
// A throwaway browser context on a made-up origin: synthetic saves only.
async function open(page,raw,{full=false}={}){
  await page.route('http://astral.test/**',async route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/blank')return route.fulfill({contentType:'text/html',body:'<title>blank</title>'});
    const file=path.resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
    if(!file.startsWith(root+path.sep))return route.abort();
    try{await route.fulfill({body:await readFile(file),contentType:types[path.extname(file)]||'application/octet-stream'});}
    catch{await route.fulfill({status:404,body:'not found'});}
  });
  await page.goto('http://astral.test/blank');
  await page.evaluate(([k,v])=>localStorage.setItem(k,v),[KEY,raw]);
  if(full)await page.addInitScript(k=>{
    const write=Storage.prototype.setItem;
    Storage.prototype.setItem=function(name,value){if(this===localStorage&&name!==k)throw Error('quota');return write.call(this,name,value);};
  },KEY);
  await page.goto('http://astral.test/');
  await page.locator('nav [aria-current="page"]').waitFor({state:'attached'}); // Hidden while a battle is on screen.
}
const stored=page=>page.evaluate(k=>localStorage.getItem(k),KEY);
const exported=async(page,selector)=>{
  const [file]=await Promise.all([page.waitForEvent('download'),page.locator(selector).click()]);
  return readFile(await file.path(),'utf8');
};
const kept=raw=>{const s=JSON.parse(raw);return Object.fromEntries(['gems','dust','seals','season','pulls','counts','levels','promotions','confirmedCounts','mastery','team','campaignCleared','campaignMedals'].map(k=>[k,s[k]]));};

for(const name of ['initial','progress'])test(`version 1 ${name} save survives start, autosave and reload`,async({page})=>{
  const raw=fixture(name);await open(page,raw);
  await page.waitForTimeout(5600);await page.reload();await page.locator('nav [aria-current="page"]').waitFor();
  expect(kept(await stored(page))).toEqual(kept(raw));
});
test('version 1 battle save resumes the same battle',async({page})=>{
  const raw=fixture('battle');await open(page,raw);
  await expect(page.locator('#combat-controls [data-decision="use"]')).toBeVisible();
  await page.reload();await expect(page.locator('#combat-controls [data-decision="use"]')).toBeVisible();
  const now=JSON.parse(await stored(page)),was=JSON.parse(raw);
  expect(now.pendingBattle).toEqual(was.pendingBattle);expect(kept(JSON.stringify(now))).toEqual(kept(raw));
});
for(const [name,make] of [['newer version',s=>JSON.stringify({...JSON.parse(s),version:2})],['broken JSON',s=>s.slice(0,-40)]]){
  test(`${name} that cannot be copied aside is never overwritten`,async({page})=>{
    const raw=make(fixture('progress'));await open(page,raw,{full:true});
    await page.waitForTimeout(5600);expect(await stored(page)).toBe(raw);
    await page.reload();await page.locator('nav [aria-current="page"]').waitFor();expect(await stored(page)).toBe(raw);
    await page.locator('#settings').click();
    await page.locator('[data-action="resume-save"]').click();expect(await stored(page)).toBe(raw);
    expect(await exported(page,'[data-action="export-original"]')).toBe(raw);
    await page.locator('[data-action="resume-save"]').click();expect(await stored(page)).toBe(raw);
    await page.locator('[data-action="confirm-resume"]').click();
    expect(JSON.parse(await stored(page)).version).toBe(1);
  });
  test(`${name} is copied aside and can be exported from settings`,async({page})=>{
    const raw=make(fixture('progress'));await open(page,raw);await page.waitForTimeout(5600);
    await page.locator('#settings').click();
    expect(await exported(page,'[data-backup]')).toBe(raw);
  });
}
test('a cancelled export never costs the only original',async({page,browser})=>{
  const raw=JSON.stringify({...JSON.parse(fixture('progress')),version:2});await open(page,raw,{full:true});
  // A small file can finish before cancel() reaches it, so the browser itself refuses the download.
  const target=await (await page.context().newCDPSession(page)).send('Target.getTargetInfo');
  const control=await browser.newBrowserCDPSession();
  await control.send('Browser.setDownloadBehavior',{behavior:'deny',browserContextId:target.targetInfo.browserContextId,eventsEnabled:true});
  await page.locator('#settings').click();
  const [file]=await Promise.all([page.waitForEvent('download'),page.locator('[data-action="export-original"]').click()]);
  expect(await file.failure()).toBe('canceled');
  await page.locator('[data-action="resume-save"]').click();await page.waitForTimeout(5600);expect(await stored(page)).toBe(raw);
  await page.locator('#modal-content [data-action="close"]').last().click();
  await page.locator('#settings').click();await page.locator('[data-action="reset"]').click();await page.locator('[data-action="confirm-reset"]').click();
  await page.waitForTimeout(5600);expect(await stored(page)).toBe(raw);
  await page.reload();await page.locator('nav [aria-current="page"]').waitFor();expect(await stored(page)).toBe(raw);
});
