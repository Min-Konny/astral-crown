import fs from 'node:fs/promises';
import runtime from './runtime.cjs';
import {AstralPage} from './pages/astral-page.js';
const {test,expect}=runtime;
const data=JSON.parse(await fs.readFile(new URL('./data/royal-flow.json',import.meta.url),'utf8'));

// A desktop window that is narrowed and widened again already recovered before the fix.
// Turning a phone is what left the canvas at its old size, so that is what this pins down.
test.use({deviceScaleFactor:2,isMobile:true,hasTouch:true});
test('スマホを縦横に回しても、背景が画面いっぱいに追従する',async({page},info)=>{
  test.skip(info.project.name!=='mobile','スマホの回転だけを確認する');
  const game=new AstralPage(page);await game.moveToPage(data);
  const canvas=await page.locator('#game-stage canvas').elementHandle();
  const portrait={width:390,height:844},landscape={width:844,height:390};
  for(const [step,size] of [landscape,portrait,landscape,portrait].entries()){
    await page.setViewportSize(size);
    const want=[0,0,size.width,size.height,size.width,size.height];
    await expect.poll(()=>canvas.evaluate(c=>{const r=c.getBoundingClientRect();return [r.x,r.y,r.width,r.height,c.width,c.height].map(Math.round);}),{message:`${step+1}回目の回転（${size.width}×${size.height}）`}).toEqual(want);
  }
  expect(await canvas.evaluate(c=>c.isConnected)).toBe(true);
  expect(game.errors).toEqual([]);expect(game.failedAssets).toEqual([]);
});
