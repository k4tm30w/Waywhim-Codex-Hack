import * as T from 'three';
import { bake, ball, box, cyl, group, mesh, rng, shadowTexture } from './models.js';

const farrer = [-.4,-2.1];
export const legs = [
  { name:'Farrer Park', ink:'#a84535', bearing:-.23,
    route:[[-5.55,6.2],[-5.55,3.8],[-2.7,3.8],[-2.7,.8],[-.4,.8],farrer] },
  { name:'New World', ink:'#276960', bearing:.22,
    route:[farrer,[2.5,-2.1],[2.5,.8],[5.4,.8],[5.4,3.8]] },
];
const roadX=[-8.5,-5.55,-2.7,-.4,2.5,5.4,8.5];
const roadZ=[-8.8,-5.8,-2.1,.8,3.8,6.2,9.2];
const homes=[
  ['#d4a58e','#dc8868','#9c4e42'],
  ['#c5a291','#dcae69','#854a40'],
  ['#d8b58d','#edc484','#be6550'],
  ['#a9b69d','#5e9787','#32716d'],
  ['#dfba9d','#df947d','#a75351'],
  ['#ceb6a4','#8d99ad','#5b607c'],
];
const roofOutline=new T.Shape([new T.Vector2(-.5,0),new T.Vector2(.5,0),new T.Vector2(0,1)]);
const roofGeometry=new T.ExtrudeGeometry(roofOutline,{depth:1,bevelEnabled:false}).translate(0,0,-.5);
const corridor=2.05;


