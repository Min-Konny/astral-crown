import test from 'node:test';
import assert from 'node:assert/strict';
import {createStage} from '../src/scenes.js';
import * as G from '../src/game.js';

// A loader that only delivers what the test releases.
function harness(t){
  const previous=globalThis.Phaser;t.after(()=>{if(previous===undefined)delete globalThis.Phaser;else globalThis.Phaser=previous;});
  let scene;const on={},once={},textures=new Set(),requested=[],drawn=[],frames=[];
  const object=()=>{const target={width:100,height:100,x:50,y:50,active:true};let proxy;
    proxy=new Proxy(target,{get:(o,k)=>k in o?o[k]:()=>proxy});return proxy;};
  class Scene{
    constructor(){
      scene=this;this.scale={width:390,height:844,on(){}};
      this.textures={exists:key=>textures.has(key),get:key=>({getSourceImage:()=>({width:2048,height:683}),add:i=>frames.push(`${key}:${i}`)})};
      this.load={image:key=>requested.push(key),on:(event,fn)=>{on[event]=fn;},once:(event,fn)=>{once[event]=fn;},start(){}};
      this.add=new Proxy({},{get:(_,kind)=>(x,y,key)=>{if(kind==='image'){assert(textures.has(key),`${key} is drawn before it arrives`);drawn.push(key);}return object();}});
      this.tweens={add(){},killAll(){}};this.time={delayedCall(){},removeAllEvents(){}};
      this.children={removeAll(){drawn.length=0;}};
    }
  }
  globalThis.Phaser={Scene,Scale:{RESIZE:1},Game:class{constructor(config){new config.scene();}destroy(){}}};
  return {requested,drawn,frames,preload:()=>scene.preload(),create:()=>scene.create(),
    arrive:(...keys)=>keys.forEach(key=>{textures.add(key);on.filecomplete(key);}),error:key=>on.loaderror({key})};
}
const home=(h,stage,state)=>{stage.show('home',state,true);h.preload();const first=[...h.requested];h.arrive(...first);h.create();return first;};

test('the opening screen waits only for the art it shows; everything else is still fetched',t=>{
  const h=harness(t),stage=createStage({},assert.fail),state=G.initialState();
  assert.deepEqual(home(h,stage,state),['garden','court']);
  assert.deepEqual(h.drawn,['garden','court']);
  for(const key of ['colosseum','party','observatory','lune-summon','luna','hero-noel'])assert.equal(h.requested.filter(k=>k===key).length,1,key);
  assert.equal(new Set(h.requested).size,h.requested.length,'nothing is requested twice');
  h.arrive('colosseum','party');assert.deepEqual(h.drawn,['garden','court'],'late art leaves the open screen alone');
  assert.deepEqual(h.frames,['party:0','party:1','party:2','party:3']);stage.destroy();
});

test('a screen opened before its art arrives is drawn as soon as the last piece lands',t=>{
  const h=harness(t),stage=createStage({},assert.fail),state=G.initialState();home(h,stage,state);
  stage.show('arena',state,true);assert.deepEqual(h.drawn,[]);
  h.arrive('party');assert.deepEqual(h.drawn,[]);
  h.arrive('colosseum');assert.equal(h.drawn[0],'colosseum');assert(h.drawn.length>1);
  stage.show('summon',state,true);assert.deepEqual(h.drawn,[]);
  h.arrive('observatory','lune-summon');assert.deepEqual(h.drawn,['observatory','lune-summon']);stage.destroy();
});

test('a summon or battle started before its art arrives still completes once',t=>{
  const h=harness(t),stage=createStage({},assert.fail),state=G.initialState();home(h,stage,state);let done=0;
  stage.show('summon',state,true);stage.summon({},[G.byId('luna')],false,()=>done++);assert.equal(done,1);
  stage.show('arena',state,true);const r=G.battle(state);
  stage.battle({live:true,allies:r.allies,enemy:r.enemy,frames:[r.frames[0]]},false,assert.fail,()=>done++);assert.equal(done,2);
  h.arrive('party','colosseum');assert.equal(h.drawn[0],'colosseum','the running battle appears once its art is in');
  assert.equal(done,2);stage.destroy();
});

test('a resumed battle asks for the arena first, and missing shared art still falls back',t=>{
  const h=harness(t),errors=[],stage=createStage({},m=>errors.push(m)),r=G.battle(G.initialState());
  stage.show('arena',G.initialState(),true);stage.battle({live:true,allies:r.allies,enemy:r.enemy,frames:[]},true,()=>{},()=>{});
  h.preload();assert.deepEqual(h.requested,['colosseum','party']);h.arrive('colosseum','party');h.create();
  assert.equal(h.drawn[0],'colosseum');assert.equal(h.frames.length,4);
  h.error('hero-noel');assert.equal(errors.length,0);h.error('observatory');assert.equal(errors.length,1);stage.destroy();
});
