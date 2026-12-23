import fs from 'node:fs/promises';
import runtime from './runtime.cjs';
import {AstralPage} from './pages/astral-page.js';
const {test,expect}=runtime;
const data=JSON.parse(await fs.readFile(new URL('./data/royal-flow.json',import.meta.url),'utf8'));

// Every piece of text a player can see, reported once per size and element.
const smallText=page=>page.evaluate(()=>{
  const found=new Set(),walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  while(walker.nextNode()){
    const text=walker.currentNode.data.trim(),e=walker.currentNode.parentElement;
    if(!text||e.closest('script,style,[aria-hidden="true"]')||!e.checkVisibility({visibilityProperty:true,opacityProperty:true}))continue;
    const range=document.createRange();range.selectNodeContents(walker.currentNode);
    const box=range.getBoundingClientRect(),size=parseFloat(getComputedStyle(e).fontSize);
    if(box.width>1&&box.height>1&&size<10)found.add(`${size}px ${e.parentElement.className||e.parentElement.tagName} > ${e.className||e.tagName}「${text.slice(0,16)}」`);
  }
  return [...found];
});

test('スマホのどの画面でも、10px未満の文字がない',async({page},info)=>{
  test.skip(info.project.name!=='mobile','スマホの幅だけを確認する');
  const game=new AstralPage(page);await game.moveToPage(data);
  for(const [width,height] of [[390,844],[320,740]]){
    await page.setViewportSize({width,height});
    for(const name of data.pages){
      await game.openPage(name);
      expect.soft(await smallText(page),`${name} ${width}×${height}`).toEqual([]);
      expect.soft(await game.hasOverflow(),`${name} ${width}×${height} の横はみ出し`).toBe(false);
      if(name==='collection'){
        const gaps=await page.locator('.party-card').evaluateAll(cards=>cards.filter(c=>c.querySelector('.grow-flag')).map(c=>c.querySelector('.grow-flag').getBoundingClientRect().top-c.querySelector('.card-name small').getBoundingClientRect().bottom));
        expect.soft(gaps.length,'「強化可能」の付いた編成カード').toBeGreaterThan(0);
        expect.soft(gaps.filter(gap=>gap<0),`編成カードのレベルに重なる「強化可能」 ${width}×${height}`).toEqual([]);
      }
    }
  }
  expect(game.errors).toEqual([]);
});
