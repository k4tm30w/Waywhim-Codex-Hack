import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const TAU = Math.PI * 2;
export const cream = '#fff0cc';
export const mats = new Map();
export const boxGeo = new T.BoxGeometry();
export const ballGeo = new T.SphereGeometry(1, 12, 8);
const cylinderGeo = new T.CylinderGeometry(1, 1, 1, 12);

export function material(color, glow = false) {
  const key = color + glow;
  if (!mats.has(key)) {
    mats.set(key, glow ? new T.MeshBasicMaterial({ color, toneMapped: false }) :
      new T.MeshStandardMaterial({ color, roughness: 0.86, flatShading: true }));
  }
  return mats.get(key);
}
export function mesh(p, geo, c, x, y, z, sx = 1, sy = 1, sz = 1, glow = false) {
  const m = new T.Mesh(geo, material(c, glow));
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  p.add(m);
  return m;
}
export const box = (p,c,x,y,z,w,h,d,glow) => mesh(p,boxGeo,c,x,y,z,w,h,d,glow);
export const ball = (p,c,x,y,z,w,h,d,glow) => mesh(p,ballGeo,c,x,y,z,w,h,d,glow);
export const cyl = (p,c,x,y,z,r,h,glow) => mesh(p,cylinderGeo,c,x,y,z,r,h,r,glow);
export function group(p,x=0,y=0,z=0) {
  const g = new T.Group();
  g.position.set(x,y,z);
  p.add(g);
  return g;
}
export function beam(p,c,a,b,w,round=false,glow=false) {
  const start = new T.Vector3(...a), end = new T.Vector3(...b);
  const mid = start.clone().lerp(end,.5);
  const m = mesh(p,round ? cylinderGeo : boxGeo,c,mid.x,mid.y,mid.z,w,start.distanceTo(end),w,glow);
  m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),end.sub(start).normalize());
  return m;
}
export function shape(p, color, points, x,y,z, depth=.08) {
  const outline = new T.Shape(points.map(([px,py])=>new T.Vector2(px,py)));
  return mesh(p,new T.ExtrudeGeometry(outline,{depth,bevelEnabled:false}),color,x,y,z);
}
export function rng(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
let bakeObserver;
export function observeBake(observer) { bakeObserver=observer; }
export function bake(root, animated=false) {
  const batches = new Map();
  root.updateMatrixWorld(true);
  bakeObserver?.(root,animated);
  root.traverse(obj => {
    if (!obj.isMesh) return;
    const geo = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    geo.deleteAttribute('uv');
    geo.applyMatrix4(obj.matrixWorld);
    if (!batches.has(obj.material)) batches.set(obj.material,[]);
    batches.get(obj.material).push(geo);
  });
  root.clear();
  for (const [mat,list] of batches) {
    root.add(new T.Mesh(mergeGeometries(list),mat));
    list.forEach(geo=>geo.dispose());
  }
}
export const shadowTexture = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32,32,2,32,32,32);
  g.addColorStop(0,'rgba(25,30,39,.58)');
  g.addColorStop(.55,'rgba(25,30,39,.30)');
  g.addColorStop(1,'rgba(25,30,39,0)');
  ctx.fillStyle=g;
  ctx.fillRect(0,0,64,64);
  return new T.CanvasTexture(c);
})();
export function shadow(p,x,z,w,d,opacity=.62,y=.022) {
  const m = new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({
    map:shadowTexture,transparent:true,depthWrite:false,opacity,polygonOffset:true,polygonOffsetFactor:-2,
  }));
  m.rotation.x=-Math.PI/2;
  m.position.set(x,y,z);
  p.add(m);
  return m;
}
export function tree(p,x,z,s,random,night=false) {
  const g=group(p,x,0,z);
  g.scale.setScalar(s);
  cyl(g,night?'#494554':'#775739',0,.63,0,.13,1.35);
  const colors=night?['#214346','#295153','#345658']:['#3f7952','#528e56','#78a35b','#a1b46a'];
  for(let i=0;i<12;i++){
    const a=i*2.39996, r=(i===0?0:.35+random()*.55), size=.37+random()*.34;
    ball(g,colors[i%colors.length],Math.cos(a)*r,1.33+random()*1.03,Math.sin(a)*r,size,size*1.25,size);
  }
}
export function horse(p, coat, silk, x, z, s=1, jockey=true) {
  const root=group(p,x,0,z);
  root.scale.setScalar(s);
  const body=group(root);
  const dark='#3e2822';
  ball(body,coat,0,1.05,0,.65,.31,.26);
  ball(body,coat,-.43,1.06,0,.31,.33,.27);
  ball(body,coat,.36,1.03,0,.31,.32,.25);
  const neck=ball(body,coat,.48,1.37,0,.22,.47,.19);
  neck.rotation.z=-.52;
  const mane=ball(body,dark,.36,1.45,0,.095,.39,.19);
  mane.rotation.z=-.52;
  ball(body,coat,.77,1.65,0,.30,.19,.16).rotation.z=-.18;
  ball(body,'#916e58',.98,1.58,0,.15,.12,.14);
  if(jockey){
    const blaze=ball(body,'#e2ebff',.88,1.745,0,.155,.045,.084);
    blaze.rotation.z=-.32;
  }
  for(const side of [-1,1]){
    ball(body,dark,.81,1.72,side*.14,.036,.032,.025);
    mesh(body,new T.ConeGeometry(.078,.23,5),coat,.66,1.838,side*.089,1,1,1).rotation.z=.22;
    beam(body,'#44352a',[.33,1.37,side*.18],[.96,1.61,side*.145],.018);
  }
  const tail=group(body,-.65,1.15,0);
  beam(tail,dark,[0,0,0],[-.33,-.20,0],.105,true);
  beam(tail,dark,[-.28,-.16,0],[-.53,-.43,0],.078,true);
  box(body,cream,-.045,1.24,0,.45,.10,.52);
  box(body,silk,-.05,1.28,0,.41,.095,.50);
  if(jockey){
    const rider=group(body,-.03,1.32,0);
    ball(rider,silk,.14,.28,0,.17,.29,.17).rotation.z=-.79;
    ball(rider,'#ad7452',.31,.51,0,.117,.123,.111);
    ball(rider,silk,.298,.574,0,.137,.083,.135);
    ball(rider,cream,.398,.543,0,.087,.022,.105);
    ball(rider,'#e2ebff',.302,.634,0,.093,.024,.084);
    for(const side of [-1,1]){
      beam(rider,cream,[-.055,.08,side*.15],[.16,-.05,side*.29],.064,true);
      beam(rider,'#322825',[.16,-.05,side*.29],[.045,-.22,side*.30],.053,true);
      beam(rider,silk,[.22,.39,side*.12],[.43,.26,side*.20],.060,true);
      beam(rider,'#d9e3ff',[.43,.26,side*.20],[.54,.22,side*.16],.037,true);
    }
  }
  const legs=[];
  for(const fore of [-1,1]) for(const side of [-1,1]){
    const hip=group(body,fore*.39,1.02,side*.17);
    beam(hip,coat,[0,0,0],[.015,-.39,0],fore===1?.078:.105,true);
    const knee=group(hip,.015,-.39,0);
    beam(knee,dark,[0,0,0],[0,-.48,0],.050,true);
    box(knee,dark,.03,-.49,0,.133,.09,.13);
    legs.push([hip,knee,fore,side]);
  }
  if(jockey){
    root.traverse(part=>{if(part.isMesh) part.userData.racingSubject=true;});
  }
  return {root, animate(time,phase=0){
    const stride=time*10+phase;
    body.position.y=.08+.084*Math.cos(stride*2);
    body.rotation.z=.052*Math.sin(stride);
    tail.rotation.y=.24*Math.sin(stride);
    legs.forEach(([hip,knee,fore,side])=>{
      const step=stride+side*.95+(fore===1?0:Math.PI);
      hip.rotation.z=.66*Math.cos(step);
      knee.rotation.z=Math.max(0,Math.sin(step))*(fore===1?1.16:-.87);
    });
  }};
}
