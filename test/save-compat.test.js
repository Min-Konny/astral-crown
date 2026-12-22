import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as G from '../src/game.js';
import {SAVE_KEY,BACKUP_PREFIX,openSave,holdSave,advancePendingBattle,pendingBattleToken} from '../src/session.js';

const read=name=>readFileSync(new URL(`./fixtures/save-v1-${name}.json`,import.meta.url),'utf8');
const KEPT=['cash','gems','dust','seals','season','rank','bestRank','pity','pulls','spent','facility','mail','counts','levels','promotions','confirmedCounts','mastery','focus','team','campaignCleared','campaignRuns','campaignMedals','settings','battleSerial'];
function memory(raw,{fail=()=>false}={}){
  const data=new Map(raw===undefined?[]:[[SAVE_KEY,raw]]);
  return {data,getItem:k=>data.get(k)??null,setItem(k,v){if(fail(k))throw Error('quota');data.set(k,v);}};
}
const backups=store=>[...store.data].filter(([k])=>k.startsWith(BACKUP_PREFIX));

for(const name of ['initial','progress','battle'])test(`version 1 ${name} save opens with every owned value intact`,()=>{
  const raw=read(name),saved=JSON.parse(raw),store=memory(raw),boot=openSave(store,saved.lastSeen);
  assert.equal(boot.recovered,false);assert.equal(boot.battleDamaged,false);assert.equal(boot.held,null);
  for(const key of KEPT)assert.deepEqual(boot.state[key],saved[key],key);
  assert.equal(store.getItem(SAVE_KEY),raw);assert.equal(backups(store).length,0);
  if(name==='battle'){
    assert.deepEqual(boot.state.pendingBattle,saved.pendingBattle);
    const token=pendingBattleToken(boot.state),step=advancePendingBattle(store,boot.state,token,'use',saved.lastSeen);
    const later=step.state.pendingBattle;
    assert.equal(later.id,saved.pendingBattle.id);assert.deepEqual(later.seed,saved.pendingBattle.seed);
    assert.equal(later.actions.length,saved.pendingBattle.actions.length+1);
  }
});

const unreadable=[
  ['newer version',JSON.stringify({...JSON.parse(read('progress')),version:2})],
  ['broken JSON',read('progress').slice(0,-40)],
  ['invalid value',JSON.stringify({...JSON.parse(read('progress')),dust:-1})]
];
for(const [name,raw] of unreadable){
  test(`${name}: the original text is copied aside`,()=>{
    const store=memory(raw),boot=openSave(store,1000);
    assert.equal(boot.recovered,true);assert.equal(boot.held,null);
    assert.deepEqual(backups(store),[[BACKUP_PREFIX+1000,raw]]);
  });
  test(`${name}: a failed copy blocks every later write until the original is safe`,()=>{
    let full=true;const store=memory(raw,{fail:k=>full&&k!==SAVE_KEY}),boot=openSave(store,1000);
    assert.equal(boot.held.raw,raw);
    const hold=holdSave(store,boot.held);
    assert.throws(()=>store.setItem(SAVE_KEY,'{}'),/元のセーブ/);
    assert.throws(()=>hold.release(2000),/書き出し、/);
    assert.equal(store.getItem(SAVE_KEY),raw);assert.equal(hold.original(),raw);
    full=false;hold.release(3000);
    assert.deepEqual(backups(store),[[BACKUP_PREFIX+3000,raw]]);
    store.setItem(SAVE_KEY,'{}');assert.equal(store.getItem(SAVE_KEY),'{}');
  });
}
test('reading the original for an export does not resume saving; only an explicit confirmation does',()=>{
  const raw=unreadable[0][1],store=memory(raw,{fail:k=>k!==SAVE_KEY}),hold=holdSave(store,openSave(store,1000).held);
  assert.equal(hold.original(),raw);assert.throws(()=>hold.release(2000),/書き出し、/);assert.equal(store.getItem(SAVE_KEY),raw);
  hold.release(2000,true);store.setItem(SAVE_KEY,'{}');assert.equal(store.getItem(SAVE_KEY),'{}');
});
test('a damaged battle keeps the collection and protects the original when it cannot be copied',()=>{
  const saved=JSON.parse(read('battle'));saved.pendingBattle.seed.dust++;saved.pendingBattle.seed.counts.noel++;
  const raw=JSON.stringify(saved),store=memory(raw,{fail:k=>k!==SAVE_KEY}),boot=openSave(store,saved.lastSeen);
  assert.equal(boot.battleDamaged,true);assert.equal(boot.held.raw,raw);assert.deepEqual(boot.state.counts,saved.counts);
  const copied=memory(raw);assert.equal(openSave(copied,1000).held,null);assert.equal(copied.getItem(BACKUP_PREFIX+'battle-1000'),raw);
});
test('an unreadable storage area is held rather than overwritten',()=>{
  const store={getItem(){throw Error('denied');},setItem(){assert.fail('must not write');}},boot=openSave(store,1000);
  const hold=holdSave(store,boot.held);
  assert.throws(()=>store.setItem(SAVE_KEY,'{}'),/元のセーブ/);assert.throws(()=>hold.release(),/保存領域/);
});
test('migrations run in order on a copy and keep counts, copies, collection and seals',()=>{
  const old=JSON.parse(read('progress')),before=structuredClone(old);
  const steps={1:s=>{s.seals_total=s.seals;delete s.seals;return s;},2:s=>{s.seals=s.seals_total;delete s.seals_total;return s;}};
  const next=G.migrateSave(old,3,steps);
  assert.equal(next.version,3);assert.deepEqual(old,before);
  assert.deepEqual({...next,version:1},before);
  assert.throws(()=>G.migrateSave({...old,version:4},3,steps),/未対応/);
  assert.throws(()=>G.migrateSave(old,3,{1:steps[1]}),/未対応/);
  for(const version of [undefined,null,'1',0,1.5,2])assert.throws(()=>G.validateSave({...old,version}),/未対応/);
});
