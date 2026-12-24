import fs from 'node:fs/promises';
import runtime from './runtime.cjs';
import {AstralPage} from './pages/astral-page.js';
const {test,expect}=runtime;
const data=JSON.parse(await fs.readFile(new URL('./data/royal-flow.json',import.meta.url),'utf8'));
const later=/\/(colosseum|observatory|party|luna|[a-z]+-chibi)\.webp$/;

test('ほかの画面の画像が届かなくても拠点を描き、届いた時点でその画面を描く',async({page},info)=>{
  test.skip(!['desktop','mobile'].includes(info.project.name),'読み込み順は幅の広い画面とスマホで1回ずつ確かめる');
  // Reading the display list tells what is painted without comparing pictures.
  await page.addInitScript(()=>{let engine;Object.defineProperty(window,'Phaser',{configurable:true,get:()=>engine,set(value){
    const Game=value.Game;value.Game=class extends Game{constructor(config){super(config);window.stageGame=this;}};engine=value;}});});
  let release;const held=[],gate=new Promise(resolve=>{release=resolve;}),goto=page.goto.bind(page);
  page.goto=async url=>{await page.route(later,async route=>{held.push(route.request().url());await gate;await route.fallback();});return goto(url);};
  const painted=()=>page.evaluate(()=>(window.stageGame?.scene.scenes[0]?.children?.list??[]).filter(o=>o.type==='Image').map(o=>o.texture.key));
  const game=new AstralPage(page);await game.moveToPage(data);
  await expect.poll(painted).toEqual(['garden','court']);
  await expect.poll(()=>held.length,{message:'残りの画像も続けて取りに行く'}).toBeGreaterThanOrEqual(5);
  await game.openPage('arena');
  await expect(page.locator('.arena-ui')).toBeVisible();expect(await painted()).toEqual([]);
  release();
  await expect.poll(async()=>(await painted())[0]).toBe('colosseum');
  await expect.poll(async()=>(await painted()).slice(1).every(key=>key.startsWith('hero-'))).toBe(true);
  await game.openPage('home');await expect.poll(painted).toEqual(['garden','court']);
  expect(game.errors).toEqual([]);expect(game.failedAssets).toEqual([]);
});
