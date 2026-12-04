import {$,clamp,prefs,setupScreen,sizeCanvas} from './ui.js';
import {drawShaker} from './shaker-art.js';
import {buildSettings, choices, inks, normalizeSettings, pitchFrequency, settingsDefaults, settingsKeys} from './settings.js';

setupScreen('real 2d shaker');
const even = (length, step, accents, start=0) => Array.from({length},(_,i)=>[start+i*step,accents[i%accents.length]]);
const rhythms = [
  ['Basic','8ths',8,even(16,.5,[1.23,.58,.92,.62,1.08,.60,.86,.65])],
  ['Basic','16ths',8,even(32,.25,[1.2,.51,.81,.58,1.02,.52,.86,.62])],
  ['Basic','Offbeat',8,even(8,1,[1.2,.69,.98,.74],.5)],
  ['Basic','Triplets',8,even(24,1/3,[1.19,.56,.78,1,.57,.87])],
  ['World','Tresillo',4,[[0,1.21],[1.5,.78],[3,.97]]],
  ['World','Son Clave',8,[[0,1.23],[1.5,.79],[3,.97],[5,.88],[6,1.08]]],
  ['World','Ewe Bell',4,[[0,1.22],[2/3,.70],[4/3,.91],[5/3,.60],[7/3,.85],[3,1.05],[11/3,.66]]],
  ['World','Maqsum',4,[[0,1.24],[.5,.68],[1.5,.76],[2,1.12],[3,.73]]],
  ['World','Baião',2,even(8,.25,[1.20,.47,.87,1.27,.50,.47,.89,.51])],
  ['World','Bulería',6,[[0,1.25],[1.5,.89],[3,1.05],[4,.95],[5,1.16]]],
  ['World','Keharwa',8,even(8,1,[1.24,.87,.63,.56,.66,.51,.92,.59])],
  ['World','Rachenitsa',3.5,even(7,.5,[1.14,.55,1.02,.58,1.24,.65,.54])],
  ['Odd Meter','5/4',5,even(10,.5,[1.24,.53,.77,.58,.88,.59,1.13,.55,.81,.57])],
  ['Odd Meter','7/8',3.5,even(7,.5,[1.24,.56,.72,1.08,.56,1.12,.62])],
  ['Odd Meter','9/8',4.5,even(9,.5,[1.24,.54,1.02,.59,1.07,.53,1.14,.70,.56])],
  ['Odd Meter','11/8',5.5,even(11,.5,[1.24,.55,.76,1.07,.54,.69,1.13,.53,1.02,.61,.75])],
  ['Odd Meter','13/8',6.5,even(13,.5,[1.25,.54,.72,1.04,.56,1.12,.54,.73,1.02,.56,1.17,.63,.76])]
];
const config=track=>({...settingsDefaults,shape:track?'rounded':'rectangle',joints:track?2:1,voice:'Shaker',
                       grains:track?180:50,fill:track?'Sand':'Rice',shell:track?'Plastic':'Wood',
                       diameter:track?.4:4,palette:track?'Blue':'Monochrome'});
