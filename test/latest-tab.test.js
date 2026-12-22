import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/game.js';
import {SAVE_KEY,latestTabOnly,resourceTransaction,startPendingBattle,advancePendingBattle,pendingBattleToken} from '../src/session.js';

function shared(state){
  const data=new Map([[SAVE_KEY,JSON.stringify(state)]]);
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),delete:k=>data.delete(k)};
}
const open=disk=>{const tab=latestTabOnly(disk);return {tab,state:G.restore(JSON.parse(tab.getItem(SAVE_KEY)),1000).state};};

test('an old tab cannot roll back what a newer tab saved',()=>{
  const disk=shared(G.initialState(1000)),old=open(disk),fresh=open(disk);
  fresh.state=resourceTransaction(fresh.tab,fresh.state,G.claimMail,1000).state;
  const latest=disk.getItem(SAVE_KEY);
  assert.throws(()=>old.tab.setItem(SAVE_KEY,JSON.stringify(old.state)),/別のタブ/);
  assert.throws(()=>resourceTransaction(old.tab,old.state,G.claimMail,1000),/別のタブ/);
  assert.equal(old.state.mail,false);assert.equal(disk.getItem(SAVE_KEY),latest);
  resourceTransaction(fresh.tab,fresh.state,G.work,2000);
  assert.equal(JSON.parse(disk.getItem(SAVE_KEY)).gems,6000);
});
test('a stopped tab stays stopped even if the stored text returns or is read again',()=>{
  const disk=shared(G.initialState(1000)),original=disk.getItem(SAVE_KEY),{tab}=open(disk);
  disk.setItem(SAVE_KEY,'{}');assert.equal(tab.changed(),true);
  disk.setItem(SAVE_KEY,original);tab.getItem(SAVE_KEY);
  assert.throws(()=>tab.setItem(SAVE_KEY,'{}'),/別のタブ/);
  assert.equal(open(disk).tab.changed(),false);
});
test('one tab keeps saving, first saves work, and a cleared save is not recreated by an old tab',()=>{
  const disk=shared(G.initialState(1000)),{tab}=open(disk);
  for(let i=0;i<3;i++)tab.setItem(SAVE_KEY,JSON.stringify({i}));
  assert.equal(disk.getItem(SAVE_KEY),'{"i":2}');
  disk.delete(SAVE_KEY);assert.throws(()=>tab.setItem(SAVE_KEY,'{}'),/別のタブ/);
  const first=latestTabOnly(disk);first.getItem(SAVE_KEY);first.setItem(SAVE_KEY,'{}');assert.equal(disk.getItem(SAVE_KEY),'{}');
  tab.setItem('other','1');assert.equal(disk.getItem('other'),'1');
});
test('an old tab cannot replay or rewind a battle that a newer tab advanced',()=>{
  const start=G.initialState(1000),seed=shared(start),first=open(seed);
  startPendingBattle(first.tab,first.state,0,1000);
  const load=()=>{const t=latestTabOnly(seed),raw=JSON.parse(t.getItem(SAVE_KEY));return {t,state:{...G.restore(raw,1000).state,pendingBattle:raw.pendingBattle}};};
  const old=load(),fresh=load();
  advancePendingBattle(fresh.t,fresh.state,pendingBattleToken(fresh.state),undefined,1000);
  const latest=seed.getItem(SAVE_KEY);
  assert.throws(()=>advancePendingBattle(old.t,old.state,pendingBattleToken(old.state),undefined,1000),/別のタブ/);
  assert.equal(seed.getItem(SAVE_KEY),latest);assert.equal(old.state.pendingBattle.actions.length,0);
});
