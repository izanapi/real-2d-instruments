import {$,clamp} from './ui.js';

export const choices = {
  shape:['rectangle','rounded','oval','star','cat','apple','sunflower','banana'],
  grains:[1,2,5,15,50,180],
  voice:['Shaker','Synth','Noise','Water','Piano','Strings','Sine'],
  fill:['Rice','Sand','Metal','Stone','Glass Beads'],
  shell:['Wood','Plastic','Metal','Bamboo','Glass','Ceramic','Paper'],
  palette:['Monochrome','Orange','Blue','Pink'],
  key:['Default','C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'],
  scale:['Minor Pent.','Major Pent.','Major','Minor','Insen','Chromatic'],
  input:['Joysticks','Device Motion']
};
export const inks={Monochrome:'#1b212d',Orange:'#c15300',Blue:'#1452b2',Pink:'#b13470'};
const notes={
  'Minor Pent.':[0,3,5,7,10],'Major Pent.':[0,2,4,7,9],Major:[0,2,4,5,7,9,11],
  Minor:[0,2,3,5,7,8,10],Insen:[0,1,5,7,10],Chromatic:Array.from({length:12},(_,i)=>i)
};
const pitched=['Synth','Piano','Strings','Sine'];
const diameters={Rice:4,Sand:.4,Metal:2,Stone:5,'Glass Beads':3};

export function pitchFrequency(state) {
  const scale=notes[state.scale] ?? notes['Minor Pent.'];
  const degree=Math.min(scale.length-1, Math.floor((clamp(state.x,-1,1)+1)*scale.length/2));
  const sourceRoot={Synth:57,Strings:50,Piano:60,Sine:60}[state.voice] ?? 57;
  const baseC=state.voice==='Synth'||state.voice==='Strings'?48:60;
  const key=choices.key.indexOf(state.key)-1;
  return 440*2**(( (key<0?sourceRoot:baseC+key) + scale[degree] + (state.octaveUp?12:0) - 69 )/12);
}

export const settingsDefaults={
  boxWidth:4.5,boxHeight:3,extreme:false,aspectLock:false,diameter:4,
  gravity:1,bounce:1,joints:0,reverse:false,swing:1,returnSpeed:1,
  rotation:0,rebound:0,trails:0,key:'Default',scale:'Minor Pent.',octaveUp:false,
  input:'Joysticks',horizontal:false,swipeSensitivity:1,shakeSensitivity:2.3
};
export const settingsKeys=[...Object.keys(settingsDefaults),'shape','grains','voice','fill','shell','palette'];

function dims(state){
  return state.extreme?[[.05,100],[.05,60]]:[[.8,16],[.8,7.2]];
}
function grainRange(state){
  const boxLimit=Math.min(state.boxWidth,state.boxHeight)*10;
  const scale={cat:.65,banana:.38,star:.53,sunflower:.72,apple:.76,rounded:.90,oval:.9}[state.shape]??1;
  const max=Math.min(state.extreme?600:24,boxLimit*scale);
  return [Math.min(state.extreme?.01:.2,max),max];
}
export function normalizeSettings(state){
  const [[minW,maxW],[minH,maxH]]=dims(state);
  state.boxWidth=clamp(state.boxWidth,minW,maxW);
  state.boxHeight=clamp(state.boxHeight,minH,maxH);
  state.diameter=clamp(state.diameter,...grainRange(state));
}
function updateSetting(state,key,value){
  if(state.aspectLock&&(key==='boxWidth'||key==='boxHeight')){
    const [[minW,maxW],[minH,maxH]]=dims(state);
    const factor=clamp(value/state[key],Math.max(minW/state.boxWidth,minH/state.boxHeight),
      Math.min(maxW/state.boxWidth,maxH/state.boxHeight));
    state.boxWidth*=factor;state.boxHeight*=factor;
  }else state[key]=value;
  if(key==='fill')state.diameter=diameters[value];
  normalizeSettings(state);
}

const make=(tag,className,title)=>{
  const element=document.createElement(tag);
  if(className)element.className=className;
  if(title) element.textContent=title;
  return element;
};

