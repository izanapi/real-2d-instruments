import {$,clamp,prefs,setupScreen,bindTempo} from './ui.js';
import {DrumSound} from './sound.js';
import {DrumArt,pieces} from './drum-art.js';

setupScreen('real 2d drummer');
const grooves = [
  ['8 Beat',96,[0,8]], ['16 Beat',104,[0,3,6,8,11,14]], ['Swing',140,[0,4,8,12]],
  ['Shuffle',112,[0,8,12]], ['Latin',116,[0,6,10]], ['Bossa Nova',128,[0,6,8,14]], ['Half-Time',84,[0,6,14]]
];
const defaults = [
  ['lowTom','highTom','snare','hiHat','crash'],
  ['hiHat','highTom','lowTom','snare','ride']
];
const kits = {dry:'Dry',rock:'Rock',synth:'Synth'};
const labels = Object.fromEntries(pieces.map(({id,label})=>[id,label]));
const kit = $('#kit'), grooveMenu = $('#groove'), stage = $('.stage');
const sound = new DrumSound();
const art = new DrumArt($('#kit-art'));
let requestedKit = prefs.get('kit','dry');
if (!(requestedKit in kits)) requestedKit='dry';
let groove = clamp(Number(prefs.get('groove',0))||0,0,6);
let bpm = clamp(Number(prefs.get('bpm',grooves[groove][1]))||96,40,220);
let steps = new Set(prefs.get('steps',grooves[groove][2]));
let pads = prefs.get('pads',defaults);
if (pads.length!==2 || pads.some(bank=>bank.length!==5 || bank.some(drum=>!labels[drum]))) pads=structuredClone(defaults);
let assigned = null, assigning = false, playing = false, practice = false, clicking = false;
let anchor = 0, nextTick = 0, interval, heardUntil = 0, messageTimer;
let lastStep = -1, lastBar = 0;
const pending = [];
const impacts = {}, strokes = [null,null], targets = ['snare','hiHat'], poses = [0,0];
const touches = new Map();
const controls = {play:$('#play'),practice:$('#practice'),click:$('#click'),assign:$('#assign')};

for (const [key,title] of Object.entries(kits)) kit.add(new Option(title,key));
kit.value=requestedKit;sound.kit=requestedKit;sound.prefetch(requestedKit);
grooves.forEach(([name],i)=>grooveMenu.add(new Option(name,i)));
grooveMenu.value=groove;

function status(text, dismiss=true) {
  clearTimeout(messageTimer);
  $('#status').textContent=text;
  if(dismiss)messageTimer=setTimeout(()=>{$('#status').textContent='';},1750);
}

let loadGeneration=0;
async function unlock(selected=requestedKit, showLoading=false) {
  const revision=++loadGeneration;
  if(showLoading&&!sound.banks.has(selected))status('Loading kit…',false);
  try {
    await sound.enable(selected);
    if(revision===loadGeneration){
      sound.kit=selected;
      if($('#status').textContent==='Loading kit…')status('');
    }
    return true;
  } catch {
    if(revision===loadGeneration)status('Audio unavailable. Tap to retry.');
    return false;
  }
}
function strike(drum,force,hand) {
  const time=performance.now();
  impacts[drum]={time,force};
  if(hand!=null&&drum!=='kick'){
    strokes[hand]={time,force,drum};
    targets[hand]=drum;
  }
  if(sound.context?.state==='running'&&sound.banks.has(sound.kit))sound.hit(drum,force);
  else unlock().then(ok=>{if(ok&&performance.now()-time<400)sound.hit(drum,force);});
  requestDraw();
}
kit.addEventListener('change',()=>{
  requestedKit=kit.value;
  prefs.set('kit',requestedKit);
  unlock(requestedKit,true).then(ok=>{
    if(ok&&interval){cancelFuture(false);schedule();}
  });
});

const stepButtons = Array.from({length:16},(_,i)=>{
  const button=document.createElement('button');
  button.className='step'+(i%4===0?' beat':'');
  button.setAttribute('aria-label',`Kick, step ${i+1}`);
  button.addEventListener('click',()=>{
    steps.has(i)?steps.delete(i):steps.add(i);
    prefs.set('steps',[...steps]);cancelFuture(false);paint();schedule();
  });
  $('#steps').append(button);return button;
});