const states=[0,1].map(i=>{
  const state={...config(i),...prefs.get('shakerSettings'+i,{}),volume:.78,x:0,y:0,vx:0,vy:0,
    energy:0,hits:0,loop:[],loopOn:false,rhythm:-1,recording:null,armed:false,
    rhythmsClock:null,loopClock:null,lastSound:-1};
  if(typeof state.trails==='boolean')state.trails=state.trails?3:0;
  normalizeSettings(state);
  return state;
});
let selected=0, running=false, timer, bpm=clamp(Number(prefs.get('shakerBPM',92))||92,40,200);
let ctx, master, echo, hall, delay, positions, noise, messageTimer;
let motionAttached=false, lastMotion, lastMotionHit=-1, motionSeen=false, calibration=null;
let rhythmGroup='Basic';
const held=new Map(), queue=[], activeSources=new Set();
const canvas=$('#shaker-art');
const panels=[...document.querySelectorAll('.shake-pad')];
const groupButtons=['Basic','World','Odd Meter'].map(group=>{
  const button=document.createElement('button');
  button.textContent=group;
  button.addEventListener('click',()=>{rhythmGroup=group;paintRhythms();});
  $('#rhythm-groups').append(button);return button;
});
const rhythmButtons=rhythms.map(([group,label],index)=>{
  const button=document.createElement('button');
  button.textContent=label;button.dataset.group=group;
  button.addEventListener('click',()=>setRhythm(index));
  $('#rhythm-options').append(button);return button;
});
$('#rhythm-off').addEventListener('click',()=>setRhythm(-1));
function paintRhythms(){
  const index=states[selected].rhythm;
  $('#rhythm-title').textContent=index<0?'Auto Shake':`Auto Shake · ${rhythms[index][1]}`;
  $('#rhythm-off').setAttribute('aria-pressed',index<0);
  groupButtons.forEach(button=>button.setAttribute('aria-pressed',button.textContent===rhythmGroup));
  rhythmButtons.forEach((button,i)=>{
    button.hidden=button.dataset.group!==rhythmGroup;
    button.setAttribute('aria-pressed',i===index);
  });
  $('#rhythm-options').style.setProperty('--columns',rhythmGroup==='World'?2:rhythmGroup==='Odd Meter'?5:4);
}
const settings=buildSettings({
  state:()=>states[selected],
  save:saveConfig,
  testSound:async()=>{const track=selected;if(await start())pulse(track,.76,1);},
  calibrate:beginCalibration,
  setInput,
  motionStatus
});
function noteStatus(text,hold=false) {
  clearTimeout(messageTimer);$('#status').textContent=text;
  if(!hold)messageTimer=setTimeout(()=>{$('#status').textContent='';},1600);
}
function paint(){
  const state=states[selected];
  for(const button of document.querySelectorAll('.shaker-select')){
    button.setAttribute('aria-pressed',Number(button.dataset.track)===selected);
  }
  $('#engine').textContent=running?'Stop':'Start';$('#engine').setAttribute('aria-pressed',running);
  $('#tempo').textContent='BPM '+bpm;
  $('#bpm').value=bpm;
  $('#bpm').disabled=states.some(track=>track.armed||track.recording);
  const elapsed=state.recording&&ctx?(ctx.currentTime-state.recording.at)/state.recording.spb:0;
  $('#record').textContent=state.recording?`Recording ${Math.min(2,Math.floor(elapsed/4)+1)}/2`:state.armed?'Armed':'REC · 2 Bars';
  $('#record').setAttribute('aria-pressed',Boolean(state.armed||state.recording));
  $('#loop').disabled=!state.loop.length||state.armed||Boolean(state.recording);
  $('#loop').textContent=state.loopOn?'Pause':'Loop';
  $('#loop').setAttribute('aria-pressed',state.loopOn);
  $('#clear').disabled=!state.loop.length||state.armed||Boolean(state.recording);
  paintRhythms();
  settings.refresh();
}
function saveConfig(){
  const state=states[selected];
  prefs.set('shakerSettings'+selected,Object.fromEntries(settingsKeys.map(key=>[key,state[key]])));
}
$('#reroll').addEventListener('click',()=>{
  const state=states[selected],pick=list=>list[Math.floor(Math.random()*list.length)];
  for(const key of ['shape','fill','shell','joints','palette'])state[key]=pick(choices[key]);
  state.grains=pick([15,50,50,180,180]);state.trails=pick([0,0,3,5,8]);
  state.swing=.75+Math.random()*.45;state.rotation=Math.random()*.55;state.rebound=Math.random()*.55;
  if(!state.aspectLock){
    state.boxWidth=2.3+Math.random()*8;state.boxHeight=1.8+Math.random()*3.6;
  }
  normalizeSettings(state);saveConfig();paint();
});

