import * as T from 'three';
import { rng } from './models.js';

const colors={
  edge:'#98bdf1', seam:'#628cc9', fine:'#395e98', bright:'#bed8ff',
  wall:'#142646', shade:'#0d1a32', glass:'#192f53', road:'#0c1930', path:'#132849',
};
const inkColor=new Map();
function color(hex){
  if(!inkColor.has(hex)) inkColor.set(hex,new T.Color(hex));
  return inkColor.get(hex);
}

export function presentDay(stop){
  const scene=new T.Scene();
  scene.fog=new T.FogExp2('#070d1d',.009);
  const random=rng(742180+stop);
  const lines=[], lineColors=[], faces=[], faceColors=[], strokes=[];
  let rotation=0, offset=[0,0,0];
  function point([x,y,z]){
    const c=Math.cos(rotation),s=Math.sin(rotation);
    return [x*c+z*s+offset[0],y+offset[1],z*c-x*s+offset[2]];
  }
  function segment(a,b,tone=colors.seam,weight=1,seed=true){
    const p=point(a),q=point(b),c=color(tone);
    const strength=(.78+random()*.22)*weight;
    lines.push(...p,...q);
    lineColors.push(c.r*strength,c.g*strength,c.b*strength,c.r*strength,c.g*strength,c.b*strength);
    const length=Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]);
    if(seed&&length>.09) strokes.push([...p,...q,Math.min(length,3.5)*strength]);
  }
  function chain(points,tone,weight,closed=false){
    for(let i=1;i<points.length;i++) segment(points[i-1],points[i],tone,weight);
    if(closed) segment(points.at(-1),points[0],tone,weight);
  }
  function quad(a,b,c,d,tone){
    const rgb=color(tone);
    for(const p of [a,b,c,a,c,d]){
      faces.push(...point(p));
      faceColors.push(rgb.r,rgb.g,rgb.b);
    }
  }
  function rect(x,y,z,w,h,tone=colors.edge){
    chain([[x,y,z],[x+w,y,z],[x+w,y+h,z],[x,y+h,z]],tone,1,true);
  }
  function wall(x,y,z,w,h,tone=colors.wall){
    quad([x,y,z],[x+w,y,z],[x+w,y+h,z],[x,y+h,z],tone);
    rect(x,y,z+.014,w,h);
  }
  function block(x,y,z,w,h,d,tone=colors.wall){
    wall(x,y,z,w,h,tone);
    wall(x,y,z-d,w,h,colors.shade);
    for(const xx of [x,x+w]){
      quad([xx,y,z],[xx,y,z-d],[xx,y+h,z-d],[xx,y+h,z],colors.shade);
      chain([[xx,y,z],[xx,y,z-d],[xx,y+h,z-d],[xx,y+h,z]],colors.seam,1,true);
    }
    quad([x,y+h,z],[x+w,y+h,z],[x+w,y+h,z-d],[x,y+h,z-d],colors.shade);
  }
  function withFrame(at,angle,fn){
    const old=offset, oldRot=rotation;
    offset=point(at);
    rotation+=angle;
    fn();
    rotation=oldRot;
    offset=old;
  }
  const glyphs={
    C:[[1,0],[0,0],[0,1],[1,1]],I:[[.5,0],[.5,1]],T:[[0,1],[1,1],[.5,1],[.5,0]],
    Y:[[0,1],[.5,.5],[1,1],[.5,.5],[.5,0]],S:[[1,1],[0,1],[0,.5],[1,.5],[1,0],[0,0]],
    Q:[[0,0],[0,1],[1,1],[1,0],[0,0],[.6,.35],[1.12,-.1]],
    U:[[0,1],[0,0],[1,0],[1,1]],A:[[0,0],[.5,1],[1,0],[.74,.47],[.27,.47]],
    R:[[0,0],[0,1],[1,1],[1,.53],[0,.53],[1,0]],E:[[1,1],[0,1],[0,0],[1,0],[0,0],[0,.5],[.85,.5]],
    M:[[0,0],[0,1],[.5,.46],[1,1],[1,0]],L:[[0,1],[0,0],[1,0]],
    H:[[0,0],[0,1],[0,.5],[1,.5],[1,1],[1,0]],N:[[0,0],[0,1],[1,0],[1,1]],
    W:[[0,1],[.18,0],[.5,.54],[.82,0],[1,1]],O:[[0,0],[0,1],[1,1],[1,0],[0,0]],
    D:[[0,0],[0,1],[.66,1],[1,.74],[1,.26],[.66,0],[0,0]],
    J:[[0,.2],[.20,0],[1,0],[1,1]],P:[[0,0],[0,1],[1,1],[1,.53],[0,.53]],
    F:[[0,0],[0,1],[1,1],[0,1],[0,.55],[.82,.55]],


    '7':[[0,1],[1,1],[.3,0]],'4':[[.84,0],[.84,1],[0,.32],[1,.32]],
  };
  function sign(text,x,y,z,h,tone=colors.bright){
    let pen=x;
    const w=h*.61;
    for(const letter of text){
      if(glyphs[letter]) chain(glyphs[letter].map(([a,b])=>[pen+a*w,y+b*h,z]),tone,1.04);
      pen+=w*1.43;
    }
  }
  function hatches(x,y,z,w,h,count,tone=colors.fine){
    for(let i=0;i<count;i++){
      const xx=x+i*w/count;
      segment([xx,y,z],[xx+Math.min(w/(count-1)*2,w-(xx-x)),y+h,z],tone,.92,false);
    }
  }
  function arch(x,y,z,w,h,tone=colors.edge){
    const pts=[[x,y,z],[x,y+h-w/2,z]];
    for(let i=0;i<=9;i++){
      const a=Math.PI-i*Math.PI/9;
      pts.push([x+w/2+w/2*Math.cos(a),y+h-w/2+w/2*Math.sin(a),z]);
    }
    pts.push([x+w,y,z]);
    chain(pts,tone,1,true);
  }
  function shop(w=4.75,h=7.1,d=9,variant=0,storefront){
    block(-w/2,0,0,w,h,d,variant%3===1?colors.glass:colors.wall);
    const z=.035,l=-w/2;
    for(const side of [-1,1]){
      withFrame([side*w/2,0,-d*.5],side*Math.PI/2,()=>{
        for(const yy of [2.85,3.12,h-.44]) segment([-d*.5,yy,.035],[d*.5,yy,.035],colors.seam);
        for(let j=0;j<4;j++){
          const x=-d*.43+j*d*.225;
          rect(x,3.76,.035,d*.14,1.38,colors.fine);
          hatches(x+.06,3.82,.04,d*.10,.99,5);
          if(j%2===0) rect(x,.36,.035,d*.145,1.46,colors.seam);
        }
      });
    }
    for(const yy of [2.85,3.12,h-.44,h-.19]){
      segment([l-.10,yy,z],[l+w+.10,yy,z],yy===3.12?colors.bright:colors.edge);
      segment([l,yy+.075,z],[l+w,yy+.075,z],colors.fine);
    }
    for(const xx of [l+.12,l+w-.32]){
      rect(xx,.12,z,.18,h-.5,colors.seam);
      hatches(xx,.46,z,.21,1.64,5);
    }
    const cols=variant%3===0?2:3;
    for(let i=0;i<cols;i++){
      const x=l+.38+(i+.12)*(w-.76)/cols,dw=(w-.76)/cols*.75;
      const yh=variant%3===2?1.92:2.48,yy=h-1.0-yh;
      if(variant%3===0){arch(x,yy,z,dw,yh);arch(x+.08,yy+.09,z,dw-.16,yh-.15,colors.seam);}
      else rect(x,yy,z,dw,yh);
      segment([x+dw/2,yy,z],[x+dw/2,yy+yh-.22,z],colors.seam);
      for(let j=1;j<8;j++){
        const y=yy+j*(yh-.34)/9;
        segment([x+.09,y,z],[x+dw-.09,y,z],colors.fine,1,false);
      }
      segment([x-.12,yy-.10,z],[x+dw+.12,yy-.10,z],colors.edge);
    }
    if(variant%4===1){
      const ridge=[[l,h,0],[0,h+1.22,-.18],[l+w,h,0]];
      chain(ridge,colors.edge,1,true);
      chain([[l+.60,h+.1,.02],[0,h+.96,-.10],[l+w-.60,h+.1,.02]],colors.seam,1);
    }
    const awnings=variant%3!==0;
    if(variant===10) sign('74',l+w*.45,2.93,z,.25);
    for(let j=0;j<2;j++){
      const x=l+.40+j*(w-.77)*.5, dw=(w-.77)*.49-.17;
      if(awnings){
        rect(x,.27,z,dw,2.20,colors.edge);
        rect(x,.34,z,dw,1.65,colors.seam);
        segment([x+dw*.5,.33,z],[x+dw*.5,2.45,z],colors.seam);
      }else arch(x,.14,z,dw,2.40);
      hatches(x+.12,.4,z,dw*.75,.83,5);
    }
    if(awnings||storefront){
      quad([l+.10,2.72,z],[l+w-.10,2.72,z],[l+w-.10,2.47,1.1],[l+.10,2.47,1.1],colors.glass);
      chain([[l+.10,2.72,z],[l+w-.10,2.72,z],[l+w-.10,2.47,1.1],[l+.10,2.47,1.1]],colors.edge,1,true);
      for(let j=0;j<12;j++) segment([l+.15+j*w/12,2.72,z],[l+.15+j*w/12,2.47,1.1],colors.seam);
    }
    if(storefront){
      const a=l+.27,b=l+w-.27, signPlane=.16;
      quad([a,2.90,signPlane],[b,2.90,signPlane],[b,3.42,signPlane],[a,3.42,signPlane],
        variant%3===0?'#486da5':'#294a7a');
      rect(a,2.90,signPlane+.024,b-a,.52,colors.bright);
      const size=Math.min(.34,(b-a-.36)/(storefront.length*.88));
      sign(storefront,-storefront.length*size*.438,3.00,signPlane+.034,size,'#e4efff');
      for(let k=0;k<5;k++){
        const x=a+.32+k*(b-a-.64)/4;
        segment([x-.08,2.45,.95],[x+.08,2.45,.95],colors.bright,1.48);
        segment([x,2.42,.95],[x-.22,1.86,.72],colors.seam,.67,false);
      }
      for(let k=0;k<8;k++){
        const x=l+.25+k*(w-.5)/8;
        segment([x,2.47,1.11],[x+.16,2.42,1.12],colors.edge,1.1);
      }
    }
  }
  function tower(w,h,d,cols=7,floors=14){
    block(-w/2,0,0,w,h,d,colors.shade);
    const z=.025, l=-w/2;
    for(let j=1;j<floors;j++){
      const y=j*h/floors;
      segment([l,y,z],[l+w,y,z],j%3===0?colors.edge:colors.seam,.77);
      for(let i=0;i<cols;i++){
        if((i+j)%4===0) continue;
        const x=l+(i+.20)*w/cols,win=w/cols*.60;
        rect(x,y+.15,z,win,h/floors*.52,colors.fine);
      }
    }
    for(let i=1;i<cols;i++) segment([l+i*w/cols,0,z],[l+i*w/cols,h,z],colors.seam,.66);
    block(-w*.30,h,-d*.18,w*.60,1.0,d*.67,colors.shade);
  }
  function road(width,length){
    const z=-length/2;
    quad([-width/2,-.024,z],[width/2,-.024,z],[width/2,-.024,-z],[-width/2,-.024,-z],colors.road);
    for(const side of [-1,1]){
      const x=width/2*side;
      quad([x,.02,z],[x+2.55*side,.02,z],[x+2.55*side,.02,-z],[x,.02,-z],colors.path);
      for(const dx of [0,.22,2.55]) segment([x+dx*side,.042,z],[x+dx*side,.042,-z],dx===0?colors.edge:colors.fine,1,false);
      for(let i=z;i<-z;i+=1.55) segment([x,.043,i],[x+2.55*side,.043,i],colors.fine,.60,false);
      segment([x-.56*side,.005,z],[x-.56*side,.005,-z],colors.seam,.8,false);
    }
    for(let i=z+2;i<-z;i+=4.8){
      for(const dx of [-.07,.07]) segment([dx,.008,i],[dx,.008,i+2.0],colors.edge,1,false);
    }
  }
  function landscapedStrip(x,w,length){
    const z=length/2;
    quad([x-w/2,.068,-z],[x+w/2,.068,-z],[x+w/2,.068,z],[x-w/2,.068,z],'#172d40');
    for(const side of [-1,1]){
      const border=x+w/2*side;
      segment([border,.09,-z],[border,.09,z],colors.edge,.83,false);
    }
    for(let i=0;i<330;i++){
      const xx=x+(random()-.5)*w,zz=(random()-.5)*length;
      segment([xx,.081,zz],[xx+.06,.118,zz+.10],i%7===0?colors.seam:colors.fine,.62,false);
    }
  }
  function crossing(z,w){
    for(let j=0;j<9;j++){
      const x=-w/2+(j+.12)*w/9;
      const ww=w/9*.57;
      quad([x,.018,z],[x+ww,.018,z],[x+ww,.018,z+2.1],[x,.018,z+2.1],'#294570');
      segment([x,.022,z],[x,.022,z+2.1],colors.seam,1,false);
    }
  }
  function lamp(h=6){
    block(-.09,0,0,.18,h-.66,.16);
    chain([[0,h-.68,-.08],[0,h-.2,-.08],[0,h-.02,.48],[0,h-.02,1.4]],colors.edge,1.15);
    block(-.23,h-.12,1.69,.46,.13,.37,colors.glass);
    segment([-.22,h-.05,1.71],[.22,h-.05,1.71],colors.bright,1.4);
  }
  function tree(height=6){
    const spread=height*.40;
    chain([[0,0,0],[.04,height*.51,0],[-.20,height*.75,.03]],colors.seam,1.1);
    segment([-.16,0,.03],[-.05,height*.61,.015],colors.fine);
    for(let i=0;i<10;i++){
      const a=i*2.39996;
      const d=(.4+random()*.6)*spread;
      const dx=Math.cos(a)*d,dz=Math.sin(a)*d;
      const y=height*(.71+random()*.23);
      segment([.03,height*(.45+random()*.23),0],[dx,y,dz],colors.seam,.8);
      for(let j=0;j<6;j++){
        const aa=a+j*2.39996,k=.22+random()*.55;
        const xx=dx+Math.cos(aa)*spread*k,zz=dz+Math.sin(aa)*spread*k;
        const yy=y+(random()-.25)*height*.24;
        chain([[xx-.28,yy-.37,zz],[xx-.58,yy,zz+.20],[xx-.23,yy+.33,zz+.22],
          [xx+.18,yy+.45,zz],[xx+.62,yy+.15,zz-.23],[xx+.30,yy-.23,zz-.20]],
          j%4===0?colors.seam:colors.fine,.95);
      }
    }
  }
  function entrance(w=5.3){
    const d=6.6;
    block(-w/2,0,0,w,.34,d,colors.path);
    for(const x of [-w/2,w/2]){
      chain([[x,0,.03],[x,2.5,.03],[x,3.15,-3.25],[x,2.49,-d],[x,0,-d]],colors.bright,1.1);
      for(let i=0;i<6;i++){
        const z=-i*d/5;
        segment([x,.55,z],[x,2.4,z],colors.seam);
      }
      segment([x,.95,0],[x,.95,-d],colors.edge);
    }
    for(let i=0;i<9;i++){
      const z=-i*.55;
      segment([-w/2,.14,z],[w/2,.14,z],colors.seam);
    }
    for(const z of [0,-3.25,-d]){
      const y=z===-3.25?3.15:2.5;
      segment([-w/2,y,z],[w/2,y,z],colors.edge);
    }
    block(w/2+.32,0,0,.40,2.92,.36,colors.glass);
    rect(w/2+.38,2.33,.035,.27,.33,colors.bright);
    hatches(w/2+.03,2.52,.07,.25,.26,3,colors.bright);
    sign('MRT',-w*.32,2.18,.07,.29);
  }
  function oval(x,y,z,rx,ry,tone=colors.bright,weight=1){
    const points=Array.from({length:24},(_,i)=>{
      const a=i*Math.PI/12;
      return [x+Math.cos(a)*rx,y+Math.sin(a)*ry,z];
    });
    chain(points,tone,weight,true);
    return points;
  }
  function newWorldGate(){
    const stone='#688ebf', inset='#41648e', trim='#d8e7ff';
    for(const x of [-2.7,2.7]){
      block(x-.59,.05,.28,1.18,.37,1.11,stone);
      block(x-.46,.41,.22,.92,3.70,.96,stone);
      block(x-.61,4.11,.31,1.22,.30,1.13,stone);
      rect(x-.30,.64,.239,.60,2.88,trim);
      rect(x-.22,.77,.244,.44,2.59,inset);
      for(const y of [1.18,1.74,2.3,2.86,3.42]) segment([x-.45,y,.251],[x+.45,y,.251],inset,.73);
      hatches(x-.39,.53,.24,.76,.58,7,colors.seam);
    }
    const outer=[],inner=[];
    for(let i=0;i<=32;i++){
      const a=i*Math.PI/32;
      outer.push([-2.70*Math.cos(a),4.12+1.55*Math.sin(a),.22]);
      inner.push([-2.32*Math.cos(a),4.11+1.08*Math.sin(a),.22]);
      if(i===0) continue;
      const a0=outer[i-1],a1=outer[i],b0=inner[i-1],b1=inner[i];
      quad(a0,a1,b1,b0,stone);
      const rear=p=>[p[0],p[1],p[2]-.43];
      quad(a1,a0,rear(a0),rear(a1),inset);
      quad(b0,b1,rear(b1),rear(b0),inset);
    }
    for(const border of [outer,inner]){
      chain(border.map(([x,y,z])=>[x,y,z+.018]),trim,1.26);
    }
    // Raised name panel beneath the white arch, with three suspended roundels.
    quad([-1.86,4.60,.24],[1.86,4.60,.24],[1.86,5.03,.24],[-1.86,5.03,.24],inset);
    rect(-1.86,4.60,.258,3.72,.43,trim);
    sign('THE NEW WORLD',-1.67,4.71,.276,.285,trim);
    for(const [x,y] of [[-1.10,4.21],[0,4.11],[1.10,4.21]]){
      segment([x,4.59,.25],[x,y+.21,.25],trim);
      const disk=oval(x,y,.272,.233,.233,trim,1.14);
      for(let i=0;i<disk.length;i++) quad([x,y,.261],disk[i],disk[(i+1)%disk.length],[x,y,.261],inset);
      oval(x,y,.285,.145,.145,colors.edge);
      chain([[x-.09,y,.289],[x,y+.10,.289],[x+.09,y,.289],[x,y-.10,.289]],trim,1.05,true);
    }
    block(-.17,5.55,.21,.34,.24,.36,stone);
    const globe=oval(0,6.04,.27,.37,.37,trim,1.19);
    for(let i=0;i<globe.length;i++) quad([0,6.04,.261],globe[i],globe[(i+1)%globe.length],[0,6.04,.261],stone);
    for(const a of [.40,.75]) oval(0,6.04,.288,.37*a,.36,trim,.78);
    for(const a of [.32,.62]) oval(0,6.04,.291,.36,.37*a,trim,.78);
  }
  function litTree(height){
    tree(height);
    for(let i=0;i<36;i++){
      const angle=i*2.39996,r=.38+random()*.98;
      const x=Math.cos(angle)*r,z=Math.sin(angle)*r;
      const y=height*(.60+random()*.39);
      const a=.022+random()*.024;
      segment([x-a,y,z],[x+a,y,z],colors.bright,1.22);
      segment([x,y-a,z],[x,y+a,z],colors.bright,1.01);
    }
    block(-.22,.03,.18,.43,.26,.33,colors.glass);
    segment([-.20,.29,.19],[.20,.29,.19],colors.bright,1.1);
  }
  function mall(){
    block(-13,0,0,26,13.8,14,colors.wall);
    block(-16,0,0,4.4,10.4,13,colors.shade);
    block(12.8,0,-.5,7.5,11.8,14,colors.glass);
    const bands=18, width=21.5;
    const curtain=(i,y,inset=0)=>{
      const u=i/bands;
      return [-11+u*width,y,1.14+1.37*Math.sin(Math.PI*u)+inset];
    };
    for(let i=0;i<bands;i++){
      quad(curtain(i,6.9),curtain(i+1,6.9),
        curtain(i+1,14.5+(i+1)/bands*.70),curtain(i,14.5+i/bands*.70),colors.glass);
      segment(curtain(i,6.9,.03),curtain(i,14.5+i/bands*.70,.03),i%3===0?colors.bright:colors.seam);
      segment(curtain(i,14.5+i/bands*.70,.03),curtain(i+1,14.5+(i+1)/bands*.70,.03),colors.bright);
      for(let j=0;j<8;j++){
        const y=7+j*1.04;
        segment(curtain(i,y,.028),curtain(i+1,y,.028),j%2===0?colors.edge:colors.fine);
      }
      if(i%3===0){
        for(let j=0;j<4;j++) segment(curtain(i+.15+j*.15,8.1,.041),curtain(i+.43+j*.15,10.86,.042),colors.fine);
      }
    }
    segment(curtain(bands,6.9,.03),curtain(bands,15.2,.03),colors.bright);
    sign('CITY SQUARE MALL',-5.77,5.32,.085,.88);
    for(const y of [3.25,4.75,6.05]) segment([-15.8,y,.065],[19.6,y,.065],colors.edge);
    for(let i=0;i<13;i++){
      const x=-13+i*2.42;
      rect(x,.20,.078,2.1,2.8,colors.edge);
      segment([x+1.05,.20,.08],[x+1.05,3,.08],colors.seam);
    }
    quad([-8,4.45,.05],[10,4.45,.05],[10,3.86,5],[-8,3.86,5],colors.path);
    chain([[-8,4.45,.05],[10,4.45,.05],[10,3.86,5],[-8,3.86,5]],colors.bright,1.25,true);
    for(let i=0;i<16;i++){
      const x=-8+i*1.2;
      segment([x,4.45,.05],[x,3.86,5],colors.seam);
    }
    for(const x of [-7.6,-3.5,5.2,9.7]) block(x,0,4.85,.21,3.86,.22,colors.glass);
  }
  function car(w=1.74){
    block(-w/2,.37,.22,w,.60,3.57,colors.shade);
    const roof=[[-w*.40,1.0,-.36],[-w*.36,1.55,-1.15],[w*.36,1.55,-1.15],[w*.40,1.0,-.36]];
    quad(...roof,colors.glass);
    chain(roof,colors.edge,1,true);
    for(const side of [-1,1]){
      const x=w*.5*side;
      chain([[x,.99,-.44],[x*.78,1.54,-1.15],[x*.80,1.52,-2.45],[x,1.01,-3.00]],colors.edge,1,true);
      for(const z of [-.57,-2.87]){
        const pts=[];
        for(let i=0;i<10;i++){const a=i*Math.PI/5;pts.push([x,.41+.28*Math.sin(a),z+.28*Math.cos(a)]);}
        chain(pts,colors.seam,.85,true);
      }
      rect(x*.73-.13,.54,.25,.32,.16,colors.bright);
    }
  }
  quad([-106,-.04,106],[106,-.04,106],[106,-.04,-106],[-106,-.04,-106],colors.road);
  if(stop===0){
    withFrame([-.7,0,-11.35],-1.38,()=>{
      road(13.4,117);
      landscapedStrip(0,.91,115);
      landscapedStrip(9.52,3.26,95);
      crossing(-13,13.0);
      withFrame([8.55,0,.40],Math.PI/2,()=>lamp(6.7));
      withFrame([8.34,0,3.05],0,()=>tree(7.1));
      withFrame([8.65,0,-1.89],0,()=>tree(6.8));
      for(const side of [-1,1]){
        for(let i=-7;i<=7;i++){
          if((side>0&&Math.abs(i)<=2)||(side<0&&i===3)) continue;
          withFrame([side*(9.55+(i%3)*.19),0,i*5.02-2.8],side>0?-Math.PI/2:Math.PI/2,
            ()=>shop(4.92,6.6+random()*1.1,8,(i+10)*(side===1?1:3),['CAFE','RESTAURANT','ANJAPPAR','TEA','MART'][(i+12)%5]));
        }
        for(let i=-4;i<=4;i++){
          if(i%2===0) withFrame([side*8.5,0,i*10.5-4.2],0,()=>tree(5.2+random()*2));
          else withFrame([side*7.24,0,i*10.5],side>0?-Math.PI/2:Math.PI/2,()=>lamp());
        }
      }
      withFrame([2.9,0,-9.5],Math.PI,car);
      withFrame([-2.8,0,7.6],0,car);
      withFrame([9.3,0,-29],-.9,()=>entrance(4.2));
    });
    withFrame([20,0,-22],-.32,()=>tower(14,29,13,9,19));
    withFrame([-24,0,-16],.48,()=>tower(19,22,12,10,13));
    withFrame([-17,0,23],2.4,()=>tower(16,35,14,10,21));
    withFrame([25,0,18],-2.4,()=>tower(14,26,12,8,15));
  }else{
    withFrame([3.5,0,-22],-.25,mall);
    // Present and historic gateways share due north and the same plaza depth.
    withFrame([0,0,-11.5],0,newWorldGate);
    withFrame([.62,0,-17.0],.02,()=>entrance(4.45));
    withFrame([3.8,0,-13.6],0,()=>{
      block(-.09,0,0,.18,2.15,.19,colors.path);
      block(-.49,2.07,.11,.98,.47,.14,'#335689');
      sign('MRT',-.382,2.17,.14,.286,'#e4efff');
    });
    withFrame([-4.9,0,-12.2],.14,()=>litTree(5.7));
    withFrame([4.95,0,-12.8],-.12,()=>litTree(5.85));
    withFrame([-11,0,-31],.14,()=>tower(17,33,16,9,21));
    withFrame([20,0,-25],-.36,()=>tower(13,37,17,8,23));
    withFrame([-12,0,0],.10,()=>{road(10.5,106);crossing(-10.5,10.0);crossing(3.8,10.0);});
    withFrame([0,0,10.5],-Math.PI/2,()=>{road(9.7,100);crossing(12,9.2);});
    for(let i=-6;i<=6;i++){
      withFrame([i*5.04,0,18.6],Math.PI,()=>shop(4.98,6.8+random()*1.38,8,(i+10)*3));
      if(i%2!==0) withFrame([i*4.3,0,4.6],Math.PI,()=>lamp(5.7));
    }
    for(let i=-5;i<=3;i++){
      withFrame([-20.3,0,i*5.15],Math.PI/2,()=>shop(5.02,7.2+random(),8,i+6));
    }
    for(const [x,z] of [[-8,-4],[8,-5],[13,-5],[17,-7],[-11,16],[11,5],[15,16]]){
      withFrame([x,0,z],0,()=>tree(5.4+random()*1.7));
    }
    withFrame([25,0,4.5],-1.50,()=>tower(16,28,13,10,17));
    withFrame([17,0,-.2],-.58,()=>shop(5.5,7.2,8,7));
    withFrame([21,0,-4.15],-.58,()=>shop(5.5,7.7,8,8));
    withFrame([20,0,4.2],-1.55,()=>lamp(5.8));
    withFrame([7,0,29],2.97,()=>tower(16,35,15,9,20));
    withFrame([-13.5,0,-10],Math.PI,car);
    withFrame([13.5,0,11.8],Math.PI/2,car);
    for(let i=0;i<18;i++){
      const x=-6+i*1.55;
      segment([x,.026,-14.4],[x,.026,-2.0],colors.fine,.67,false);
    }
    for(let i=0;i<9;i++) segment([-6,.025,-14.4+i*1.55],[19,.025,-14.4+i*1.55],colors.fine,.62,false);
  }
  for(let i=0;i<36;i++){
    const angle=i*Math.PI*2/36, r=49+random()*23;
    withFrame([Math.sin(angle)*r,12+random()*16,-Math.cos(angle)*r],-angle,()=>{
      const w=4+random()*6;
      chain([[-w,0,0],[-w*.7,.3,0],[-w*.43,.53,0],[-w*.2,.48,0],[0,1.0,0],
        [w*.22,.54,0],[w*.55,.61,0],[w,.27,0]],colors.fine,.42);
    });
  }
  function geometry(positions,tones){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('color',new T.Float32BufferAttribute(tones,3));
    return g;
  }
  const paper=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,depthWrite:true,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:2});
  const ink=new T.LineBasicMaterial({vertexColors:true,transparent:true,depthWrite:false});
  const surfaces=new T.Mesh(geometry(faces,faceColors),paper);
  const edges=new T.LineSegments(geometry(lines,lineColors),ink);
  surfaces.renderOrder=0;
  edges.renderOrder=1;
  scene.add(surfaces,edges);
  return { scene,strokes, fade(amount){paper.opacity=amount;ink.opacity=amount;} };
}