const padButtons = [];
for(let hand=0;hand<2;hand++){
  const bank=document.createElement('div');bank.className='bank '+(hand?'right':'left');
  const coords=hand?[[1,1],[2,1],[3,1],[2,2],[3,2]]:[[1,1],[2,1],[3,1],[1,2],[2,2]];
  padButtons[hand]=coords.map(([col,row],index)=>{
    const button=document.createElement('button');
    button.className='pad'+(index===(hand?0:2)?' home':'');
    button.dataset.hand=hand;button.dataset.slot=index;
    button.style.gridColumn=col;
    if(!button.classList.contains('home'))button.style.gridRow=row;
    button.addEventListener('click',event=>{
      if (assigning) { if(event.detail===0) setPad(button);return; }
      if(event.detail===0)strike(pads[hand][index],.44,hand);
    });
    bank.append(button);return button;
  });
  $('#pads').append(bank);
}
function destination(x,y) {return document.elementFromPoint(x,y)?.closest('.pad');}
function setPad(button) {
  if(!button||!assigned){status('Select a drum, then a pad.',false);return;}
  const {hand,slot}=button.dataset;
  pads[hand][slot]=assigned;
  targets[hand]=assigned;
  prefs.set('pads',pads);
  assigned=null;
  status('Select a drum, then a pad.',false);paint();requestDraw();
}
function paintPads(){
  const held=new Set([...touches.values()].map(touch=>touch.button));
  padButtons.forEach((bank,hand)=>bank.forEach((button,index)=>{
    const drum=pads[hand][index];
    button.textContent=labels[drum];
    button.setAttribute('aria-label',`${hand?'Right':'Left'} ${labels[drum]}`);
    button.classList.toggle('held',held.has(button));
    button.classList.toggle('aimed',targets[hand]===drum);
  }));
}
function moveContact(touch,event){
  const button=destination(event.clientX,event.clientY);
  if(button!==touch.button){
    if(touch.button)poses[Number(touch.button.dataset.hand)]=0;
    touch.button=button;
    touch.x=event.clientX;touch.y=event.clientY;touch.time=event.timeStamp;
    touch.vertical=touch.origin=touch.extreme=touch.direction=touch.peak=0;
    touch.struck=false;touch.lastHit=-1000;touch.rebound=false;
    if(button)targets[Number(button.dataset.hand)]=pads[button.dataset.hand][button.dataset.slot];
    paintPads();requestDraw();return;
  }
  if(!button)return;
  const dy=event.clientY-touch.y,dx=event.clientX-touch.x;
  const dt=Math.max((event.timeStamp-touch.time)/1000,1/120);
  touch.x=event.clientX;touch.y=event.clientY;touch.time=event.timeStamp;
  if(!dy||Math.abs(dx)>Math.abs(dy)*1.8)return;
  touch.vertical+=dy;
  if(!touch.direction){
    if(Math.abs(touch.vertical)<3)return;
    touch.direction=Math.sign(touch.vertical);touch.extreme=touch.vertical;
  }else if((touch.vertical-touch.extreme)*touch.direction>=0){
    touch.extreme=touch.vertical;
  }else if(Math.abs(touch.vertical-touch.extreme)>=3){
    touch.origin=touch.extreme;touch.extreme=touch.vertical;
    touch.direction*=-1;touch.peak=0;touch.struck=false;
  }
  const distance=Math.abs(touch.vertical-touch.origin);
  const hand=Number(button.dataset.hand);
  if(!touch.struck&&dy*touch.direction>0){
    touch.peak=Math.max(touch.peak,Math.hypot(dx,dy)/dt);
    if(distance>=9){
      touch.struck=true;
      const rebound=!touch.rebound&&event.timeStamp-touch.lastHit<220;
      const force=(.04+.96*Math.pow(Math.min(1,touch.peak/900),1.5))*(rebound?.88:1);
      touch.rebound=rebound;touch.lastHit=event.timeStamp;
      strike(pads[hand][button.dataset.slot],force,hand);
    }
  }
  poses[hand]=touch.direction<0?-Math.min(.85,distance/16):touch.struck?0:Math.min(1,distance/9);
  requestDraw();
}
const padArea=$('#pads');
padArea.addEventListener('pointerdown',event=>{
  const button=destination(event.clientX,event.clientY);
  if(!button||event.button!==0)return;
  if(assigning){setPad(button);return;}
  unlock();
  padArea.setPointerCapture(event.pointerId);
  const touch={button:null};
  touches.set(event.pointerId,touch);moveContact(touch,event);
});
padArea.addEventListener('pointermove',event=>{
  const touch=touches.get(event.pointerId);
  if(!touch)return;
  const samples=event.getCoalescedEvents?.();
  for(const sample of samples?.length?samples:[event])moveContact(touch,sample);
});
for(const type of ['pointerup','pointercancel','lostpointercapture'])padArea.addEventListener(type,event=>{
  const touch=touches.get(event.pointerId);
  if(!touch)return;
  if(type==='pointerup')moveContact(touch,event);
  if(touch.button)poses[Number(touch.button.dataset.hand)]=0;
  touches.delete(event.pointerId);paintPads();requestDraw();
});