export function buildSettings({state,save,testSound,calibrate,setInput,motionStatus}){
  const panel=$('#settings-panel');
  const updates=[];
  const rows=[];
  let pitch;
  function write(key,value){
    if(key==='input'){setInput(value);return;}
    updateSetting(state(),key,value);save();refresh();
  }
  function section(title,accent,summary){
    const detail=make('details');detail.style.setProperty('--section-accent',accent);
    const header=make('summary',null,title), reading=make('span','setting-reading');
    header.append(reading);
    const body=make('div','details-body');
    detail.append(header,body);panel.append(detail);rows.push(detail);
    if(summary)updates.push(()=>{reading.textContent=summary(state());});
    header.addEventListener('click',event=>{
      event.preventDefault();
      const previous=rows.find(row=>row.open);
      if(detail.open){detail.open=false;return;}
      if(previous)previous.open=false;
      if(pitch&&title!=='Sound')pitch.open=false;
      detail.open=true;
      const region=panel.closest('.control-scroll');
      requestAnimationFrame(()=>{
        const target=header.getBoundingClientRect(), viewport=region.getBoundingClientRect();
        if(target.top<viewport.top||target.bottom>viewport.bottom-85||
           (previous&&rows.indexOf(previous)<rows.indexOf(detail))){
          const motion=window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth';
          region.scrollBy({top:target.top-viewport.top,behavior:motion});
        }
      });
    });
    return body;
  }
  function group(root,key,title,columns,action){
    const heading=make('div','choice-heading',title);
    if(action)heading.append(action);
    const grid=make('div','choice-grid');
    grid.setAttribute('aria-label',title);
    grid.style.setProperty('--columns',columns);
    for(const value of choices[key]){
      const text=typeof value==='string'?value[0].toUpperCase()+value.slice(1):value;
      const button=make('button',null,text);
      button.type='button';
      button.addEventListener('click',()=>write(key,value));
      updates.push(()=>button.setAttribute('aria-pressed',state()[key]===value));
      grid.append(button);
    }
    root.append(heading,grid);
  }
  function toggle(root,key,title,disabled){
    const label=make('label','setting-switch');
    const input=make('input');input.type='checkbox';
    label.append(input,document.createTextNode(title));root.append(label);
    input.addEventListener('change',()=>write(key,input.checked));
    updates.push(()=>{input.checked=state()[key];input.disabled=Boolean(disabled?.(state()));});
  }
  function slider(root,key,title,range,step,digits,unit='',log=false){
    const box=make('div','setting-unit'), caption=make('label',null,title);
    const output=make('output');
    const input=make('input');
    input.type='range';input.id='parameter-'+key;caption.htmlFor=input.id;
    caption.append(output);box.append(caption,input);root.append(box);
    let lo,hi,logarithmic;
    input.addEventListener('input',()=>{
      const value=Number(input.value);
      write(key,logarithmic?lo*Math.exp(Math.log(hi/lo)*value/1000):value);
    });
    updates.push(()=>{
      const current=state();
      [lo,hi]=typeof range==='function'?range(current):range;
      logarithmic=log&&current.extreme&&hi>lo;
      const value=current[key];
      input.min=logarithmic?0:lo;input.max=logarithmic?1000:hi;
      input.step=logarithmic?1:step;input.disabled=hi<=lo;
      input.value=logarithmic?Math.log(value/lo)/Math.log(hi/lo)*1000:value;
      const reading=value.toFixed(current.extreme&&log?2:digits)+unit;
      output.textContent=reading;input.setAttribute('aria-valuetext',reading);
    });
  }
  const grid=(root)=>{const div=make('div','setting-grid');root.append(div);return div;};
  const box=section('Box','#42694a',s=>s.shape[0].toUpperCase()+s.shape.slice(1));
  group(box,'shape','Shape',4);
  toggle(box,'extreme','Extreme Sizes');
  const boxGrid=grid(box);
  slider(boxGrid,'boxWidth','Width',s=>dims(s)[0],.1,1,' cm',true);
  slider(boxGrid,'boxHeight','Height',s=>dims(s)[1],.1,1,' cm',true);
  toggle(box,'aspectLock','Lock Aspect Ratio');

  const grains=section('Grains','#42694a',s=>String(s.grains));
  group(grains,'grains','Grain Count',3);
  const grainGrid=grid(grains);
  slider(grainGrid,'diameter','Diameter',grainRange,.1,1,' mm',true);
  slider(grainGrid,'gravity','Gravity',[-2,2],.05,2,'×');
  slider(grainGrid,'bounce','Bounce',[0,4],.05,2,'×');

  const sound=section('Sound','#805376',s=>`${s.voice} · ${s.shell}`);
  const test=make('button','text-button','Test Sound');test.addEventListener('click',testSound);
  group(sound,'voice','Voice',3,test);
  const hitReading=make('div','track-note');sound.append(hitReading);
  pitch=make('details','pitch');
  const pitchHeader=make('summary',null,'Pitch'), pitchValue=make('span','setting-reading');
  pitchHeader.append(pitchValue);pitch.append(pitchHeader);sound.append(pitch);
  group(pitch,'key','Key',5);
  group(pitch,'scale','Scale',2);
  toggle(pitch,'octaveUp','Octave Up');
  updates.push(()=>{
    pitch.hidden=!pitched.includes(state().voice);
    if(pitch.hidden)pitch.open=false;
    pitchValue.textContent=`${state().key} · ${state().scale}${state().octaveUp?' · +1':''}`;
    hits();
  });
  function hits(){hitReading.textContent='Hits '+state().hits;}
  group(sound,'fill','Fill',3);
  group(sound,'shell','Shell',3);

  const arm=grid(section('Arm & Motion','#3e6680'));
  slider(arm,'joints','Joints',[0,4],1,0);
  toggle(arm,'reverse','Reverse Joints',s=>s.joints===0);
  slider(arm,'swing','Swing Range',[.55,1.2],.05,2,'×');
  slider(arm,'returnSpeed','Return Speed',[.5,2],.05,2,'×');
  slider(arm,'rotation','Rotation',[0,1],.05,2);
  slider(arm,'rebound','Rebound',[0,1],.05,2);

  const display=section('Display','#876125');
  slider(display,'trails','Trails',[0,8],1,0);
  group(display,'palette','Color',2);

  const input=section('Input','#3e6680');
  group(input,'input','Input Mode',2);
  toggle(input,'horizontal','Horizontal Only');
  const inputGrid=grid(input);
  slider(inputGrid,'swipeSensitivity','Swipe Sensitivity',[.2,4],.05,2,'×');
  slider(inputGrid,'shakeSensitivity','Shake Sensitivity',[.6,6],.05,2);
  const button=make('button','text-button','Calibrate Shake');
  button.addEventListener('click',calibrate);
  const motionReading=make('div','track-note');
  input.append(button,motionReading);
  updates.push(()=>{
    const info=motionStatus();
    button.disabled=!info.available||info.calibrating;
    button.textContent=info.calibrating?'Calibrating…':'Calibrate Shake';
    motionReading.textContent=info.message;
  });
  function refresh(){for(const update of updates)update();}
  return {refresh,hits};
}
