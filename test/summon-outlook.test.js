import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import * as G from '../src/game.js';
// Execute the real view function with a mock modal, without a browser or save.
const source=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const extract=(name,next)=>source.slice(source.indexOf(`function ${name}(`),source.indexOf(`function ${next}(`));
function resultText(state,result){
  let html='';
  const context=vm.createContext({G,state,structuredClone,count:10,modal:text=>{html=text;},fmt:n=>Math.floor(n).toLocaleString('ja-JP'),pct:n=>(n*100).toFixed(2),pullCards:()=>'',summonTraining:()=>'',crest:()=>''});
  vm.runInContext(extract('summonResult','settings'),context);context.summonResult(result);
  return html.slice(html.indexOf('legacy-gain')).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
}
const summoned=(id,n)=>{
  const state=G.initialState(1000);state.gems=3e6;
  const list=G.CHARACTERS.filter(c=>c.rarity===G.byId(id).rarity),at={C:.1,UC:.6}[G.byId(id).rarity];let call=0;
  // Alternate the rarity roll and the character roll so every pull is `id`.
  const result=G.summon(state,n,'standard',()=>call++%2?(list.findIndex(c=>c.id===id)+.5)/list.length:at);
  return {state,result};
};
test('the summon result shows what promoting would give, not two identical numbers',()=>{
  const {state,result}=summoned('guard',10),was=structuredClone(state);
  assert.equal(result.before,result.after);
  const promoted=structuredClone(state);G.promote(promoted,'guard');
  const now=(G.collectionBonus(state)*100).toFixed(2),then=(G.collectionBonus(promoted)*100).toFixed(2);
  assert.notEqual(now,then);
  assert.ok(resultText(state,result).includes(`+${now}% → +${then}%`));
  assert.match(resultText(state,result),/1人を昇格すると/);
  assert.deepEqual(state,was,'looking at the result must not promote anyone');
});
test('without a promotable successor the result shows one number and no arrow',()=>{
  const state=G.initialState(1000);state.gems=3e6;
  const result=G.summon(state,10,'standard',()=>.9999); // SSR only: no C or UC to promote.
  const text=resultText(state,result);
  assert.ok(text.includes('+0.00%'));assert.doesNotMatch(text,/→ \+/);assert.doesNotMatch(text,/\d人を昇格/);
});
test('a result reopened after promoting shows the bonus that is now in effect',()=>{
  const {state,result}=summoned('sage',10);G.promote(state,'sage');
  const text=resultText(state,result);
  assert.ok(text.includes(`+${(G.collectionBonus(state)*100).toFixed(2)}%`));assert.doesNotMatch(text,/→ \+/);
});