const artCanvas=$('#kit-art');
let canvasTouch=null;
artCanvas.addEventListener('pointerdown',event=>{
  const drum=art.pieceAt(event.clientX,event.clientY);
  if(!drum||event.button!==0)return;
  if(assigning){assigned=drum;status(`${labels[drum]} · choose a pad`,false);requestDraw();}
  else unlock();
  canvasTouch={id:event.pointerId,drum,y:event.clientY,hit:false};
  artCanvas.setPointerCapture(event.pointerId);
});
artCanvas.addEventListener('pointermove',event=>{
  if(assigning||canvasTouch?.id!==event.pointerId||canvasTouch.hit)return;
  if(Math.abs(event.clientY-canvasTouch.y)>9){
    canvasTouch.hit=true;
    strike(canvasTouch.drum,.58,targets[1]===canvasTouch.drum?1:0);
  }
});
artCanvas.addEventListener('pointerup',event=>{
  if(canvasTouch?.id!==event.pointerId)return;
  if(assigning){
    const button=destination(event.clientX,event.clientY);if(button)setPad(button);
  } else if(!canvasTouch.hit)strike(canvasTouch.drum,.44,targets[1]===canvasTouch.drum?1:0);
  canvasTouch=null;
});
artCanvas.addEventListener('pointercancel',()=>{canvasTouch=null;});
controls.assign.addEventListener('click',()=>{
  assigning=!assigning;assigned=null;
  stage.classList.toggle('assigning',assigning);
  status(assigning?'Select a drum, then a pad.':'',false);paint();requestDraw();
});

function paint(){
  paintPads();
  for(const [name,enabled] of Object.entries({play:playing,practice,click:clicking,assign:assigning})){
    controls[name].setAttribute('aria-pressed',enabled);
  }
  controls.play.setAttribute('aria-label',playing?'Stop beat':'Play beat');
  $('#tempo').textContent=bpm+' BPM';
  $('#tempo').setAttribute('aria-label','Tempo, '+bpm+' BPM. Drag or use arrow keys.');
  const fill=playing&&practice&&lastBar===4;
  stepButtons.forEach((button,i)=>{
    button.classList.toggle('on',steps.has(i));
    button.classList.toggle('muted',fill);
    button.classList.toggle('playhead',playing&&lastStep===i);
    button.setAttribute('aria-pressed',steps.has(i));
  });
  const cue=$('#cue');
  cue.hidden=!playing||!practice||lastBar===0;
  cue.classList.toggle('fill',lastBar>=3);
  cue.textContent=lastBar+'/4'+(lastBar===3?'  FILL NEXT':lastBar===4?'  FILL':'');
}

let frame=0;
function requestDraw(){if(!frame)frame=requestAnimationFrame(draw);}
function draw(){
  frame=0;
  art.render({targets,poses,impacts,strokes,assignment:assigned,traditional:practice&&(groove===2||groove===3)});
  if(Object.values(impacts).some(hit=>performance.now()-hit.time<190))requestDraw();
}
new ResizeObserver(requestDraw).observe(stage);

function drumNotes(tick,bar){
  const t=tick%48, beat=t%12===0;
  const out=[];
  if(clicking&&beat)out.push(['metronome',t===0?.84:.5]);
  if(!playing||(practice&&bar===4))return out;
  if(t%3===0&&steps.has(t/3))out.push(['kick',.84]);
  if(!practice)return out;
  let hat,snare,metal='hiHat';
  switch(groove){
    case 0: hat=t%6===0?(beat?.48:.34):0;snare=t===12||t===36?.62:0;break;
    case 1: hat=t%3===0?[.54,.24,.38,.27][(t/3)%4]:0;snare=t===12||t===36?.62:0;break;
    case 2: metal='ride';hat=beat?.42:t===20||t===44?.29:0;snare=t===12||t===36?.32:0;break;
    case 3: hat=beat?.53:t%12===8?.35:0;snare=t===12||t===36?.68:0;break;
    case 4: hat=t%6===0?(beat?.35:.45):0;snare=(bar%2?[0,18,36]:[12,24]).includes(t)?.49:0;break;
    case 5: hat=t%6===0?(beat?.35:.27):0;snare=(bar%2?[0,18,30]:[6,18,36]).includes(t)?.36:0;break;
    case 6: hat=t%6===0?(beat?.46:.29):0;snare=t===24?.68:0;break;
  }
  if(hat)out.push([metal,hat]);
  if(snare)out.push(['snare',snare]);
  return out;
}