function makeAudio(){
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio)throw Error('Web Audio unavailable');
  ctx=new Audio({latencyHint:'interactive'});
  const mix=ctx.createGain(), limiter=ctx.createDynamicsCompressor();
  limiter.threshold.value=-5;limiter.ratio.value=8;limiter.attack.value=.003;limiter.release.value=.055;
  master=ctx.createGain();mix.connect(master).connect(limiter).connect(ctx.destination);
  delay=ctx.createDelay(1.6);echo=ctx.createGain();
  const feedback=ctx.createGain();feedback.gain.value=.22;
  mix.connect(delay).connect(echo).connect(limiter);
  delay.connect(feedback).connect(delay);
  hall=ctx.createGain();
  const reverb=ctx.createConvolver(), ir=ctx.createBuffer(2,ctx.sampleRate*1.3,ctx.sampleRate);
  for(let c=0;c<2;c++){
    const data=ir.getChannelData(c);
    for(let i=0;i<data.length;i++)data[i]=(Math.random()*2-1)*Math.pow(1-i/data.length,3);
  }
  reverb.buffer=ir;mix.connect(reverb).connect(hall).connect(limiter);
  positions=states.map((state,i)=>{
    const gain=ctx.createGain();gain.gain.value=state.volume;
    if(ctx.createStereoPanner){
      const pan=ctx.createStereoPanner();pan.pan.value=i?.28:-.28;gain.connect(pan).connect(mix);
    }else gain.connect(mix);
    return gain;
  });
  noise=Array.from({length:5},()=>{
    const buffer=ctx.createBuffer(1,Math.round(ctx.sampleRate*.14),ctx.sampleRate);
    const data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    return buffer;
  });
  updateMixer();
}

function updateMixer(){
  if(!ctx)return;
  const time=ctx.currentTime;
  master.gain.setTargetAtTime(($('#master').value/100)**1.2,time,.012);
  echo.gain.setTargetAtTime($('#echo').value/100*.43,time,.012);
  hall.gain.setTargetAtTime($('#hall').value/100*.27,time,.012);
  delay.delayTime.setTargetAtTime(60/bpm*.75,time,.025);
}
for(const key of ['master','echo','hall'])$('#'+key).addEventListener('input',updateMixer);
for(let i=0;i<2;i++)$('#level-'+i).addEventListener('input',event=>{
  states[i].volume=event.target.value/100;
  positions?.[i].gain.setTargetAtTime(states[i].volume,ctx.currentTime,.012);
});

let starting;
async function start(){
  if(running&&ctx?.state==='running')return true;
  if(starting)return starting;
  starting=(async()=>{
    try {
      if(!ctx)makeAudio();
      await ctx.resume();
      if(ctx.state!=='running')throw Error('Audio is suspended');
      running=true;
      timer??=setInterval(pump,17);
      paint();return true;
    }catch{noteStatus('Audio unavailable. Tap Start to retry.');return false;}
  })().finally(()=>{starting=null;});
  return starting;
}

