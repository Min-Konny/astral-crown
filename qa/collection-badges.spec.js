import fs from 'node:fs/promises';
import runtime from './runtime.cjs';
import {AstralPage} from './pages/astral-page.js';
import * as G from '../src/game.js';
const {test,expect}=runtime;
const data=JSON.parse(await fs.readFile(new URL('./data/royal-flow.json',import.meta.url),'utf8'));

// Names and levels that wrap mid-word or sit under a badge, measured on the glyphs themselves.
const problems=page=>page.evaluate(()=>[...document.querySelectorAll('.party .card-frame,.roster .card-frame')].flatMap(card=>{
  const party=!!card.closest('.party'),name=card.querySelector('.card-name b'),found=[];
  const lines=e=>{const range=document.createRange();range.selectNodeContents(e);return [...range.getClientRects()];};
  if(party&&new Set(lines(name).map(r=>Math.round(r.top))).size>1)found.push(`編成「${name.textContent}」の名前が折れる`);
  for(const text of [name,card.querySelector('.card-name small')])for(const flag of card.querySelectorAll('.card-flag')){
    const f=flag.getBoundingClientRect();if(!f.width)continue;
    if(lines(text).some(r=>Math.min(r.right,f.right)-Math.max(r.left,f.left)>1&&Math.min(r.bottom,f.bottom)-Math.max(r.top,f.top)>1))found.push(`${party?'編成':'一覧'}「${text.textContent}」が「${flag.textContent}」に隠れる`);
  }
  return found;
}));

test('仲間画面の名前とレベルが、札に隠れず読める',async({page},info)=>{
  test.skip(info.project.name!=='desktop','画面サイズはこの中で切り替える');
  const every=(n,list=G.CHARACTERS)=>Object.fromEntries(list.map(c=>[c.id,n]));
  const full={counts:every(1),promotions:every(1),confirmedCounts:every(1),levels:every(49,G.CHARACTERS.filter(G.isHero)),campaignCleared:1,dust:1e9,team:['sol','flora','ash','noel']};
  const game=new AstralPage(page);await game.moveToPage(data,full);await game.openPage('collection');
  // Every card carries a badge; a rejected save would fall back to the three starters.
  await expect(page.locator('.roster .grow-flag')).toHaveCount(G.CHARACTERS.length);
  for(const [width,height] of [[651,900],[768,1024],[1024,768],[1100,900],[1101,800],[1280,720],[1440,900]]){
    await page.setViewportSize({width,height});
    expect.soft(await problems(page),`${width}×${height}`).toEqual([]);
    expect.soft(await game.hasOverflow(),`${width}×${height} の横はみ出し`).toBe(false);
  }
  expect(game.errors).toEqual([]);
});
