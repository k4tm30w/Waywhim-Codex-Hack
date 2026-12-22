import * as T from 'three';
import { TAU, bake, ball, beam, box, cream, group, horse, mesh, rng, shadow, shape, tree } from './models.js';

// First-person layout: the viewer stands still at the origin, in the infield of the
// Farrer Park circuit. Bearings are compass degrees, clockwise, 0 = straight ahead (-z).
// x = sin(bearing) * distance, z = -cos(bearing) * distance.
const rad=Math.PI/180;
export const at=(bearing,distance)=>[Math.sin(bearing*rad)*distance,-Math.cos(bearing*rad)*distance];
export const bearingOf=(x,z)=>((Math.atan2(x,-z)/rad)%360+360)%360;
// A site group whose +z front faces the viewer.
function site(p,bearing,distance,y=0){
  const [x,z]=at(bearing,distance);
  const g=group(p,x,y,z);
  g.rotation.y=-bearing*rad;
  return g;
}

// Track centre line: ellipse with half-axes A (east-west) and B (north-south).
const A=11.2, B=8.6, HALF=1.65, LAP=24;
const lane=(u,offset=0)=>[Math.sin(u)*(A+offset),-Math.cos(u)*(B+offset)];

function grandstand(still,moving,bearing,distance){
  const red='#a33c31', coral='#cc5943', green='#3b6757';
  const stand=site(still,bearing,distance,.02);
  box(stand,'#a7755c',0,.16,0,11.4,.31,4);
  box(stand,'#dcb487',0,.36,0,11.1,.23,3.9);
  box(stand,'#f3d9a9',0,1.67,-.64,10.7,2.5,2.9);
  box(stand,'#815144',0,1.62,1.03,10.35,2.1,.15);
  for(let i=0;i<5;i++) box(stand,i%2?'#e1c391':'#cfaa7c',0,.51+i*.23,1.52-i*.25,10.36,.21,.40);
  for(let i=0;i<9;i++){
    const x=(i-4)*1.19;
    box(stand,cream,x,1.56,1.63,.15,2.15,.19);
    box(stand,'#e3c498',x,.60,1.63,.28,.16,.3);
    box(stand,cream,x,2.60,1.63,.28,.18,.3);
    if(i<8){
      const points=Array.from({length:13},(_,j)=>[j/12*1.19,.18*Math.sin(j/12*Math.PI)]);
      for(let j=0;j<12;j++){
        beam(stand,cream,[x+points[j][0],2.42+points[j][1],1.64],[x+points[j+1][0],2.42+points[j+1][1],1.64],.064);
      }
    }
  }
  box(stand,green,0,2.75,1.57,11.15,.14,.23);
  box(stand,cream,0,2.89,1.54,11.45,.15,.26);
  box(stand,'#853e32',0,2.98,0,11.45,.20,3.96);
  shape(stand,red,[[-5.87,0],[-4.66,1.03],[4.66,1.03],[5.87,0]],0,3,-2.04,4.09);
  box(stand,coral,0,3.50,1.04,11.05,.14,2.3).rotation.x=.474;
  box(stand,red,0,3.50,-1.04,11.05,.14,2.3).rotation.x=-.474;
  box(stand,'#75392b',0,4.04,0,11.22,.10,.16);
  for(let i=0;i<53;i++){
    const x=(i-26)*.207;
    beam(stand,i%3===0?'#e07956':'#b84b36',[x,3.04,2.10],[x,4.055,.025],.032);
  }
  shape(stand,'#8f392e',[[-1.74,0],[0,1.08],[1.74,0]],0,3.02,2.11);
  shape(stand,cream,[[-1.50,0],[0,.91],[1.50,0]],0,3.045,2.20);
  shape(stand,'#e0b47d',[[-1.24,0],[0,.75],[1.24,0]],0,3.065,2.29);
  ball(stand,green,0,3.39,2.36,.217,.217,.052);
  ball(stand,cream,0,3.39,2.405,.135,.135,.035);
  const random=rng(77);
  for(let i=0;i<46;i++){
    const x=(random()-.5)*9.2,z=random()*.65+.73,y=1.0+(1.38-z)*.61;
    const skin=['#b47a54','#d7a577','#8f6048'][i%3];
    const shirt=['#507365','#e4ac54','#b35140','#586b8c','#e7d0a0'][i%5];
    ball(stand,shirt,x,y,z,.12,.19,.11);
    ball(stand,skin,x,y+.21,z,.085,.102,.083);
    if(i%2===0){
      ball(stand,'#d3a469',x,y+.28,z,.115,.031,.12);
      ball(stand,'#d3a469',x,y+.31,z,.073,.049,.074);
    }
  }
  const flags=[];
  for(const x of [-4.15,0,4.15]){
    box(stand,cream,x,4.58,0,.047,1.27,.047);
    ball(stand,'#eab260',x,5.23,0,.076,.076,.076);
    const holder=site(moving,bearing,distance,4.84);
    const flag=group(holder,x,0,0);
    shape(flag,x===0?'#e2a24e':'#bd4738',[[0,0],[.47,-.04],[.96,.08],[.76,.23],[.96,.45],[.42,.34],[0,.40]],0,0,0,.025);
    flags.push(flag);
  }
  return flags;
}