const tickSeconds=()=>60/bpm/12;
function schedule(){
  if(!interval||sound.context?.state!=='running')return;
  const now=sound.context.currentTime;
  while(pending.length&&pending[0].at<=now){
    const item=pending.shift();
    heardUntil=item.tick+1;
    if(playing){
      if(item.tick%3===0)lastStep=item.tick%48/3;
      lastBar=item.bar;
      for(const [drum,force] of item.notes)if(drum!=='metronome')impacts[drum]={force,time:performance.now()};
    }
    paint();requestDraw();
  }
  while(anchor+nextTick*tickSeconds()<now+.075){
    const tick=nextTick++;
    const at=anchor+tick*tickSeconds();
    if(at<now-.1)continue;
    const bar=Math.floor(tick/48)%4+1;
    const notes=drumNotes(tick,bar);
    const sources=notes.map(([drum,force])=>sound.hit(drum,force,Math.max(now,at))).filter(Boolean);
    pending.push({tick,at,bar,notes,sources});
  }
}
function cancelFuture(all){
  if(!interval)return;
  const now=sound.context.currentTime;
  if(!all){
    // Mark notes whose start time has passed before re-queuing future events.
    while(pending.length&&pending[0].at<=now)heardUntil=pending.shift().tick+1;
    if(pending.length)nextTick=pending[0].tick;
  }
  for(const item of pending)for(const source of item.sources){try{source.stop();}catch{}}
  pending.length=0;
}
function updatePulse(join=false){
  if(!playing&&!clicking){
    cancelFuture(true);clearInterval(interval);interval=null;lastStep=-1;lastBar=0;paint();return;
  }
  if(interval&&join){
    cancelFuture(false);
    const now=sound.context.currentTime;
    const following=Math.max(0,Math.floor((now-anchor)/(12*tickSeconds()))+1)*12;
    anchor+=following*tickSeconds();
    nextTick=heardUntil=0;
  }
  if(!interval){
    anchor=sound.context.currentTime+.009;nextTick=heardUntil=0;
    interval=setInterval(schedule,16);
  }
  cancelFuture(false);schedule();paint();requestDraw();
}
function setTempo(value){
  value=clamp(value,40,220);
  if(value===bpm)return;
  const now=sound.context?.currentTime||0;
  const position=(now-anchor)/tickSeconds();
  cancelFuture(false);
  bpm=value;prefs.set('bpm',bpm);
  if(interval){
    if(position>=0)anchor=now-position*tickSeconds();
    nextTick=Math.max(heardUntil,Math.ceil(Math.max(0,position)));
  }
  paint();schedule();
}
$('#tempo-down').addEventListener('click',()=>setTempo(bpm-1));
$('#tempo-up').addEventListener('click',()=>setTempo(bpm+1));
bindTempo($('#tempo'),()=>bpm,setTempo);
controls.play.addEventListener('click',async()=>{
  if(playing){playing=false;lastStep=-1;lastBar=0;updatePulse();return;}
  if(await unlock(requestedKit,true)){playing=true;updatePulse(Boolean(interval));}
});
controls.click.addEventListener('click',async()=>{
  if(clicking){clicking=false;updatePulse();return;}
  if(await unlock(requestedKit,true)){clicking=true;updatePulse();}
});
controls.practice.addEventListener('click',()=>{
  practice=!practice;cancelFuture(false);paint();schedule();requestDraw();
});
grooveMenu.addEventListener('change',()=>{
  groove=Number(grooveMenu.value);steps=new Set(grooves[groove][2]);
  prefs.set('groove',groove);prefs.set('steps',[...steps]);cancelFuture(false);
  setTempo(grooves[groove][1]);paint();schedule();requestDraw();
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){playing=clicking=false;updatePulse();}
});
paint();requestDraw();
