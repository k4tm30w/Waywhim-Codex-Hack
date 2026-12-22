import { rng } from './models.js';

export const paperWidth=390, paperHeight=520;
const random=rng(2723);
const pale='#a0c7fa', soft='#6496cd', fine='#3d659b', light='#d0e4ff';
const segments=[];

function line(ctx,a,b,color=soft,w=.68,alpha=.82){
  const [x,y]=a,[u,v]=b;
  const d=Math.hypot(u-x,v-y);
  if(d<.2) return;
  const wobble=(random()-.5)*Math.min(2,d*.047);
  ctx.beginPath();
  ctx.moveTo(x,y);
  ctx.quadraticCurveTo((x+u)/2+(v-y)/d*wobble,(y+v)/2-(u-x)/d*wobble,u,v);
  ctx.globalAlpha=alpha*(.87+random()*.13);
  ctx.strokeStyle=color;
  ctx.lineWidth=w;
  ctx.stroke();
  if(w>.80&&d>18){
    ctx.globalAlpha=alpha*.24;
    ctx.lineWidth=.40;
    ctx.beginPath();
    ctx.moveTo(x+(v-y)/d*1.4,y-(u-x)/d*1.4);
    ctx.quadraticCurveTo((x+u)/2+wobble,(y+v)/2-.65,u+(v-y)/d*1.4,v-(u-x)/d*1.4);
    ctx.stroke();
  }
  segments.push([x,y,u,v,d]);
}
function poly(ctx,pts,color=soft,w=.68,close=false,alpha=.82){
  for(let i=1;i<pts.length;i++) line(ctx,pts[i-1],pts[i],color,w,alpha);
  if(close) line(ctx,pts[pts.length-1],pts[0],color,w,alpha);
}
function surface(ctx,corners,fill='#10233f',outline=pale,width=.84){
  ctx.beginPath();
  corners.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
  ctx.closePath();
  ctx.globalAlpha=.93;
  ctx.fillStyle=fill;
  ctx.fill();
  poly(ctx,corners,outline,width,true);
}
const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
function rect(ctx,p,u0,v0,u1,v1,color=pale,w=.63){
  poly(ctx,[p(u0,v0),p(u1,v0),p(u1,v1),p(u0,v1)],color,w,true);
}
function plane(corners){
  const [a,b,c,d]=corners;
  return (u,v)=>mix(mix(a,b,u),mix(d,c,u),v);
}
function hatch(ctx,p,u,v,w,h,count){
  for(let i=0;i<count;i++){
    const f=i/(count-1);
    line(ctx,p(u+w*f,v+h),p(u+w*Math.min(1,f+.30),v+h*(f>.7?.25:0)),fine,.44,.78);
  }
}
function block(ctx,corners,cols,rows,options={}){
  surface(ctx,corners,options.fill,options.outline,options.weight);
  const p=plane(corners);
  for(let j=0;j<=rows;j++){
    const y=.055+j/rows*.875;
    line(ctx,p(0,y),p(1,y),j===0?pale:soft,j===0?.92:.57);
    line(ctx,p(0,y+.013),p(1,y+.013),fine,.44);
  }
  for(let i=0;i<cols;i++){
    const u=(i+.18)/cols, v=(i+.82)/cols;
    for(let j=0;j<rows;j++){
      const y=.075+j/rows*.875, h=.60/rows;
      rect(ctx,p,u,y,v,y+h,j===0?pale:soft,.66);
      if((i+j)%3!==1) line(ctx,p((u+v)/2,y),p((u+v)/2,y+h),fine,.49);
      if((i+j)%4===0) hatch(ctx,p,u,y,v-u,h,4);
    }
  }
}
function street(ctx){
  const horizon=[195,299];
  for(let i=0;i<8;i++){
    const x=-95+i*75;
    line(ctx,[x,469],mix([x,469],horizon,.83),fine,i%3===0?1:.58,.60);
  }
  for(const [y,x0,x1] of [[443,12,372],[466,31,300],[423,34,352],[405,70,322],[391,102,323],[378,111,284]]){
    line(ctx,[x0,y],[x1,y-3],fine,.52,.65);
  }
  for(let i=0;i<9;i++){
    const a=i/9, b=(i+.48)/9;
    poly(ctx,[mix([39,426],[338,431],a),mix([39,426],[338,431],b),
      mix([100,397],[321,401],b),mix([100,397],[321,401],a)],soft,.55,true,.63);
  }
}
function foliage(ctx,x,y,s){
  line(ctx,[x,y+4],[x-2*s,y-41*s],soft,.97);
  for(let i=0;i<14;i++){
    const a=i*2.39996,r=(i%4)*4*s;
    const px=x+Math.cos(a)*r, py=y-44*s+Math.sin(a)*r*.72;
    poly(ctx,[[px-7*s,py+3*s],[px-4*s,py-3*s],[px+1*s,py-6*s],[px+6*s,py-2*s],
      [px+8*s,py+4*s],[px+3*s,py+6*s]],i%3===0?pale:soft,.51,false,.70);
  }
  for(let i=0;i<4;i++) line(ctx,[x,y-19*s-i*5*s],[x-(i%2?1:-1)*(4+i*2)*s,y-37*s-i*3*s],fine,.59);
}
function raceRoad(ctx){
  block(ctx,[[113,162],[153,158],[154,302],[113,300]],4,9,{fill:'#0f203c',outline:soft});
  block(ctx,[[248,151],[280,160],[282,292],[246,283]],4,8,{fill:'#0e203b',outline:soft});
  block(ctx,[[271,179],[318,199],[318,315],[271,297]],6,7,{fill:'#112542',outline:soft});
  block(ctx,[[24,216],[176,258],[176,367],[24,408]],7,2);
  block(ctx,[[24,216],[-24,243],[-24,419],[24,408]],3,3,{fill:'#122642'});
  block(ctx,[[213,269],[349,229],[349,386],[213,362]],8,3);
  block(ctx,[[349,229],[390,243],[390,402],[349,386]],4,3,{fill:'#0c1a33'});
  for(const [a,b,c] of [
    [[15,219],[27,202],[183,252]], [[206,264],[338,216],[359,226]],
    [[18,307],[26,301],[176,315]], [[213,314],[349,297],[389,302]],
  ]) poly(ctx,[a,b,c],light,1.05);
  for(const [corners,count] of [[[[24,318],[176,319],[176,366],[24,405]],7],
    [[[213,324],[349,314],[349,385],[213,363]],8]]){
    const p=plane(corners);
    for(let i=0;i<count;i++){
      const a=i/count,b=(i+.86)/count,m=(a+b)/2;
      poly(ctx,[p(a,.99),p(a,.36),p(a+.025,.18),p(m,.08),p(b-.02,.18),p(b,.36),p(b,.99)],pale,.72);
      line(ctx,p(m,.12),p(m,.99),fine,.56);
      line(ctx,p(a,.57),p(b,.57),soft,.58);
      hatch(ctx,p,a,.63,(b-a)*.48,.32,5);
    }
  }
  poly(ctx,[[49,379],[49,300],[54,287],[77,285]],pale,1.1);
  line(ctx,[72,284],[81,286],light,1.55);
  foliage(ctx,36,402,.91);
  foliage(ctx,365,405,1.16);
  foliage(ctx,194,366,.49);
}
function mall(ctx){
  block(ctx,[[277,156],[337,162],[338,318],[277,281]],5,10,{fill:'#101f3a',outline:soft});
  block(ctx,[[101,171],[143,174],[147,286],[101,317]],3,8,{fill:'#0d213b',outline:soft});
  const podium=[[42,254],[287,227],[287,390],[42,384]];
  block(ctx,podium,13,3,{fill:'#132644',outline:light,weight:1.22});
  const side=[[287,227],[378,255],[378,369],[287,390]];
  block(ctx,side,8,3,{fill:'#0f213d',outline:pale,weight:1.1});
  const glass=[[73,222],[277,197],[277,308],[73,321]];
  surface(ctx,glass,'#152b4b',light,1.1);
  const g=plane(glass);
  for(let i=0;i<=18;i++){
    const x=i/18;
    line(ctx,g(x,0),g(x,1),i%3===0?pale:soft,i%3===0?.78:.45);
  }
  for(let i=0;i<=7;i++){
    line(ctx,g(0,i/7),g(1,i/7),i%3===0?pale:soft,i%3===0?.84:.47);
  }
  for(let i=0;i<7;i++){
    hatch(ctx,g,.04+i*.135,(i%3)*.21+.08,.108,.23,5);
  }
  poly(ctx,[[67,222],[277,196],[312,201],[285,209],[72,235]],light,.91,true);
  const entry=[[129,334],[258,327],[261,384],[125,383]];
  surface(ctx,entry,'#09182f',pale,.95);
  const p=plane(entry);
  for(let i=0;i<=7;i++) line(ctx,p(i/7,0),p(i/7,1),soft,.68);
  for(let j=0;j<3;j++) line(ctx,p(0,j/3),p(1,j/3),soft,.59);
  surface(ctx,[[112,344],[254,335],[278,345],[115,359]],'#1c3b5d',light,1.12);
  poly(ctx,[[115,359],[115,389],[126,391],[126,357]],pale,.71);
  poly(ctx,[[268,348],[268,389],[257,390],[257,351]],pale,.71);
  for(let i=0;i<12;i++) line(ctx,[121+i*13,360-i*.89],[121+i*13,364-i*.89],pale,.69);
  for(const [x,y,s] of [[44,393,1.25],[61,392,.74],[316,393,.93],[346,399,1.22],[375,392,.91]]) foliage(ctx,x,y,s);
}
export function inkDrawing(stop){
  const source=document.createElement('canvas');
  source.width=paperWidth*2;
  source.height=paperHeight*2;
  const ctx=source.getContext('2d');
  ctx.scale(2,2);
  ctx.lineCap='round';
  segments.length=0;
  street(ctx);
  if(stop===1) mall(ctx);
  else raceRoad(ctx);
  for(let i=0;i<170;i++){
    const x=random()*390,y=132+random()*329;
    ctx.globalAlpha=.11+random()*.36;
    ctx.fillStyle=i%13===0?pale:fine;
    ctx.fillRect(x,y,i%13===0?1:.6,i%13===0?1:.6);
  }
  return {source,segments:segments.slice()};
}