function crowd(moving,bearing,distance,count,random){
  const arms=[];
  const row=site(moving,bearing,distance);
  for(let i=0;i<count;i++){
    const x=(i-(count-1)/2)*.62+(random()-.5)*.2,z=(i%2)*.36;
    const coat=['#507365','#e4ac54','#b35140','#586b8c','#e7d0a0'][i%5];
    const figure=group(row,x,0,z);
    for(const q of [-1,1]) beam(figure,'#3f3a44',[q*.05,.52,0],[q*.07,0,0],.06,true);
    ball(figure,coat,0,.78,0,.15,.27,.12);
    ball(figure,['#d7a577','#b47a54','#8f6048'][i%3],0,1.13,0,.095,.11,.09);
    if(i%2) ball(figure,'#e1c391',0,1.22,0,.14,.03,.14);
    const arm=group(figure,.12,.96,0);
    beam(arm,coat,[0,0,0],[.14,.22,0],.05,true);
    ball(arm,'#d7a577',.15,.24,0,.05,.05,.05);
    arms.push(arm);
  }
  return arms;
}

function gates(still,bearing,distance){
  // Starting stalls parked beyond the back straight.
  const g=site(still,bearing,distance);
  const stalls=7,w=.92;
  for(let i=0;i<=stalls;i++){
    const x=(i-stalls/2)*w;
    box(g,'#e9dcc0',x,1.0,0,.09,2.0,1.6);
  }
  box(g,'#3b6757',0,2.06,0,stalls*w+.2,.16,1.7);
  box(g,cream,0,2.22,.6,stalls*w+.1,.24,.12);
  for(let i=0;i<stalls;i++){
    const x=(i-stalls/2+.5)*w;
    box(g,i%2?'#cc5943':'#e4ac54',x,1.62,.82,.5,.32,.05);
    box(g,'#c2a983',x,.6,.82,.7,.08,.05);
  }
  for(const x of [-3.6,3.6]) box(g,'#d7c39a',x,.3,0,.18,.6,1.9);
}

function winningPost(still,bearing,distance){
  const g=site(still,bearing,distance);
  box(g,cream,0,1.6,0,.12,3.2,.12);
  mesh(g,new T.CylinderGeometry(.42,.42,.06,20),'#e4ac54',0,3.35,0).rotation.x=Math.PI/2;
  mesh(g,new T.CylinderGeometry(.26,.26,.07,20),'#b35140',0,3.35,.01).rotation.x=Math.PI/2;
  // Judges' box behind the post.
  const j=group(g,0,0,-2.2);
  for(const [x,z] of [[-.7,-.7],[.7,-.7],[-.7,.7],[.7,.7]]) box(j,'#c2a983',x,1.1,z,.12,2.2,.12);
  box(j,'#f3d9a9',0,2.75,0,1.7,1.1,1.7);
  box(j,'#4b3547',0,2.8,.86,1.2,.5,.04);
  const roof=mesh(j,new T.ConeGeometry(1.35,.8,4),'#a33c31',0,3.7,0);
  roof.rotation.y=Math.PI/4;
}

function entrance(still,moving,bearing,distance){
  // Race Course Road gates with ticket booths.
  const g=site(still,bearing,distance);
  for(const x of [-2.4,2.4]){
    box(g,'#f3d9a9',x,1.5,0,.6,3.0,.6);
    box(g,cream,x,3.1,0,.8,.2,.8);
    ball(g,'#eab260',x,3.4,0,.18,.18,.18);
  }
  const arc=Array.from({length:15},(_,i)=>{
    const a=i/14*Math.PI;
    return [-Math.cos(a)*2.4,3.0+Math.sin(a)*.9,0];
  });
  for(let i=1;i<arc.length;i++) beam(g,'#e3c498',arc[i-1],arc[i],.12);
  box(g,'#3b6757',0,3.15,.05,2.6,.42,.08);
  for(let i=-5;i<=5;i++) if(Math.abs(i)>0) box(g,'#2f2b33',i*.4,.85,0,.035,1.7,.035);
  box(g,'#2f2b33',0,1.6,0,4.2,.05,.05);
  box(g,'#2f2b33',0,.3,0,4.2,.05,.05);
  for(const x of [-4.6,4.6]){
    const booth=group(g,x,0,0);
    box(booth,cream,0,.7,0,1.45,1.4,1.6);
    box(booth,'#3b6757',0,.86,.82,.62,.60,.05);
    const roof=mesh(booth,new T.ConeGeometry(1.3,.87,4),'#a33c31',0,1.85,0);
    roof.rotation.y=Math.PI/4;
    box(booth,cream,0,1.4,0,1.85,.08,1.88);
  }
  const holder=site(moving,bearing,distance,3.95);
  const flag=group(holder,0,0,0);
  shape(flag,'#e2a24e',[[0,0],[.6,-.04],[1.1,.1],[.86,.28],[1.1,.5],[.5,.38],[0,.44]],0,0,0,.025);
  return flag;
}

