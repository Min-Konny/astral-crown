import {readFileSync} from 'node:fs';
import runtime from './runtime.cjs';
import * as G from '../src/game.js';
import {AstralPage} from './pages/astral-page.js';
const {test,expect}=runtime;
// A success message must mean the save reached storage. Synthetic, tab-scoped saves only.
const DATA={cash:18000,gems:3000,facility:0,seals:4};
const failWrites=page=>page.evaluate(()=>{window.failSave=true;});
async function openReset(page){
  await page.locator('#settings').click();await page.locator('[data-action="reset"]').click();await page.locator('[data-action="confirm-reset"]').click();
}
async function importSave(page){
  const state=Object.assign(G.initialState(),{seals:9});
  await page.locator('#import-file').setInputFiles({name:'save.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(state))});
  await page.locator('#confirm-import').click();
}
const shown=page=>page.locator('.home-notice.visible, #toast.visible');
for(const [name,act,done] of [['reset',openReset,'セーブを初期化しました'],['import',importSave,'セーブを読み込みました']]){
  test(`${name} reports success only after the save is stored`,async({page})=>{
    const game=new AstralPage(page);await game.moveToPage(DATA);await act(page);
    await expect(shown(page)).toHaveText(done);
    expect((await game.savedState()).seals).toBe(name==='reset'?0:9);
  });
  test(`${name} does not report success when storage refuses the save`,async({page})=>{
    const game=new AstralPage(page);await game.moveToPage(DATA);await failWrites(page);await act(page);
    await expect(shown(page)).toHaveText(/保存できていません/);
    expect((await game.savedState()).seals).toBe(4);
  });
}
test('an unreadable save held in an older tab is not reported as resumed',async({page})=>{
  const raw=JSON.stringify({...JSON.parse(readFileSync(new URL('../test/fixtures/save-v1-progress.json',import.meta.url),'utf8')),version:2});
  await page.addInitScript(raw=>{
    const write=Storage.prototype.setItem;
    if(!sessionStorage.getItem('astral-crown-save-v1'))write.call(sessionStorage,'astral-crown-save-v1',raw);
    Storage.prototype.setItem=function(k,v){if(k.includes('-damaged-'))throw Error('quota');return write.call(this,k,v);};
  },raw);
  const game=new AstralPage(page);await page.addInitScript(()=>sessionStorage.setItem('royal-seeded','1'));await game.moveToPage(DATA);
  await page.locator('#settings').click();
  await Promise.all([page.waitForEvent('download'),page.locator('[data-action="export-original"]').click()]);
  await page.locator('[data-action="resume-save"]').click();
  // Another tab moves on while the question is open.
  const newer=JSON.stringify(Object.assign(G.initialState(),{seals:7}));
  await page.evaluate(v=>sessionStorage.setItem('astral-crown-save-v1',v),newer);
  await page.locator('[data-action="confirm-resume"]').click();
  await expect(page.locator('#save-status')).toHaveText(/保存停止中/);await expect(shown(page)).not.toHaveText(/再開しました/);
  expect(await page.evaluate(()=>sessionStorage.getItem('astral-crown-save-v1'))).toBe(newer);
});
