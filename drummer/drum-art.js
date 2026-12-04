import {sizeCanvas} from './ui.js';

const ink = '#1b212d', line = '#c3cddc', blue = '#1452b2', orange = '#b64511';
export const pieces = [
  {id:'hiHat',label:'HI-HAT',x:35,y:159,r:26,metal:true},
  {id:'crash',label:'CRASH',x:75,y:92,r:27,metal:true},
  {id:'snare',label:'SNARE',x:143,y:56,r:31},
  {id:'highTom',label:'HI TOM',x:217,y:56,r:27},
  {id:'lowTom',label:'LO TOM',x:285,y:92,r:30},
  {id:'ride',label:'RIDE',x:325,y:161,r:28,metal:true},
  {id:'kick',label:'KICK',x:180,y:195,r:30}
];
const matched = new Path2D('M-10 12C-16 9 -17 1 -13 -4Q-11 -8 -7 -9Q-3 -14 1 -9Q4 -17 8 -13C14 -10 13 1 10 6Q9 10 5 13Z');
const palm = new Path2D('M7 20Q7 17 4 14Q0 11 -2 5Q-1 -1 4 -8Q4 -15 6 -17Q10 -19 10 -11Q10 -16 12 -16Q16 -17 15 -8Q16 -12 17 -11Q20 -11 19 -3Q22 -4 22 1Q23 8 15 15Q15 18 17 19Q13 24 7 20Z');
const thumb = new Path2D('M3 11Q-3 8 -5 4Q-9 0 -8 -3Q-6 -6 -2 -1Q1 2 6 4Q7 8 3 11Z');
const crease = new Path2D('M1 -9Q3 -5 3 -2M-9 0Q-9 3 -7 5M-5 -1Q-5 2 -3 4');
const palmCrease = new Path2D('M5 3Q11 1 16 5M10 -11L9 -4M15 -8L14 -2M19 -3L18 1');

function disc(ctx,x,y,r,fill,stroke,width=1) {
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
  if (fill) {ctx.fillStyle=fill;ctx.fill();}
  if (stroke) {ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
}
function segment(ctx,x,y,a,b,color,width) {
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.lineCap='round';ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
}
function glove(ctx, traditional) {
  const fill = shape => {ctx.fillStyle='#fbfbfb';ctx.fill(shape);ctx.lineWidth=1.3;ctx.strokeStyle='#484848';ctx.stroke(shape);};
  fill(traditional ? palm : matched);
  ctx.strokeStyle='#777';ctx.lineWidth=.9;ctx.stroke(traditional ? palmCrease : crease);
  if (traditional) fill(thumb);
  const cuff = new Path2D();
  cuff.roundRect(traditional ? 4 : -11, traditional ? 16 : 12,16,7,3.5);
  fill(cuff);
}

export class DrumArt {
  constructor(canvas) { this.canvas = canvas; }
  layout() {
    const rect=this.canvas.getBoundingClientRect();
    const top=Math.min(31,rect.height*.11);
    const scale=Math.max(.01,Math.min(rect.width/360,(rect.height-top)/276));
    return {rect,scale,left:(rect.width-360*scale)/2,top:top+Math.max(0,(rect.height-top-276*scale)*.25)};
  }
  pieceAt(x,y) {
    const {rect,scale,left,top}=this.layout();
    const u=(x-rect.left-left)/scale,v=(y-rect.top-top)/scale;
    return pieces.find(piece => Math.hypot(u-piece.x,v-piece.y)<piece.r+5)?.id;
  }
  render({targets,poses,impacts,strokes,traditional,assignment}) {
    const {ctx,width,height}=sizeCanvas(this.canvas);
    const {scale,left,top}=this.layout();
    const now=performance.now();
    ctx.clearRect(0,0,width,height);ctx.translate(left,top);ctx.scale(scale,scale);
    ctx.beginPath();ctx.ellipse(180,179,165,153,0,Math.PI,Math.PI*2);
    ctx.strokeStyle=line;ctx.lineWidth=.85;ctx.setLineDash([1,4]);ctx.stroke();ctx.setLineDash([]);
    for (const {id,label,x,y,r,metal} of pieces) {
      const tint = id==='crash' ? orange : blue;
      const strength=Math.max(0,1-(now-(impacts[id]?.time ?? -1e5))/170)*(impacts[id]?.force||0);
      disc(ctx,x,y+(metal?2.9:4),r,ink);
      disc(ctx,x,y,r,metal?(id==='crash'?'#fae1cd':'#e4edfb'):'#fafbfe',ink,1.05);
      if (strength) {ctx.globalAlpha=strength*.55;disc(ctx,x,y,r-.7,tint);ctx.globalAlpha=1;}
      if (metal) {
        for (const ratio of [.42,.58,.73,.91]) disc(ctx,x,y,r*ratio,null,id==='crash'?'#dca888':'#b0c3df',.65);
        disc(ctx,x,y,5,'#f8fafc',ink,.7);disc(ctx,x,y,1.7,ink);
      } else {
        disc(ctx,x,y,r-3,null,ink,.8);
        disc(ctx,x,y,r-6,null,line,.65);
        if (id!=='kick') for(let i=0;i<8;i++){
          const a=i*Math.PI/4;
          disc(ctx,x+Math.cos(a)*(r-2.8),y+Math.sin(a)*(r-2.8),1.6,ink);
        }
      }
      if (id==='kick') {
        segment(ctx,x,y+23,x+7*(1-strength),y+6*(1-strength),ink,2.1);
        disc(ctx,x,y+23,2.5,ink);disc(ctx,x+7*(1-strength),y+6*(1-strength),4,ink);
      }
      const aim = assignment===id ? orange : targets[1]===id ? blue : targets[0]===id ? ink : null;
      if (aim) disc(ctx,x,y,r+3.5,null,aim,1);
      ctx.font='600 10px ui-monospace,monospace';ctx.fillStyle=ink;ctx.textAlign='center';
      ctx.fillText(label,id==='kick'?x+43:x,id==='kick'?y+25:y+(['hiHat','ride'].includes(id)?r+15:-r-10));
    }
    for (let hand=0;hand<2;hand++) {
      const stroke=strokes[hand];
      const age=now-(stroke?.time??-1e5);
      const recent=age<150;
      const piece=pieces.find(part=>part.id===(recent?stroke.drum:targets[hand]));
      if (!piece || piece.id==='kick') continue;
      const tint=hand?blue:ink, isTraditional=!hand&&traditional;
      const angle=Math.atan2(piece.y-256,piece.x-(hand?223:137));
      const u=Math.cos(angle),v=Math.sin(angle);
      const ready=piece.r*1.18;
      const rebound=Math.max(0,Math.min(1,(age-24)/86));
      const gap=recent?ready*rebound+Math.sin(rebound*Math.PI)*5*stroke.force:ready*(1-poses[hand]);
      const tx=piece.x-u*gap,ty=piece.y-v*gap;
      const front=isTraditional?88:99;
      function drawHand(ctx) {
        ctx.save();ctx.translate(tx-u*front,ty-v*front);ctx.rotate(angle+Math.PI/2);
        if(hand)ctx.scale(-1,1);
        glove(ctx,isTraditional);ctx.restore();
      }
      if (isTraditional) drawHand(ctx);
      segment(ctx,tx-u*115,ty-v*115,tx,ty,'white',4.5);
      segment(ctx,tx-u*115,ty-v*115,tx,ty,tint,2.7);
      disc(ctx,tx,ty,3.5,tint);
      if (!isTraditional) drawHand(ctx);
    }
  }
}
