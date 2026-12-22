import * as T from 'three';
import { at, bearingOf } from './race.js';
import { TAU, bake, ball, beam, box, cream, cyl, group, horse, mesh, rng, shadow, shape, tree } from './models.js';

const gold='#ffd18a', light='#ffe1a4', coral='#e4776c', plum='#49324d', teal='#326d70';
const bulb=(p,c,x,y,z,r=.063)=>ball(p,c,x,y,z,r,r,r,true);
const shadeCanvas=document.createElement('canvas');
shadeCanvas.width=shadeCanvas.height=64;
const ctx=shadeCanvas.getContext('2d');
const glow=ctx.createRadialGradient(32,32,0,32,32,32);
glow.addColorStop(0,'rgba(255,255,255,.69)');
glow.addColorStop(.26,'rgba(255,255,255,.28)');
glow.addColorStop(1,'rgba(255,255,255,0)');
ctx.fillStyle=glow;
ctx.fillRect(0,0,64,64);
const glowMap=new T.CanvasTexture(shadeCanvas);
function halo(p,c,x,y,z,size,opacity=.5){
  const sprite=new T.Sprite(new T.SpriteMaterial({map:glowMap,color:c,transparent:true,opacity,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false}));
  sprite.position.set(x,y,z);
  sprite.scale.set(size,size,1);
  p.add(sprite);
}
function canopy(p,r,h,n,a,b,overhang=.30){
  for(let i=0;i<n;i++){
    const angle=i/n*TAU, next=(i+1)/n*TAU;
    const x=Math.cos(angle)*r,z=Math.sin(angle)*r,u=Math.cos(next)*r,v=Math.sin(next)*r;
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute([
      0,h,0,u,0,v,x,0,z,x,0,z,u,0,v,u,-overhang,v,x,0,z,u,-overhang,v,x,-overhang,z,
    ],3));
    geo.computeVertexNormals();
    const c=i%2?a:b;
    const m=mesh(p,geo,c,0,0,0);
    m.material.side=T.DoubleSide;
    beam(p,'#f2b87f',[x,0,z],[u,0,v],.032,true);
    bulb(p,light,x,-.045,z,.042);
  }
}
function shop(p,x,z,w,h,c){
  box(p,c,x,h/2,z,w,h,1.45);
  box(p,'#43344d',x,h+.02,z,w+.14,.25,1.62);
  box(p,'#e3a97a',x,h*.63,z+.79,w+.06,.12,.08);
  box(p,'#c48967',x,.13,z+.8,w+.10,.22,.14);
  for(const direction of [-1,1]){
    const dx=x+direction*w*.237;
    box(p,'#4b3547',dx,h*.79,z+.775,w*.25,.66,.02);
    box(p,'#edaa67',dx,h*.79,z+.795,w*.18,.48,.03,true);
    box(p,'#84504d',dx,h*.79,z+.83,.031,.51,.04);
    box(p,'#f1ba85',dx,h*.70,z+.83,w*.27,.075,.15);
  }
  box(p,'#654655',x,.63,z+.81,w*.7,1.05,.08);
  box(p,'#ba7652',x,.71,z+.865,w*.62,.66,.04,true);
  for(let i=0;i<8;i++){
    const slat=box(p,i%2?cream:'#ba5262',x+(i-3.5)*w*.111,h*.53,z+1.02,w*.111,.055,.55);
    slat.rotation.x=.25;
  }
}
function tent(p,x,z,r,c){
  const g=group(p,x,1.57,z);
  g.scale.set(r,1,r);
  for(let i=0;i<10;i++){
    const a=i/10*TAU,b=(i+1)/10*TAU;
    if(i===2) continue;
    const x1=Math.cos(a),z1=Math.sin(a),x2=Math.cos(b),z2=Math.sin(b);
    const wall=box(g,i%2?c:'#e9b587',(x1+x2)*.5,-.82,(z1+z2)*.5,.635,1.54,.035);
    wall.rotation.y=-Math.atan2(z2-z1,x2-x1);
  }
  cyl(g,'#974d59',0,-.05,0,1.05,.115);
  canopy(g,1.15,1.0,16,c,'#f8cc9d',.20);
  beam(g,gold,[0,.98,0],[0,1.35,0],.03,true);
  shape(g,coral,[[0,0],[.37,.06],[0,.20]],0,1.15,0,.015);
}
// First-person layout around a stationary viewer (see race.js for the bearing convention).
const rad=Math.PI/180;
function site(p,bearing,distance,y=0){
  const [x,z]=at(bearing,distance);
  const g=group(p,x,y,z);
  g.rotation.y=-bearing*rad;
  return g;
}
function gateway(still,scene,bearing,distance){
  // New World entrance: twin pylons, a lit arch and festoons, Jalan Besar shophouses beyond.
  const g=site(still,bearing,distance);
  for(const x of [-2.7,2.7]){
    box(g,'#8f5b73',x,2.1,0,.9,4.2,.9);
    box(g,'#f1ba85',x,4.32,0,1.1,.24,1.1);
    cyl(g,'#a3556b',x,4.75,0,.32,.62);
    bulb(g,gold,x,5.2,0,.17);
    for(let k=0;k<7;k++) bulb(g,k%2?light:'#ff9b8c',x+(x<0?.47:-.47),.5+k*.56,.48,.055);
  }
  const arc=[];
  for(let i=0;i<=22;i++){
    const a=i/22*Math.PI;
    arc.push([-Math.cos(a)*2.7,4.1+Math.sin(a)*1.25,.1]);
    if(i) beam(g,'#c17e83',arc[i-1],arc[i],.16,true);
    bulb(g,i%2?gold:'#ffa4aa',arc[i][0],arc[i][1]+.12,.22,.075);
  }
  box(g,'#43344d',0,4.55,.18,3.6,.62,.1);
  box(g,'#edaa67',0,4.55,.24,3.2,.36,.04,true);
  for(let i=0;i<9;i++) bulb(g,light,(i-4)*.38,4.92,.26,.05);
  const line=[];
  for(let i=0;i<19;i++){
    const x=(i-9)*.3,y=3.3-.32*Math.cos((i-9)/9*Math.PI/2);
    line.push([x,y,.45]);
    if(i) beam(g,'#76536a',line[i-1],line[i],.017,true);
    bulb(g,i%3===0?'#ff9b8c':light,x,y-.055,.45,.06);
  }
  const [x,z]=at(bearing,distance);
  halo(scene,'#ffa04f',x,4.6,z+.6,5.2,.46);
  for(let i=-6;i<=6;i++){
    const street=site(still,bearing+i*4.6,distance+7.5);
    shop(street,0,0,1.75,2.5+Math.abs(Math.sin(i*1.7))*1.1,['#8f5b73','#536674','#a16978','#996653','#6d627b'][(i+10)%5]);
  }
}
export function night(scene) {
  const still=group(scene), random=rng(1934);
  box(still,'#4b435e',0,-.35,0,115,.65,110);
  // Cobbled fairground floor all around the viewer.
  for(let j=-22;j<=22;j++) for(let i=-22;i<=22;i++){
    const x=i*.59+(j%2)*.27,z=j*.61;
    if(Math.hypot(x,z)>13.6) continue;
    const tones=['#805d70','#876375','#72566d','#916c77'];
    box(still,tones[Math.floor(random()*tones.length)],x,.018,z,.565,.016,.584);
  }
  // Distant stars and a moon over the wheel.
  for(let i=0;i<160;i++){
    const [x,z]=at(random()*360,52+random()*18);
    bulb(still,i%4===0?'#e6bcbf':'#b9bed5',x,9+random()*33,z,.031+random()*.095);
  }
  const [mx,mz]=at(196,44);
  ball(still,'#ffdcab',mx,19,mz,1.6,1.6,1.6,true);
  halo(scene,'#db8b7e',mx,19,mz,7,.45);

  // N 0°: entrance gate.  ENTRANCE bearing / distance are exported via landmarks below.
  gateway(still,scene,0,11.5);

  // E 100°: carousel.
  const [cx,cz]=at(100,8.2);
  const carousel=group(still,cx,0,cz);
  cyl(carousel,'#9b5572',0,.19,0,2.58,.36);
  cyl(carousel,'#dbaa85',0,.39,0,2.51,.12);
  cyl(carousel,'#6b5066',0,.48,0,2.43,.12);
  cyl(carousel,'#a9616a',0,1.91,0,.22,2.85);
  cyl(carousel,'#a3556b',0,3.15,0,2.48,.24);
  canopy(group(carousel,0,3.35,0),2.60,1.34,20,'#b65269','#f6cf9b',.27);
  bulb(carousel,gold,0,4.76,0,.12);
  for(let i=0;i<40;i++){
    const a=i/40*TAU;
    bulb(carousel,i%2?gold:'#ffb49c',2.47*Math.cos(a),3.15,2.47*Math.sin(a),.051);
  }
  const carouselSpin=group(scene,cx,.50,cz);
  const riders=[];
  for(let i=0;i<7;i++){
    const a=i/7*TAU;
    const pole=group(carouselSpin,1.72*Math.cos(a),0,1.72*Math.sin(a));
    cyl(pole,'#e6af72',0,1.29,0,.034,2.59);
    const h=horse(pole,['#f3cda1','#aa6670','#deb382'][i%3],['#4d8380','#be677a'][i%2],0,0,.66,false);
    h.root.rotation.y=-a-Math.PI/2;
    h.animate(0,i*1.8);
    riders.push(h.root);
  }

  // SW 220°: Ferris wheel. Built at the origin so it bakes as one animated part, then placed.
  const wheelBearing=220,wheelDistance=15.5,wheelY=5.61,radius=3.91;
  const [wx,wz]=at(wheelBearing,wheelDistance);
  const wheel=group(scene);
  for(const z of [-.37,.37]){
    mesh(wheel,new T.TorusGeometry(radius,.058,7,72),'#a6647f',0,0,z);
    mesh(wheel,new T.TorusGeometry(radius-.14,.036,6,72),'#db9a83',0,0,z);
    for(let i=0;i<72;i++){
      const a=i/72*TAU;
      bulb(wheel,i%3===0?'#ff9a85':light,radius*Math.cos(a),radius*Math.sin(a),z+.026,i%6===0?.071:.048);
    }
    for(let i=0;i<12;i++){
      const a=i/12*TAU;
      beam(wheel,'#d7a680',[0,0,z],[Math.cos(a)*radius,Math.sin(a)*radius,z],.035,true);
      for(let k=1;k<6;k++){
        const r=k*.6;
        bulb(wheel,k%2?gold:'#ffa4aa',r*Math.cos(a),r*Math.sin(a),z+.046,.045);
      }
    }
  }
  bake(wheel,true);
  const wheelSite=site(scene,wheelBearing,wheelDistance,wheelY);
  wheelSite.add(wheel);
  const frame=site(still,wheelBearing,wheelDistance);
  for(const z of [-.55,.61]){
    for(const x of [-2.45,2.45]){
      beam(frame,'#785471',[x,.15,z],[0,wheelY,z],.135,true);
      beam(frame,'#c17e83',[x+.087,.15,z+.095],[.087,wheelY,z+.095],.045,true);
    }
    box(frame,'#b77575',0,.15,z,5.15,.29,.33);
  }
  beam(frame,'#e6a889',[0,wheelY,-.70],[0,wheelY,.80],.30,true);
  ball(frame,light,0,wheelY,.84,.224,.224,.122,true);
  const hub=new T.Vector3(0,wheelY,.89).applyMatrix4(frame.updateMatrixWorld(true)||frame.matrixWorld);
  halo(scene,'#ff9468',hub.x,hub.y,hub.z,2.10,.52);
  const gondolas=[];
  for(let i=0;i<12;i++){
    const gondola=group(wheelSite);
    const paint=['#b85b74','#6f88a1','#b78b5b'][i%3];
    beam(gondola,'#c69b8d',[0,.03,0],[0,-.49,0],.041,true);
    box(gondola,paint,0,-.68,0,.56,.32,.49);
    box(gondola,'#f5c794',0,-.51,0,.59,.064,.50);
    box(gondola,light,0,-.63,.252,.39,.064,.025,true);
    canopy(gondola,.38,.16,8,paint,'#e6a88f',.07);
    gondolas.push(gondola);
  }

  // Tents: opera stage (55°), boxing booth (160°), fortune teller (330°).
  for(const [b,d,r,c] of [[55,10.5,1.25,'#ad4d63'],[160,10.8,1.15,'#9160a0'],[332,8.6,.9,'#9160a0']]){
    const [x,z]=at(b,d);
    tent(still,x,z,r,c);
    shadow(scene,x,z,r*4,r*2.6,.93);
    halo(scene,'#ffa04f',x,1.48,z,4.4*r,.42);
  }
  shadow(scene,cx,cz,5,3,.93);
  halo(scene,'#ffa04f',cx,1.48,cz,4.8,.42);

  // W 285°: arc of game booths and food stalls facing the viewer.
  for(let i=0;i<7;i++){
    const row=site(still,262+i*7.5,10.2);
    shop(row,0,0,1.24,2.35+random()*.6,i%2?'#536674':'#a16978');
  }

  // Lamp posts around the plaza, between the attractions.
  for(const b of [28,78,130,190,250,310]){
    const [x,z]=at(b,6.2);
    cyl(still,'#725566',x,1.23,z,.047,2.46);
    box(still,'#826a79',x,2.50,z,.35,.37,.33);
    bulb(still,light,x,2.63,z,.127);
    halo(scene,'#ffa04f',x,2.63,z,1.20,.5);
  }
  // Strolling crowd, kept clear of the viewer and of every attraction footprint.
  const avoid=[[cx,cz,3.1],[...at(55,10.5),2],[...at(160,10.8),1.9],[...at(332,8.6),1.6],[wx,wz,3.4]];
  for(let i=0;i<60;i++){
    const [x,z]=at(random()*360,3.4+random()*8);
    if(avoid.some(([ax,az,r])=>Math.hypot(x-ax,z-az)<r)) continue;
    const h=.57+random()*.52;
    const coat=['#d08c88','#e0aa7b','#799498','#a991b0','#545176'][i%5];
    ball(still,coat,x,h*.58,z,h*.16,h*.29,h*.13);
    ball(still,['#d2a887','#ad775e','#825448'][i%3],x,h*.89,z,h*.11,h*.12,h*.11);
    for(const q of [-1,1]) beam(still,'#4a3c54',[x+q*h*.07,h*.40,z],[x+q*h*.104,.05,z+q*.041],h*.058,true);
  }
  for(let i=0;i<10;i++){
    const [x,z]=at(345+random()*40,16+random()*4);
    tree(still,x,z,1.5,random,true);
  }
  bake(still);

  const landmarks=[
    new T.Vector3(...[at(0,11.5)].map(([x,z])=>[x,4.2,z])[0]),
    new T.Vector3(cx,2.2,cz),
    new T.Vector3(wx,wheelY,wz),
    new T.Vector3(...[at(0,11.5)].map(([x,z])=>[x,4.2,z])[0]),
  ];
  const step=time=>{
    const angle=time*.145+.18;
    wheel.rotation.z=angle;
    gondolas.forEach((g,i)=>{
      const a=i/12*TAU+angle;
      g.position.set(Math.cos(a)*radius,Math.sin(a)*radius,.41);
      g.rotation.z=.066*Math.sin(a*2+time*1.1);
    });
    carouselSpin.rotation.y=time*.27;
    riders.forEach((r,i)=>{r.position.y=.35+.22*Math.sin(time*2.8+i*TAU/7);});
  };
  step.focus=new T.Vector3();
  step.target=cue=>{
    const p=landmarks[cue]||landmarks[0];
    step.focus.copy(p);
    return bearingOf(p.x,p.z);
  };
  step.align=()=>{};
  return step;
}
