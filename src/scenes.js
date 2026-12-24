// Phaser owns the illustrated stage; accessible HTML owns navigation and dialogs.
import {byId} from './game.js';
import {CHARACTER_ART,characterArt} from './character-art.js';
// Shared stage art, and what each screen cannot be drawn without. Other screens draw only the garden.
const STAGE_ART={garden:'./assets/garden.webp',court:'./assets/redesign/luna-court.webp',colosseum:'./assets/redesign/colosseum.webp',
  party:'./assets/party.webp',observatory:'./assets/redesign/observatory.webp','lune-summon':'./assets/redesign/lune-summon.webp'};
const SCENE_ART={home:['garden','court'],arena:['colosseum','party'],summon:['observatory','party','lune-summon']};
const artFor=mode=>SCENE_ART[mode]||['garden'];
export function createStage(parent, onError) {
  try { return createPhaserStage(parent,onError); }
  catch {
    // A missing engine or unavailable canvas must not abort app initialization.
    queueMicrotask(()=>onError('描画を開始できません。演出を省略して結果を表示します。再読み込みで復旧をお試しください。'));
    return {show(){},summon(result,characters,reduced,done){done();},
      battle(result,reduced,onFrame,done){done();},skip(){},destroy(){}};
  }
}
function createPhaserStage(parent, onError) {
    let current,queued,sequence=0,finish=null,failed=false,canvas,battleActive=false,liveUnits=null,retainBattle=false,liveState=null,awaitingLive=null,battleEffects=[];
  const contextLost=()=>fail();
  function fail(){
    if(failed)return;
    failed=true;
    if(canvas)canvas.style.visibility='hidden';
    // Cancel stale visual callbacks before releasing the HTML input lock.
    // Outcomes have already been committed; never rerun gameplay here.
    const done=finish;finish=null;clear();current=null;
    done?.();
    onError('画像・描画を利用できないため演出を省略しました。操作は続けられます。画像の復帰には再読み込みしてください。');
  }
  class AstralStage extends Phaser.Scene {
    constructor(){super('astral');}
    preload(){
      canvas=this.game?.canvas;
      canvas?.addEventListener('webglcontextlost',contextLost);
      canvas?.addEventListener('contextlost',contextLost);
      this.load.on('filecomplete',arrived);
      for(const key of artFor(awaitingLive?'arena':queued?.[0]))this.load.image(key,STAGE_ART[key]);
      // Cast art is optional: every use falls back to the party atlas until it arrives.
      this.load.on('loaderror',file=>{if(file?.key?.startsWith('hero-')||file?.key==='luna')return;fail();});
    }
    create(){
      if(failed)return;
      current=this;
      this.scale.on('resize',()=>{if(!finish&&liveState){const snapshot=liveState;clear();battle(snapshot,true,()=>{},()=>{});}else if(!finish&&queued)draw(...queued);});
      if(this.textures.exists?.('party')!==false)cutParty();
      present();
      // The opening screen is drawn by now. Fetch the other screens' art next, then the
      // cast portraits, and refresh an idle arena once those exist (#20).
      for(const [key,src] of Object.entries(STAGE_ART))if(this.textures.exists?.(key)===false)this.load.image(key,src);
      for(const [id,src] of Object.entries(CHARACTER_ART))this.load.image(characterArt(id).key,src);
      this.load.image('luna','./assets/luna.webp');
      this.load.once('complete',()=>{if(!failed&&!finish&&!liveState&&queued?.[0]==='arena')draw(...queued);});
      this.load.start();
    }
  }
  const game=new Phaser.Game({type:Phaser.AUTO,parent,backgroundColor:'#10224b',antialias:true,
    scale:{mode:Phaser.Scale.RESIZE,width:parent.clientWidth,height:parent.clientHeight},
    scene:AstralStage,render:{powerPreference:'low-power'},fps:{target:30,forceSetTimeOut:true},audio:{noAudio:true}});
  // The engine's own parent polling can leave the canvas at a narrow size after the
  // viewport grows back (#18). Follow the stage element directly and let RESIZE redraw.
  const syncSize=()=>{
    const w=parent.clientWidth,h=parent.clientHeight,scale=game.scale;
    if(failed||!w||!h||!scale||typeof scale.setParentSize!=='function')return;
    if(scale.width!==w||scale.height!==h)scale.setParentSize(w,h);
  };
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(syncSize):null;
  observer?.observe(parent);
  function ready(mode){return artFor(mode).every(key=>current.textures.exists?.(key)!==false);}
  function cutParty(){
    // Art-directed atlas regions, kept as frames without modifying the original image.
    const party=current.textures.get('party'),{width,height}=party.getSourceImage(),cuts=[0,.282,.507,.757,1];
    for(let i=0;i<4;i++)party.add(i,0,Math.round(width*cuts[i]),0,Math.round(width*(cuts[i+1]-cuts[i])),height);
  }
  function present(){
    if(awaitingLive){if(!ready('arena'))return;const snapshot=awaitingLive;awaitingLive=null;battle(snapshot,true,()=>{},()=>{});}
    else if(queued)draw(...queued);
  }
  // Late art completes the screen that is waiting for it and never redraws a finished one.
  function arrived(key){
    if(failed||!current)return;
    if(key==='party')cutParty();
    if(!finish&&!liveState&&artFor(awaitingLive?'arena':queued?.[0]).includes(key))present();
  }
  function clear(){
    sequence++;battleActive=false;liveUnits=null;liveState=null;retainBattle=false;battleEffects=[];if(!current)return;
    current.time.timeScale=1;current.tweens.timeScale=1;
    current.tweens.killAll();current.time.removeAllEvents();current.children.removeAll(true);
  }
  function backdrop(mode){
    const s=current,w=s.scale.width,h=s.scale.height;
    const bg=s.add.image(w/2,h/2,mode==='summon'?'observatory':mode==='arena'?'colosseum':'garden');bg.setScale(Math.max(w/bg.width,h/bg.height));
    // Dedicated night observatory keeps its original painted color palette.
    s.add.rectangle(w/2,h/2,w,h,mode==='summon'?0x10224b:0x75b5dc,mode==='summon'?.08:.02);
    return {s,w,h};
  }
  function draw(mode,state,reduced){
    awaitingLive=null;
    queued=[mode,state,reduced];if(failed||!current||finish)return;
    clear();if(!ready(mode))return;
    const {s,w,h}=backdrop(mode),mobile=w<650;
    if(mode==='summon'&&state.summonBanner==='standard'){
      const compact=w<=1000;
      const narrow=w<=360;
      const partyY=narrow?Math.min(h*.47,338):mobile?330:h*(compact?.34:.35);
      const party=s.add.image(w*(narrow?.50:mobile?.76:compact?.68:.78),partyY,'party','__BASE');
      party.setScale(Math.min(w*(narrow?.60:mobile?.43:compact?.52:.42)/party.width,h*.28/party.height));
    }else if(mode==='home'||mode==='summon'){
      const hero=s.add.image(w*(mobile?.60:(mode==='home'?.52:.56)),h*(mobile?.82:.94),mode==='summon'?'lune-summon':'court').setOrigin(.5,1);
      const scale=h*(mode==='home'?(mobile?.89:1.08):(mobile?.76:.84))/hero.height;hero.setScale(scale);
      if(mode==='summon'){
        const compact=w<=1000;
        const scale=compact?Math.min(h*.40/hero.height,w*1.22/hero.width):Math.min(h/hero.height,w*.76/hero.width);
        hero.setScale(scale).setPosition(w*(mobile?.65:compact?.70:.64),h*(mobile?.59:compact?.55:.99));
      }
      // Home: a large, waist-up Lune like the reference composition. On phones she sits
      // between the medallion column and the banner column so her face stays clear.
      if(mode==='home'){hero.setScale(h*(mobile?.9:1.3)/hero.height);hero.setPosition(w*(mobile?.31:.5),h*(mobile?.93:1.33));}
      if(!reduced)s.tweens.add({targets:hero,y:hero.y-7,duration:2600,yoyo:true,repeat:-1,ease:'Sine.easeInOut'});
      if(mode==='summon')s.add.rectangle(w/2,h/2,w,h,0x182447,.09);
      if(!reduced)for(let i=0;i<15;i++){
        const mote=s.add.circle((i*131)%w,(i*83)%h,1+i%3,0xffffff,.65);
        s.tweens.add({targets:mote,y:mote.y-80,alpha:0,duration:3000+i*170,repeat:-1});
      }
    }else if(mode==='arena'){
      placeUnits(state.team.map(id=>({id,name:byId(id).name,hp:1,max:1})), 'a',w,h);
      placeUnits((state.previewEnemy||['noel','ash','iris','mira'].map(id=>byId(id))).map(c=>({id:c.id,name:c.name,hp:1,max:1})),'b',w,h);
    }
    // Draw into the existing canvas without a full-screen transition overlay.
  }
  function placeUnits(units,side,w,h,compact=false){
    const s=current,map={};
    units.forEach((u,i)=>{
      const mobile=w<650, direction=side==='a'?1:-1;
      const x=mobile?w*(side==='a'?.25:.75):w*(side==='a'?.26:.74)+direction*(i%2?-.10:.06)*w;
      const y=mobile?h*(compact?.27+i*.13:.32+i*.14):h*(.48+Math.floor(i/2)*.22);
      const shadow=s.add.ellipse(x,y+7,w*(mobile?.16:.075),12,0x244961,.2);
      const art=characterArt(u.id),dedicated=s.textures.exists?.(art.key);
      const sprite=s.add.image(x,y,dedicated?art.key:'party',dedicated?undefined:art.frame).setOrigin(.5,1).setFlipX(side==='b');
      sprite.setScale(Math.min(h*(mobile?(compact?.075:.105):.18)/sprite.height,w*(mobile?.22:.12)/sprite.width));
      const label=s.add.text(x,y+18,u.name||'',{fontFamily:'sans-serif',fontSize:mobile?'12px':'15px',color:'#143351',backgroundColor:'#ffffffdd',padding:{x:6,y:3}}).setOrigin(.5,0);
      const hp=s.add.rectangle(x,y+9,(mobile?56:90)*u.hp/(u.max||u.hp||1),5,side==='a'?0x24aeb5:0xe2788f);sprite.setAlpha(u.hp?1:.25);label.setText(`${u.name} ${u.hp}`);
      map[u.id]={sprite,label,hp,shadow,x,y,width:mobile?56:90,max:u.max||u.hp};
    });return map;
  }
  function complete(){
    if(!finish)return;const cb=finish;finish=null;
    for(const effect of battleEffects)if(effect.active)effect.destroy();battleEffects=[];
    if(!retainBattle)clear();
    else {sequence++;current.time.removeAllEvents();current.tweens.killAll();for(const [side,views] of Object.entries(liveUnits||{}))for(const [id,u] of Object.entries(views)){u.sprite.x=u.x;u.sprite.clearTint();const model=(side==='a'?liveState.allies:liveState.enemy.units).find(x=>x.id===id);u.hp.width=u.width*model.hp/model.max;u.sprite.setAlpha(model.hp?1:.25);u.label.setText(`${model.name} ${model.hp}`);}}
    cb();
  }
  function summon(result,characters,reduced,done){
    if(!current||!ready('summon')){done();return;}
    clear();finish=done;const ticket=sequence,{s,w,h}=backdrop('summon');
    const best=characters.sort((a,b)=>['C','UC','R','SR','SSR'].indexOf(b.rarity)-['C','UC','R','SR','SSR'].indexOf(a.rarity))[0];
    const color=best.rarity==='SSR'?0xffd68e:best.rarity==='SR'?0xc5a3ff:0x8edfff;
    const ring=s.add.circle(w/2,h*.47,Math.min(w*.26,150),0xffffff,0).setStrokeStyle(3,color,.9);
    const core=s.add.star(w/2,h*.47,6,12,38,color,.9);
    const text=s.add.text(w/2,h*.7,'星の記憶を、あなたのもとへ。',{fontSize:w<650?'17px':'24px',color:'#ffffff',fontFamily:'sans-serif'}).setOrigin(.5);
    const reveal=()=>{
      if(sequence!==ticket)return;
      ring.destroy();core.destroy();text.destroy();
      const identity=characterArt(best.id),dedicated=s.textures.exists?.(identity.key);
      const cutIn=best.id==='luna'&&s.textures.exists?.('luna');
      const art=s.add.image(w/2,h*.8,cutIn?'luna':dedicated?identity.key:'party',cutIn||dedicated?undefined:identity.frame).setOrigin(.5,1);
      art.setScale(Math.min(h*.63/art.height,w*.8/art.width));
      s.add.text(w/2,h*.82,`${best.rarity}  ${best.name}`,{fontFamily:'sans-serif',fontSize:w<650?'28px':'42px',fontStyle:'bold',color:'#fff5cc',stroke:'#173a66',strokeThickness:5}).setOrigin(.5);
      s.add.text(w/2,h*.9,best.title,{fontFamily:'sans-serif',fontSize:'18px',color:'#ffffff',stroke:'#173a66',strokeThickness:3}).setOrigin(.5);
      if(!reduced){s.tweens.add({targets:art,alpha:{from:0,to:1},x:{from:w*.65,to:w/2},duration:550,ease:'Cubic.easeOut'});}
      s.time.delayedCall(reduced?50:1900,()=>{if(sequence===ticket)complete();});
    };
    if(reduced){reveal();return;}
    s.tweens.add({targets:ring,scale:1.8,angle:180,alpha:.15,duration:1500});
    s.tweens.add({targets:core,scale:3,angle:90,duration:1500,ease:'Cubic.easeIn'});
    s.time.delayedCall(1550,reveal);
  }
  function battle(result,reduced,onFrame,done){
    if(!current||!ready('arena')){if(result.live&&!failed){const last=result.frames.at(-1);awaitingLive={live:true,allies:last?.a??result.allies,enemy:{units:last?.b??result.enemy.units},frames:[]};}done();return;}
    if(!result.live||!liveUnits)clear();
    finish=done;battleActive=true;retainBattle=!!result.live;const ticket=sequence;
    const {s,w,h}=liveUnits?{s:current,w:current.scale.width,h:current.scale.height}:backdrop('arena');
    const units=liveUnits||{a:placeUnits(result.allies.map(u=>({...u,max:u.max??u.hp})),'a',w,h,result.live),b:placeUnits(result.enemy.units.map(u=>({...u,max:u.max??u.hp})),'b',w,h,result.live)};
    if(result.live){liveUnits=units;const last=result.frames.at(-1);liveState={live:true,allies:last?.a??result.allies,enemy:{units:last?.b??result.enemy.units},frames:[]};}
    let index=0;
    const step=()=>{
      if(sequence!==ticket)return;
      const f=result.frames[index++];if(!f){complete();return;}
      onFrame(f,index-1,result.frames.length);
      const actor=units[f.side][f.actor],target=units[f.targetSide][f.target];
      const hit=()=>{
        if(sequence!==ticket)return;
        for(const side of ['a','b'])for(const u of f[side]){
          const view=units[side][u.id];view.hp.width=view.width*u.hp/u.max;
          view.sprite.setAlpha(u.hp?1:.25);view.label.setText(`${u.name} ${u.hp}`);
        }
        const value=s.add.text(target.x,target.y-70,f.kind==='guard'?'GUARD':`${f.kind==='heal'?'+':'−'}${f.dealt??f.amount}`,{fontFamily:'sans-serif',fontSize:f.skill?'30px':'23px',fontStyle:'bold',color:f.kind==='heal'?'#43e8bd':'#ffffff',stroke:'#16334c',strokeThickness:4}).setOrigin(.5);
        battleEffects.push(value);
        if(!reduced){
          target.sprite.setTint(f.kind==='heal'?0x99ffdd:0xffaabb);
          s.time.delayedCall(130,()=>target.sprite.active&&target.sprite.clearTint());
          s.tweens.add({targets:value,y:value.y-40,alpha:0,duration:620,onComplete:()=>value.destroy()});
          if(f.skill){const burst=s.add.circle(target.x,target.y-50,15,f.kind==='heal'?0x77ffdd:0xaedaff,.7);battleEffects.push(burst);s.tweens.add({targets:burst,scale:5,alpha:0,duration:400,onComplete:()=>burst.destroy()});}
        }else s.time.delayedCall(100,()=>value.destroy());
        s.time.delayedCall(reduced?30:450,step);
      };
      if(reduced||f.kind==='heal'||f.kind==='guard')hit();
      else s.tweens.add({targets:actor.sprite,x:actor.x+(f.side==='a'?24:-24),duration:160,yoyo:true,onYoyo:hit});
    };step();
  }
  return {show:draw,summon,battle,setBattleSpeed:(speed)=>{
    if(!battleActive||!current||!finish||![1,2].includes(speed))return;
    current.time.timeScale=speed;current.tweens.timeScale=speed;
  },skip:complete,destroy:()=>{
    canvas?.removeEventListener('webglcontextlost',contextLost);
    canvas?.removeEventListener('contextlost',contextLost);
    observer?.disconnect();
    finish=null;clear();current=null;failed=true;game.destroy(true);
  }};
}