function voice(track, strength, when){
  if(!ctx||ctx.state!=='running')return [];
  const state=states[track], gainValue=clamp(strength,.04,1.4);
  const fillFrequency={Rice:3600,Sand:5200,Metal:6600,Stone:1900,'Glass Beads':4700}[state.fill]
    *clamp((4/state.diameter)**.13,.62,1.38);
  const shellDecay={Wood:.030,Plastic:.035,Metal:.061,Bamboo:.038,Glass:.057,Ceramic:.047,Paper:.020}[state.shell];
  const sources=[];
  const isPitched=['Synth','Piano','Strings','Sine','Water'].includes(state.voice);
  const pitchedGain=state.voice==='Strings'?.18:.23;
  if(isPitched){
    const osc=ctx.createOscillator(),gain=ctx.createGain();
    osc.type=state.voice==='Synth'?'triangle':state.voice==='Strings'?'sawtooth':'sine';
    const f=pitchFrequency(state);
    osc.frequency.setValueAtTime(state.voice==='Water'?f*.65:f,when);
    if(state.voice==='Water')osc.frequency.exponentialRampToValueAtTime(f*1.6,when+.055);
    const tail=state.voice==='Strings'?.24:state.voice==='Piano'?.18:.11;
    gain.gain.setValueAtTime(.0001,when);
    gain.gain.linearRampToValueAtTime(gainValue*pitchedGain,when+(state.voice==='Strings'?.018:.003));
    gain.gain.exponentialRampToValueAtTime(.0001,when+tail);
    osc.connect(gain).connect(positions[track]);
    osc.start(when);osc.stop(when+tail+.01);
    sources.push(osc);
  }
  if(!isPitched||state.voice==='Piano'||state.voice==='Water'){
    const count=state.voice==='Noise'?2:clamp(Math.round(1+Math.sqrt(state.grains)*gainValue/2),1,10);
    for(let i=0;i<count;i++){
      const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
      const at=when+i*.004+Math.random()*.002;
      source.buffer=noise[(Math.random()*noise.length)|0];
      source.playbackRate.value=.9+Math.random()*.22;
      filter.type=state.voice==='Noise'?'highpass':'bandpass';
      filter.frequency.value=state.voice==='Noise'?900:fillFrequency*(.83+Math.random()*.34);
      filter.Q.value=state.shell==='Metal'||state.shell==='Glass'?1.35:.7;
      const volume=gainValue*(isPitched?.13:.48)/Math.sqrt(count);
      gain.gain.setValueAtTime(.0001,at);
      gain.gain.linearRampToValueAtTime(volume,at+.001);
      const tail=shellDecay*(.65+Math.random()*.45);
      gain.gain.exponentialRampToValueAtTime(.0001,at+tail);
      source.connect(filter).connect(gain).connect(positions[track]);
      source.start(at);source.stop(at+tail+.005);sources.push(source);
      source.addEventListener('ended',()=>{filter.disconnect();gain.disconnect();},{once:true});
    }
  }
  for(const source of sources){
    activeSources.add(source);
    source.addEventListener('ended',()=>{activeSources.delete(source);source.disconnect();},{once:true});
  }
  while(activeSources.size>100){
    const oldest=activeSources.values().next().value;
    activeSources.delete(oldest);try{oldest.stop();}catch{}
  }
  return sources;
}

function pulse(track,strength,sign,tap=true){
  const now=ctx?.currentTime??0,state=states[track];
  state.energy=Math.max(state.energy,clamp(strength,0,1));
  if(tap){state.vx+=sign*(2.5+4*strength);state.vy-=1.8*strength;}
  if(running){
    voice(track,strength,now+.003);
    state.hits++;
    if(track===selected)settings.hits();
  }
  if(state.armed&&!state.recording&&running){
    state.recording={at:now,spb:60/bpm,events:[]};state.armed=false;paint();
  }
  if(state.recording){
    const {at,spb,events}=state.recording;
    const beat=(now-at)/spb;
    if(beat<8){
      const offset=tap?Math.min(7.75,Math.round(beat*4)/4):beat;
      events.push([offset,strength,sign]);
    }
  }
}