function paddock(still,moving,bearing,distance){
  const g=site(still,bearing,distance);
  const n=16,r=2.6;
  for(let i=0;i<n;i++){
    const a=i/n*TAU,b=(i+1)/n*TAU;
    const p=[Math.cos(a)*r,0,Math.sin(a)*r],q=[Math.cos(b)*r,0,Math.sin(b)*r];
    box(g,'#f3dfb8',p[0],.4,p[2],.1,.8,.1);
    beam(g,'#f9e9c7',[p[0],.62,p[2]],[q[0],.62,q[2]],.06);
    beam(g,'#f9e9c7',[p[0],.32,p[2]],[q[0],.32,q[2]],.06);
  }
  const [x,z]=at(bearing,distance);
  const walker=horse(moving,'#c08754','#457e82',x,z,1.05,false);
  return {walker,x,z};
}

export function race(scene) {
  const still=group(scene), moving=group(scene), random=rng(1883);
  box(still,'#78a059',0,-.28,0,130,.5,125);

  // Sand circuit, furrows and inner/outer white rails.
  const steps=120;
  for(let i=0;i<steps;i++){
    const u=i/steps*TAU,v=(i+1)/steps*TAU;
    const [x,z]=lane(u),[x2,z2]=lane(v);
    const tile=box(still,i%2?'#d7a16b':'#cf9a64',(x+x2)/2,.006,(z+z2)/2,Math.hypot(x2-x,z2-z)+.06,.025,HALF*2);
    tile.rotation.y=Math.atan2(-(z2-z),x2-x);
  }
  for(let i=0;i<420;i++){
    const u=random()*TAU,[x,z]=lane(u,(random()-.5)*HALF*1.8);
    const mark=box(still,i%2?'#e3b47d':'#c58f63',x,.026,z,.06+random()*.24,.008,.02);
    mark.rotation.y=Math.atan2(-B*Math.sin(u),A*Math.cos(u));
  }
  for(const offset of [-HALF-.15,HALF+.15]){
    const posts=offset<0?44:60;
    let previous=null;
    for(let i=0;i<=posts;i++){
      const [x,z]=lane(i/posts*TAU,offset);
      if(i<posts){
        box(still,'#f3dfb8',x,.36,z,.1,.72,.1).userData.dim=true;
        box(still,'#c2a983',x,.73,z,.13,.05,.13).userData.dim=true;
      }
      if(previous){
        beam(still,'#f9e9c7',[previous[0],.66,previous[1]],[x,.66,z],.07).userData.dim=true;
        beam(still,'#f9e9c7',[previous[0],.34,previous[1]],[x,.34,z],.06).userData.dim=true;
      }
      previous=[x,z];
    }
  }

  // N 0°: grandstand beyond the home straight; cheering crowd at the outer rail.
  const flags=grandstand(still,moving,0,15.2);
  const arms=[
    ...crowd(moving,-30,12.4,9,random),
    ...crowd(moving,28,12.6,9,random),
  ];
  // E 88°: winning post and judges' box.
  winningPost(still,88,13.4);
  // SE 140°: refreshment marquees and a picnic crowd on the field.
  for(const [b,d] of [[126,14.6],[146,14.2]]){
    const tent=site(still,b,d);
    box(tent,cream,0,.8,0,2.6,1.6,1.8);
    shape(tent,'#cc5943',[[-1.5,0],[0,1.0],[1.5,0]],0,1.6,-.95,1.9);
    for(let i=0;i<6;i++) box(tent,i%2?'#cc5943':cream,(i-2.5)*.44,1.5,.95,.44,.26,.06);
  }
  arms.push(...crowd(moving,162,12.2,7,random));
  // S 180°: starting stalls parked beyond the back straight.
  gates(still,195,12.4);
  // SW 232°: paddock with a horse being walked.
  const pad=paddock(still,moving,232,15.4);
  // W 290°: Race Course Road gates and ticket booths.
  const gateFlag=entrance(still,moving,292,14.6);

  // Trees: a grove in the north-west, a distant ring all around, a few infield trees.
  for(let i=0;i<9;i++){
    const [x,z]=at(322+random()*24,18+random()*4);
    tree(still,x,z,1.3+random()*.9,random);
  }
  for(let i=0;i<54;i++){
    const b=i/54*360+random()*5,[x,z]=at(b,24+random()*12);
    tree(still,x,z,1.1+random()*1.7,random);
  }
  // Infield flowers, kept outside the viewer's personal space.
  const flowerColors=['#fff1cc','#eabe54','#dd7854'];
  for(let i=0;i<120;i++){
    const b=random()*360,d=3.2+random()*3.2,[x,z]=at(b,d);
    const h=.035+random()*.13;
    beam(still,'#678d46',[x,0,z],[x+.035,h,z],.011);
    if(i%3!==0) ball(still,flowerColors[i%3],x+.035,h,z,.036,.022,.036);
  }
  shadow(scene,...at(0,15.2),13.4,5.3,.67);

  // Three racehorses gallop the real circuit, clockwise, one lap every LAP seconds.
  const runners=[
    {coat:'#8d492f',silk:'#e5b450',s:1.3,lane:-.7,lead:-.32},
    {coat:'#603b31',silk:'#cf5348',s:1.38,lane:.1,lead:0},
    {coat:'#c08754',silk:'#457e82',s:1.26,lane:.9,lead:-.64},
  ].map(r=>({...r,...horse(moving,r.coat,r.silk,0,0,r.s),shade:shadow(scene,0,0,2.85,1.23,.84,.039),u:0}));
  const dust=[];
  for(let i=0;i<30;i++){
    const rider=runners[i%3];
    dust.push({puff:ball(moving,'#f0ca95',0,0,0,.09,.07,.08),rider,phase:random(),side:(random()-.5)*.5});
  }
  bake(still);

  let offset=-50*rad, leadX=0, leadZ=-B, tailX=0, tailZ=-B;
  const step=time=>{
    const base=time/LAP*TAU+offset;
    runners.forEach((r,i)=>{
      const u=base+r.lead+.018*Math.sin(time*.37+i*2.1);
      const [x,z]=lane(u,r.lane);
      const dx=A*Math.cos(u),dz=B*Math.sin(u);
      r.u=u;
      r.root.position.set(x,0,z);
      r.root.rotation.y=Math.atan2(-dz,dx);
      r.shade.position.set(x,.039,z);
      r.shade.rotation.z=r.root.rotation.y;
      r.animate(time,i*1.8);
      if(i===1){leadX=x;leadZ=z;}
      if(i===2){tailX=x;tailZ=z;}
    });
    arms.forEach((arm,i)=>{arm.rotation.z=.42+.65*Math.sin(time*3+i*1.73);});
    flags.forEach((flag,i)=>{
      flag.rotation.y=.36*Math.sin(time*3+i)+.16*Math.sin(time*6+i);
      flag.rotation.z=.074*Math.sin(time*4.3+i);
    });
    gateFlag.rotation.y=.3*Math.sin(time*2.6);
    // Walked paddock horse: slow circle inside the paddock fence.
    const w=time*.22;
    pad.walker.root.position.set(pad.x+Math.cos(w)*1.5,0,pad.z+Math.sin(w)*1.5);
    pad.walker.root.rotation.y=-w-Math.PI/2;
    pad.walker.animate(time*.32,0);
    dust.forEach(({puff,rider,phase,side})=>{
      const age=(time*1.2+phase)%1;
      const yaw=rider.root.rotation.y,fx=Math.cos(yaw),fz=-Math.sin(yaw);
      const back=.7+age*1.2;
      puff.position.set(rider.root.position.x-fx*back-fz*side,.08+age*.22,rider.root.position.z-fz*back+fx*side);
      puff.scale.setScalar(.035+Math.sin(age*Math.PI)*.055);
    });
  };
  step.focus=new T.Vector3();
  // Framing bearing for the pack: the leader sits near the right third, the last horse
  // stays inside the left edge (span is 26-45° depending on where on the oval they are).
  step.target=()=>{
    const lead=bearingOf(leadX,leadZ),tail=bearingOf(tailX,tailZ);
    const span=((lead-tail)%360+360)%360;
    step.focus.set((leadX+tailX)/2,1.25,(leadZ+tailZ)/2);
    return ((lead-.36*span)%360+360)%360;
  };
  // Phase the pack so it is ~50° to the left of `bearing` at `time`, galloping across in front.
  step.align=(time,bearing)=>{
    const b=(bearing-50)*rad;
    const u=Math.atan2(B*Math.sin(b),A*Math.cos(b));
    offset=u-time/LAP*TAU;
  };
  return step;
}
