import fs from 'node:fs/promises';
import runtime from './runtime.cjs';
import {AstralPage} from './pages/astral-page.js';
const {test,expect}=runtime;
const data=JSON.parse(await fs.readFile(new URL('./data/royal-flow.json',import.meta.url),'utf8'));
// Eyes and mouth as fractions of lune-summon.webp, read off the artwork by hand.
const FACE={'左の目':[.456,.263],'右の目':[.533,.228],'口':[.518,.304]};
test('拠点のピックアップバナーで、リュネの両目と口が見える',async({page},info)=>{
  test.skip(info.project.name!=='desktop','画面サイズはこの中で切り替える');
  const game=new AstralPage(page);await game.moveToPage(data);
  await page.waitForFunction(()=>document.querySelector('.moon-banner .banner-portrait')?.naturalWidth>0);
  for(const [width,height] of [[320,740],[360,640],[375,667],[390,844],[430,932],[600,900],[649,900],[650,900],[651,900],[1000,800],[1280,720],[1440,900]]){
    await page.setViewportSize({width,height});
    const hidden=await page.evaluate(face=>{
      const banner=document.querySelector('.moon-banner'),box=banner.getBoundingClientRect(),art=banner.querySelector('.banner-portrait').getBoundingClientRect();
      const text=[...banner.querySelectorAll('.banner-ribbon,strong,small')].flatMap(e=>{const range=document.createRange();range.selectNodeContents(e);return [...range.getClientRects()];});
      return Object.entries(face).flatMap(([name,[fx,fy]])=>{
        const x=art.left+art.width*fx,y=art.top+art.height*fy;
        if(x<box.left+4||x>box.right-4||y<box.top+4||y>box.bottom-4)return [`${name}が枠の外`];
        return text.some(r=>x>r.left-2&&x<r.right+2&&y>r.top&&y<r.bottom)?[`${name}が文字と重なる`]:[];
      });
    },FACE);
    expect.soft(hidden,`${width}×${height}`).toEqual([]);
    expect.soft(await game.hasOverflow(),`${width}×${height} の横はみ出し`).toBe(false);
  }
  await page.setViewportSize({width:390,height:844});await page.locator('.moon-banner').click();
  await expect(page.locator('nav [aria-current="page"]')).toHaveAttribute('data-page','summon');
  expect(game.errors).toEqual([]);
});