function stop(){
  if(timer)clearInterval(timer);timer=null;
  for(const source of activeSources){try{source.stop();}catch{}}
  queue.length=0;
  for(const state of states){
    state.rhythm=-1;state.loopOn=false;state.armed=false;state.recording=null;
    state.rhythmsClock=state.loopClock=null;
  }
  running=false;
  calibration=null;
  if(motionAttached){window.removeEventListener('devicemotion',deviceMove);motionAttached=false;}
  paint();
}
$('#engine').addEventListener('click',async()=>{
  if(running){stop();return;}
  const sound=start();
  if(states[selected].input==='Device Motion')requestMotion();
  await sound;
});
function cancelTrack(track,type){
  for(let i=queue.length-1;i>=0;i--){
    const item=queue[i];
    if(item.track===track&&item.type===type&&item.at>ctx.currentTime){
      for(const source of item.sources){try{source.stop();}catch{}}
      queue.splice(i,1);
    }
  }
}
const timeline=()=>({at:ctx.currentTime+.03,index:0,cycle:0});
async function setRhythm(choice){
  const track=selected,state=states[track];
  if(choice!==-1&&!(await start()))return;
  if(ctx)cancelTrack(track,'rhythm');
  state.rhythm=choice;state.rhythmsClock=choice===-1?null:timeline();
  paint();pump();
}
$('#record').addEventListener('click',async()=>{
  const state=states[selected];
  if(state.armed||state.recording){state.armed=false;state.recording=null;paint();return;}
  if(await start()){state.armed=true;paint();noteStatus('Play to start recording.');}
});
$('#loop').addEventListener('click',async()=>{
  const track=selected,state=states[track];if(!state.loop.length)return;
  if(!state.loopOn&&!(await start()))return;
  state.loopOn=!state.loopOn;
  cancelTrack(track,'loop');
  state.loopClock=state.loopOn?timeline():null;paint();pump();
});
$('#clear').addEventListener('click',()=>{
  const state=states[selected];
  if(ctx)cancelTrack(selected,'loop');
  state.loop=[];state.loopOn=false;state.loopClock=null;state.armed=false;state.recording=null;paint();
});

function scheduleTrack(track,type,clock,length,cues,now){
  if(!clock||!cues.length)return;
  const spb=60/bpm;
  let iterations=0;
  while(iterations++<48){
    const [offset,strength,direction]=cues[clock.index];
    const at=clock.at+(clock.cycle*length+offset)*spb;
    if(at>=now+.08)return;
    const sign=direction??(clock.index%2?1:-1);
    if(at>now-.1)queue.push({track,type,at,strength,sign,sources:voice(track,strength,Math.max(at,now))});
    clock.index++;
    if(clock.index===cues.length){clock.index=0;clock.cycle++;}
  }
}

function pump(){
  if(!running||ctx?.state!=='running')return;
  const now=ctx.currentTime;
  for(let i=queue.length-1;i>=0;i--){
    const item=queue[i];if(item.at>now)continue;
    const state=states[item.track];
    state.hits++;
    if(item.track===selected)settings.hits();
    state.energy=Math.max(state.energy,clamp(item.strength,0,1));
    state.vx+=item.sign*(2+3*item.strength);state.vy-=item.strength*1.5;
    queue.splice(i,1);
  }
  states.forEach((state,track)=>{
    if(state.recording&&track===selected){
      const bar=Math.min(2,Math.floor((now-state.recording.at)/state.recording.spb/4)+1);
      $('#record').textContent=`Recording ${bar}/2`;
    }
    if(state.recording&&now-state.recording.at>=8*state.recording.spb){
      const take=state.recording;
      state.loop=take.events.sort((a,b)=>a[0]-b[0]);state.recording=null;
      state.loopOn=state.loop.length>0;cancelTrack(track,'loop');
      state.loopClock=state.loopOn?{at:take.at+8*take.spb,index:0,cycle:0}:null;
      paint();
    }
    if(state.rhythm!==-1){
      const [, ,length,cues]=rhythms[state.rhythm];
      scheduleTrack(track,'rhythm',state.rhythmsClock,length,cues,now);
    }
    if(state.loopOn)scheduleTrack(track,'loop',state.loopClock,8,state.loop,now);
  });
}

function setTempo(value){
  value=clamp(value,40,200);
  if(value===bpm)return;
  const old=60/bpm;bpm=value;
  if(ctx&&running){
    const now=ctx.currentTime, next=60/bpm;
    states.forEach((state,track)=>{
      for(const [type,clock] of [['rhythm',state.rhythmsClock],['loop',state.loopClock]]){
        if(!clock)continue;
        cancelTrack(track,type);
        clock.at=now-(now-clock.at)*next/old;
        const cue=type==='loop'?state.loop:rhythms[state.rhythm][3];
        const length=type==='loop'?8:rhythms[state.rhythm][2];
        const beats=Math.max(0,(now-clock.at)/next);
        clock.cycle=Math.floor(beats/length);
        clock.index=cue.findIndex(item=>item[0]>=beats%length);
        if(clock.index<0){clock.index=0;clock.cycle++;}
      }
    });
  }
  prefs.set('shakerBPM',bpm);updateMixer();paint();pump();
}
$('#bpm').addEventListener('input',event=>setTempo(Number(event.target.value)));