function distanceToRoute(route,x,z){
  let dist=Infinity;
  for(let i=1;i<route.length;i++){
    const [a,b]=route[i-1], [c,d]=route[i], dx=c-a,dz=d-b;
    const f=Math.min(1,Math.max(0,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
    dist=Math.min(dist,Math.hypot(x-a-f*dx,z-b-f*dz));
  }
  return dist;
}
const random=rng(1965);
const blocks=[];
const buildings=[];
for(let x=0;x<roadX.length-1;x++) for(let z=0;z<roadZ.length-1;z++){
  const w=roadX[x+1]-roadX[x]-.44,d=roadZ[z+1]-roadZ[z]-.44;
  const midX=roadX[x]+.22+w/2,midZ=roadZ[z]+.22+d/2;
  const park=(x*2+z*5)%11<2;
  blocks.push({x:midX,z:midZ,w,d,park});
  if(park) continue;
  for(let i=0;i<3;i++) for(let j=0;j<3;j++){
    if(random()<.125) continue;
    const bx=midX+(i-1)*w/3,bz=midZ+(j-1)*d/3;
    const [color,wall,roof]=homes[Math.floor(random()*homes.length)];
    buildings.push({x:bx,z:bz,w:w/3-.11,d:d/3-.10,color,wall,roof,h:.97+random()*3.62});
  }
}
function routePath(route){
  const nodes=route.map(([x,z])=>new T.Vector3(x,.077,z));
  const out=[nodes[0]];
  for(let i=1;i<nodes.length-1;i++){
    const a=nodes[i-1],b=nodes[i],c=nodes[i+1];
    const entry=b.clone().lerp(a,.17/a.distanceTo(b));
    const exit=b.clone().lerp(c,.17/b.distanceTo(c));
    out.push(entry);
    const curve=new T.QuadraticBezierCurve3(entry,b,exit);
    out.push(...curve.getPoints(6).slice(1));
  }
  out.push(nodes[nodes.length-1]);
  const curve=new T.CurvePath();
  for(let i=1;i<out.length;i++) curve.add(new T.LineCurve3(out[i-1],out[i]));
  return curve;
}
for(const leg of legs) leg.path=routePath(leg.route);

function ribbon(p,c,points,w){
  const perpendicular=new T.Vector3();
  const coords=[],triangles=[];
  points.forEach((point,i)=>{
    const prior=points[Math.max(0,i-1)],next=points[Math.min(points.length-1,i+1)];
    perpendicular.set(next.z-prior.z,0,prior.x-next.x).normalize().multiplyScalar(w/2);
    coords.push(point.x+perpendicular.x,point.y,point.z+perpendicular.z,
      point.x-perpendicular.x,point.y,point.z-perpendicular.z);
    if(i) triangles.push(i*2-2,i*2-1,i*2,i*2-1,i*2+1,i*2);
  });
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(coords,3));
  geo.setIndex(triangles);
  geo.computeVertexNormals();
  const m=mesh(p,geo,c,0,0,0,1,1,1,true);
  m.material.side=T.DoubleSide;
  return m;
}
export function map(scene,{route,path,ink,bearing}){
  const flat=group(scene), raised=group(scene);
  box(flat,'#eae1d0',0,-.15,0,100,.28,100);
  box(flat,'#ecdfca',0,.002,0,17.5,.009,18.5);
  for(const b of blocks){
    box(flat,b.park?'#b4c7a7':'#ded0b9',b.x,.015,b.z,b.w,.022,b.d);
    if(b.park){
      for(let k=0;k<11;k++){
        const x=b.x+(random()-.5)*b.w*.88,z=b.z+(random()-.5)*b.d*.88;
        cyl(flat,k%2?'#92b496':'#a5bf99',x,.030,z,.06+random()*.13,.012);
      }
    }
  }
  for(const x of roadX) box(flat,'#fdf5e6',x,.018,0,.31,.014,23);
  for(const z of roadZ) box(flat,'#fdf5e6',0,.019,z,22,.014,.31);
  const diagonal=Array.from({length:22},(_,i)=>new T.Vector3(-11+i*.27,.063,7.8-i*.86));
  ribbon(flat,'#93bdb7',diagonal,.27);
  const points = path.getSpacedPoints(165);
  ribbon(flat,'#fff0d7',points.map(v=>v.clone().setY(.075)),.29);
  ribbon(flat,ink,points,.125);
  const hiddenRoute=ribbon(scene,'#ffedc7',points,.07);
  hiddenRoute.material=hiddenRoute.material.clone();
  hiddenRoute.material.depthFunc=T.GreaterDepth;
  hiddenRoute.material.depthWrite=false;
  hiddenRoute.material.transparent=true;
  hiddenRoute.renderOrder=3;
  route.filter((_,i)=>i===0 || i===route.length-1).forEach(([x,z],i)=>{
    cyl(flat,'#fff0db',x,.074,z,.278,.031,true);
    cyl(flat,ink,x,.095,z,.212,.026,true);
    if(i===1) cyl(flat,'#ffd19a',x,.116,z,.092,.02,true);
  });
  const lift=[];
  for(const b of buildings){
    const dist=distanceToRoute(route,b.x,b.z);
    const near=dist<corridor;
    const home=box(near?raised:flat,b.color,b.x,.039,b.z,b.w,.022,b.d);
    if(!near) continue;
    home.material=home.material.clone();
    const cap=mesh(raised,roofGeometry,b.roof,b.x,0,b.z,b.w*1.07,1,b.d*1.07);
    lift.push({home,cap,dist,...b,baseColor:new T.Color(b.color),wallColor:new T.Color(b.wall)});
  }
  const shadows=new T.InstancedMesh(
    new T.PlaneGeometry(1,1),
    new T.MeshBasicMaterial({map:shadowTexture,transparent:true,depthWrite:false,opacity:0}),
    lift.length,
  );
  shadows.instanceMatrix.setUsage(T.DynamicDrawUsage);
  shadows.frustumCulled=false;
  scene.add(shadows);
  const windows=new T.InstancedMesh(
    new T.PlaneGeometry(1,1),
    new T.MeshBasicMaterial({color:'#3b3443',transparent:true,opacity:.34,depthWrite:false}),
    lift.length*8,
  );
  windows.instanceMatrix.setUsage(T.DynamicDrawUsage);
  windows.frustumCulled=false;
  windows.renderOrder=1;
  scene.add(windows);
  const pane=new T.Object3D();
  const side=Math.sign(bearing);
  const stamp=new T.Object3D();
  stamp.rotation.x=-Math.PI/2;

  const marker=group(scene);
  cyl(marker,'#fff3d8',0,.105,0,.22,.056,true);
  const stem=cyl(marker,'#fff3d8',0,.175,0,.043,.1,true);
  marker.children.forEach((piece,i)=>{
    piece.material=piece.material.clone();
    piece.material.depthTest=false;
    piece.material.depthWrite=false;
    piece.material.transparent=true;
    piece.renderOrder=12+i;
  });
  const beaconCanvas=document.createElement('canvas');
  beaconCanvas.width=beaconCanvas.height=64;
  const beaconDrawing=beaconCanvas.getContext('2d');
  for(const [radius,color] of [[28,'#fff1d3'],[19,ink]]){
    beaconDrawing.fillStyle=color;
    beaconDrawing.beginPath();
    beaconDrawing.arc(32,32,radius,0,Math.PI*2);
    beaconDrawing.fill();
  }
  const beaconMap=new T.CanvasTexture(beaconCanvas);
  beaconMap.colorSpace=T.SRGBColorSpace;
  const beacon=new T.Sprite(new T.SpriteMaterial({
    map:beaconMap,depthTest:false,depthWrite:false,toneMapped:false,
  }));
  beacon.renderOrder=14;
  beacon.scale.set(.48,.48,1);
  marker.add(beacon);
  bake(flat);
  return (time,progress)=>{
    const pos=path.getPoint(T.MathUtils.clamp(progress,0,1));
    marker.position.set(pos.x,0,pos.z);
    const fade=T.MathUtils.smoothstep(progress,.06,.76);
    const pinHeight=.19+fade*.71;
    stem.position.y=(pinHeight+.09)/2;
    stem.scale.y=pinHeight-.09;
    beacon.position.y=pinHeight;
    hiddenRoute.material.opacity=.49*fade;
    shadows.material.opacity=.92*fade;
    let windowCount=0;
    lift.forEach(({home,cap,h,dist,x,z,w,d,baseColor,wallColor},i)=>{
      const radius=Math.hypot(x-pos.x,z-pos.z);
      const activation=1-T.MathUtils.smoothstep(radius,.8,6.3);
      const proximity=1-T.MathUtils.smoothstep(dist,.62,corridor);
      const clearance=1-.38*fade*(1-T.MathUtils.smoothstep(radius,.37,1.15));
      const height=.022+h*fade*(.62+.48*activation)*proximity*clearance;
      home.scale.y=height;
      home.position.y=.028+height*.5;
      home.material.color.copy(baseColor).lerp(wallColor,fade*proximity);
      cap.position.y=.028+height;
      cap.scale.y=Math.min(.44,height*.28);
      cap.visible=height>.15;
      const floors=Math.min(4,Math.floor(height/.65));
      for(let floor=0;floor<floors;floor++){
        const y=.33+floor*.58;
        pane.position.set(x,y,z+d/2+.005);
        pane.rotation.y=0;
        pane.scale.set(w*.26,.22,1);
        pane.updateMatrix();
        windows.setMatrixAt(windowCount++,pane.matrix);
        pane.position.set(x+side*(w/2+.005),y,z);
        pane.rotation.y=side*Math.PI/2;
        pane.scale.x=d*.26;
        pane.updateMatrix();
        windows.setMatrixAt(windowCount++,pane.matrix);
      }
      stamp.position.set(x+.15*height,.049,z-.11*height);
      stamp.scale.set(w*1.95+.49*height,d*1.94+.26*height,1);
      stamp.updateMatrix();
      shadows.setMatrixAt(i,stamp.matrix);
    });
    shadows.instanceMatrix.needsUpdate=true;
    windows.count=windowCount;
    windows.instanceMatrix.needsUpdate=true;
  };
}

export function mapCamera(camera,leg,width,height,progress){
  const tilt=.001+.959*T.MathUtils.smoothstep(progress,.06,.84);
  const {bearing,route}=leg;
  const sin=Math.sin(bearing),cos=Math.cos(bearing);
  const x=route.map(([px,pz])=>px*cos-pz*sin);
  const y=route.map(([px,pz])=>-(px*sin+pz*cos)*Math.cos(tilt));
  const left=Math.min(...x),right=Math.max(...x),bottom=Math.min(...y),top=Math.max(...y);
  const header=Math.min(122,height*.47), footer=32;
  const overviewScale=Math.max(.031,(right-left+1.75)/Math.max(1,width-30),
    (top-bottom+1.1)/Math.max(1,height-header-footer));
  const follow=T.MathUtils.smoothstep(progress,.40,.98);
  const scale=overviewScale*(1-.37*follow);
  const marker=leg.path.getPoint(T.MathUtils.clamp(progress,0,1));
  const mx=marker.x*cos-marker.z*sin;
  const my=-(marker.x*sin+marker.z*cos)*Math.cos(tilt);
  const cx=T.MathUtils.lerp((left+right)/2,mx,follow*.98);
  const overviewY=(top+bottom)/2+(header-footer)*scale/2;
  const cy=T.MathUtils.lerp(overviewY,my+(header*.23+height*.09)*scale,follow);
  camera.left=cx-width*scale/2;
  camera.right=cx+width*scale/2;
  camera.top=cy+height*scale/2;
  camera.bottom=cy-height*scale/2;
  camera.position.set(sin*Math.sin(tilt)*22,Math.cos(tilt)*22,cos*Math.sin(tilt)*22);
  camera.lookAt(0,0,0);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
}

export function flatMap(canvas,progress,{route,path,ink,bearing},camera){
  const dpr=Math.min(devicePixelRatio||1,2);
  const width=canvas.clientWidth,height=canvas.clientHeight;
  if(canvas.width!==Math.round(width*dpr)||canvas.height!==Math.round(height*dpr)){
    canvas.width=Math.round(width*dpr);
    canvas.height=Math.round(height*dpr);
  }
  const c=canvas.getContext('2d');
  if(!c) return;
  c.setTransform(dpr,0,0,dpr,0,0);
  c.fillStyle='#ece3d1';
  c.fillRect(0,0,width,height);
  const s=width/(camera.right-camera.left);
  c.translate(-camera.left*s,camera.top*s);
  c.rotate(bearing);
  c.scale(s,s);
  for(const b of blocks){
    c.fillStyle=b.park?'#b4c7a7':'#ded0b9';
    c.fillRect(b.x-b.w/2,b.z-b.d/2,b.w,b.d);
  }
  for(const b of buildings){
    c.fillStyle=b.color;
    c.fillRect(b.x-b.w/2,b.z-b.d/2,b.w,b.d);
  }
  c.beginPath();
  path.getSpacedPoints(90).forEach((point,i)=>{
    if(i===0) c.moveTo(point.x,point.z);
    else c.lineTo(point.x,point.z);
  });
  c.lineCap='round';
  c.lineJoin='round';
  c.strokeStyle='#fff0d7';
  c.lineWidth=.29;
  c.stroke();
  c.strokeStyle=ink;
  c.lineWidth=.125;
  c.stroke();
  function dot(x,z,r,color){
    c.beginPath();
    c.arc(x,z,r,0,Math.PI*2);
    c.fillStyle=color;
    c.fill();
  }
  [route[0],route[route.length-1]].forEach(([x,z])=>{dot(x,z,.28,'#fff0db');dot(x,z,.20,ink);});
  const point=path.getPoint(T.MathUtils.clamp(progress,0,1));
  dot(point.x,point.z,.24,'#fff3d8');
  dot(point.x,point.z,.15,ink);
}
