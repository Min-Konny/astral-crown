import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import runtime from './runtime.cjs';
import * as G from '../src/game.js';
const {test,expect}=runtime;
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const KEY='astral-crown-save-v1';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp'};
// Two pages of one throwaway context share localStorage. Synthetic save only.
async function prepare(context){
  await context.route('http://astral.test/**',async route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/blank')return route.fulfill({contentType:'text/html',body:'<title>blank</title>'});
    const file=path.resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
    if(!file.startsWith(root+path.sep))return route.abort();
    try{await route.fulfill({body:await readFile(file),contentType:types[path.extname(file)]||'application/octet-stream'});}
    catch{await route.fulfill({status:404,body:'not found'});}
  });
  const page=await context.newPage();await page.goto('http://astral.test/blank');
  const state=Object.assign(G.initialState(),{seals:4,campaignCleared:1,settings:{quick:true,sound:false,soft:false,skillMode:'auto'}});
  await page.evaluate(([k,v])=>localStorage.setItem(k,v),[KEY,JSON.stringify(state)]);
  return page;
}
const start=async page=>{await page.goto('http://astral.test/');await page.locator('nav [aria-current="page"]').waitFor();};
const stored=page=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),KEY);
const soften=async page=>{
  await page.locator('#settings').click();await page.locator('[data-setting="soft"]').check();
  expect((await stored(page)).settings.soft).toBe(true);
};
test('autosave from an older tab does not undo a newer tab',async({context})=>{
  const old=await prepare(context);await start(old);
  const fresh=await context.newPage();await start(fresh);await soften(fresh);
  await fresh.waitForTimeout(6500);
  const now=await stored(fresh);expect(now.settings.soft).toBe(true);expect(now.seals).toBe(4);expect(now.campaignCleared).toBe(1);
  await expect(old.locator('#save-status')).toHaveText(/保存停止中/);await expect(fresh.locator('#save-status')).toHaveText(/保存済み/);
});
test('leaving an older tab does not undo a newer tab',async({context})=>{
  const old=await prepare(context);await start(old);
  const fresh=await context.newPage();await start(fresh);await soften(fresh);
  await old.goto('http://astral.test/blank');
  expect((await stored(fresh)).settings.soft).toBe(true);
});
test('reloading the older tab continues from the latest save',async({context})=>{
  const old=await prepare(context);await start(old);
  const fresh=await context.newPage();await start(fresh);await soften(fresh);
  await old.reload();await old.locator('nav [aria-current="page"]').waitFor();
  expect((await stored(old)).settings.soft).toBe(true);
  await old.locator('#settings').click();await expect(old.locator('[data-setting="soft"]')).toBeChecked();
  await expect(fresh.locator('#save-status')).toHaveText(/保存停止中/);
});