function selects(track){
  selected=track;
  rhythmGroup=rhythms[states[track].rhythm]?.[0]??'Basic';
  paint();
}
for(const button of document.querySelectorAll('.shaker-select'))button.addEventListener('click',()=>selects(Number(button.dataset.track)));
canvas.addEventListener('pointerdown',event=>{selects(event.clientX-canvas.getBoundingClientRect().left>canvas.clientWidth/2?1:0);});

function padPoint(pad,event){
  const rect=pad.getBoundingClientRect();
  return [clamp((event.clientX-rect.left)/rect.width*2-1,-1,1),clamp((event.clientY-rect.top)/rect.height*2-1,-1,1)];
}
function placeMarker(pad,x,y) {
  pad.firstElementChild.style.left=(50+40*x)+'%';pad.firstElementChild.style.top=(50+40*y)+'%';
}
for(const pad of panels){
  pad.addEventListener('pointerdown',event=>{
    if(event.button!==0)return;
    start();
    const point=padPoint(pad,event);
    const [x,y]=[point[0],states[selected].horizontal?0:point[1]];
    held.set(event.pointerId,{pad,track:selected,x,y,startX:x,startY:y,time:event.timeStamp,moved:false,vx:0,vy:0});
    placeMarker(pad,x,y);pad.classList.add('held');pad.setPointerCapture(event.pointerId);
  });
  pad.addEventListener('pointermove',event=>{
    const contact=held.get(event.pointerId);if(!contact)return;
    const point=padPoint(pad,event);
    const [x,y]=[point[0],states[contact.track].horizontal?0:point[1]];
    const dx=x-contact.x,dy=y-contact.y,dt=Math.max((event.timeStamp-contact.time)/1000,.012);
    contact.x=x;contact.y=y;contact.time=event.timeStamp;contact.vx=dx/dt;contact.vy=dy/dt;
    placeMarker(pad,x,y);
    if(Math.hypot(x-contact.startX,y-contact.startY)>.08)contact.moved=true;
    if(!contact.moved)return;
    const group=[...held.values()].filter(item=>item.track===contact.track&&Math.abs(event.timeStamp-item.time)<55);
    const state=states[contact.track];
    const vx=group.reduce((sum,item)=>sum+item.vx,0)*state.swipeSensitivity;
    const vy=group.reduce((sum,item)=>sum+item.vy,0)*state.swipeSensitivity;
    const speed=Math.hypot(vx,vy);
    state.vx=clamp(vx*.8,-16,16);state.vy=clamp(vy*.65,-12,12);
    if(speed>2.7&&event.timeStamp-state.lastSound>38){
      state.lastSound=event.timeStamp;pulse(contact.track,clamp(speed/18,.11,1.25),vx>=0?1:-1,false);
    }
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'])pad.addEventListener(type,event=>{
    const contact=held.get(event.pointerId);if(!contact)return;
    held.delete(event.pointerId);
    if(![...held.values()].some(item=>item.pad===pad)){pad.classList.remove('held');placeMarker(pad,0,0);}
    if(event.type==='pointerup'&&!contact.moved){
      const force=.11+.86*Math.min(1,Math.hypot(contact.startX,contact.startY));
      start().then(ok=>{if(ok)pulse(contact.track,force,contact.startX<0?-1:1);});
    }
  });
  pad.addEventListener('click',event=>{
    if(event.detail===0)start().then(ok=>{if(ok)pulse(selected,.55,1);});
  });
}

function motionStatus(){
  const state=states[selected];
  const enabled=state.input==='Device Motion'&&Boolean(window.DeviceMotionEvent);
  return {
    available:enabled,
    calibrating:Boolean(calibration),
    message:state.input!=='Device Motion'?'Select Device Motion to calibrate.':
      state.motionMessage??(motionSeen?'Shake a few times while calibrating.':'Shake a physical device to calibrate.')
  };
}
function setInput(input){
  states[selected].input=input;saveConfig();paint();
  if(input==='Device Motion'&&running)requestMotion();
}
async function requestMotion(){
  if(motionAttached)return true;
  const Device=window.DeviceMotionEvent;
  if(!Device){noteStatus('Motion is unavailable. Use the touch pads.');return false;}
  try{
    if(Device.requestPermission&&await Device.requestPermission()!=='granted')throw Error();
    window.addEventListener('devicemotion',deviceMove);motionAttached=true;lastMotion=null;return true;
  }catch{noteStatus('Motion permission unavailable.');return false;}
}
async function beginCalibration(){
  if(calibration)return;
  const track=selected;
  const sound=start();
  if(!(await requestMotion())||!(await sound))return;
  calibration={track,peak:0};
  settings.refresh();
  setTimeout(()=>{
    if(!calibration)return;
    const {peak}=calibration;calibration=null;
    const state=states[track];
    if(peak>1){
      state.shakeSensitivity=clamp(10/peak,.6,6);
      state.motionMessage='Calibrated';
      prefs.set('shakerSettings'+track,Object.fromEntries(settingsKeys.map(key=>[key,state[key]])));
    }else state.motionMessage='No shake detected. Try again on a physical device.';
    settings.refresh();
  },1500);
}
function deviceMove(event){
  if(!running||states[selected].input!=='Device Motion')return;
  const {x,y,z}=event.acceleration??event.accelerationIncludingGravity??{};
  if(![x,y,z].every(Number.isFinite))return;
  if(!motionSeen){motionSeen=true;settings.refresh();}
  const now=performance.now(),state=states[selected];
  if(lastMotion){
    const dx=x-lastMotion.x,dy=y-lastMotion.y,dz=z-lastMotion.z,speed=Math.hypot(dx,dy,dz);
    if(calibration)calibration.peak=Math.max(calibration.peak,speed);
    else if(speed*state.shakeSensitivity>7&&now-lastMotionHit>85){
      lastMotionHit=now;pulse(selected,clamp(speed*state.shakeSensitivity/26,.14,1),dx>=0?1:-1);
    }
  }
  lastMotion={x,y,z};
}

let lastFrame=performance.now();
function draw(now){
  const dt=clamp((now-lastFrame)/1000,0,.04);lastFrame=now;
  const {ctx:art,width,height}=sizeCanvas(canvas);
  art.clearRect(0,0,width,height);
  const mid=width/2;
  art.fillStyle=selected?'#f5f8fd':'#f7f8fa';art.fillRect(selected?mid:0,30,mid,Math.max(0,height-32));
  art.strokeStyle='#c3cddc';art.beginPath();art.moveTo(mid,6);art.lineTo(mid,height-4);art.stroke();
  states.forEach((state,i)=>{
    const damping=4.7-state.rebound*2;
    state.vx=(state.vx-state.x*23*state.returnSpeed*dt)*Math.exp(-damping*dt);
    state.vy=(state.vy-state.y*24*state.returnSpeed*dt)*Math.exp(-(damping+.3)*dt);
    state.x=clamp(state.x+state.vx*dt,-1,1);state.y=clamp(state.y+state.vy*dt,-1,1);
    state.energy*=Math.exp(-4.3*dt);
    art.save();art.translate(i*mid+5,26);
    drawShaker(art,mid-10,Math.max(1,height-29),{...state,color:inks[state.palette],phase:now/1000});
    art.restore();
  });
  requestAnimationFrame(draw);
}
document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();held.clear();for(const pad of panels){pad.classList.remove('held');placeMarker(pad,0,0);}}});
paint();requestAnimationFrame(draw);
