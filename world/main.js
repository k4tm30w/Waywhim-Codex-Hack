import * as T from 'three';
import { race } from './race.js';
import { night } from './night.js';
import { inkDrawing,paperWidth,paperHeight } from './ink.js';
import { presentDay } from './present.js';
import { pointillism } from './particles.js';

const options=window.__waywhimInitial;
const root=document.getElementById('world');
const poster=document.getElementById('poster');
const isNight=options.stop===1;
const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const rad=Math.PI/180;
let goal=options.progress, progress=goal;
let heading=options.heading, cue=options.cue;
let follow=options.follow===true, manualHold=false;
let yaw=heading===null?0:heading*rad, touchYaw=yaw, zoom=1, touchZoom=1;
let pitch=0,touchPitch=0;
const send=message=>window.ReactNativeWebView?.postMessage(message);
window.__updateWaywhim=state=>{
  if(Number.isFinite(state.progress)) goal=T.MathUtils.clamp(state.progress,0,1);
  if(Number.isFinite(state.cue)) cue=T.MathUtils.clamp(Math.floor(state.cue),0,3);
  if(state.heading===null&&heading!==null) touchYaw=yaw;
  heading=state.heading;
  if(typeof state.follow==='boolean'){
    if(state.follow&&!follow) manualHold=false;
    follow=state.follow;
  }
};

const pointers=new Map();
const ripples=[new T.Vector3(0,0,-10),new T.Vector3(0,0,-10)];
let nextRipple=0;
let pinchSpan=0,lastBearing=-1,lastSend=0;
function span(){
  const [a,b]=pointers.values();
  return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;
}
function publishBearing(angle=touchYaw){
  const now=performance.now();
  const bearing=((angle/rad)%360+360)%360;
  if(now-lastSend<34||Math.abs(bearing-lastBearing)<.30) return;
  lastSend=now;
  lastBearing=bearing;
  send('bearing:'+bearing.toFixed(1));
}
root.addEventListener('pointerdown',event=>{
  pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
  root.setPointerCapture?.(event.pointerId);
  pinchSpan=span();
  if(!reduced&&pointers.size===1&&progress>.12){
    const bounds=root.getBoundingClientRect();
    const x=2*(event.clientX-bounds.left)/Math.max(1,bounds.width)-1;
    const y=1-2*(event.clientY-bounds.top)/Math.max(1,bounds.height);
    ripples[nextRipple].set(x,y,performance.now()/1000);
    nextRipple=(nextRipple+1)%ripples.length;
  }
});
root.addEventListener('pointermove',event=>{
  const previous=pointers.get(event.pointerId);
  if(!previous) return;
  pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
  if(pointers.size>=2){
    const nextSpan=span();
    if(pinchSpan>1&&nextSpan>1) touchZoom=T.MathUtils.clamp(touchZoom*(nextSpan/pinchSpan),.68,1.9);
    pinchSpan=nextSpan;
    return;
  }
  if(heading!==null) return;
  const dx=event.clientX-previous.x;
  // Drag left to turn clockwise ("grab the world"), the same direction as the compass.
  touchYaw-=dx*.0075;
  touchPitch=T.MathUtils.clamp(touchPitch+(event.clientY-previous.y)*.0035,-.32,.42);
  if(Math.abs(dx)>1.5&&follow&&!manualHold){
    manualHold=true;
    send('manual');
  }
  publishBearing();
});
for(const name of ['pointerup','pointercancel','lostpointercapture']){
  root.addEventListener(name,event=>{
    pointers.delete(event.pointerId);
    pinchSpan=span();
    if(name==='pointerup'&&heading===null){
      lastSend=0;
      publishBearing();
    }
  });
}

let sketch;
const ink=document.createElement('canvas');
ink.className='ink';
root.appendChild(ink);
const inkCtx=ink.getContext('2d');
let drawnWidth=0,drawnHeight=0;
function layoutInk(width,height){
  if(width===drawnWidth&&height===drawnHeight) return;
  drawnWidth=width;
  drawnHeight=height;
  const pixel=Math.min(devicePixelRatio||1,2);
  ink.width=Math.round(width*pixel);
  ink.height=Math.round(height*pixel);
  inkCtx.setTransform(pixel,0,0,pixel,0,0);
  const fit=Math.min(width/paperWidth,height/paperHeight);
  const w=fit*paperWidth,h=fit*paperHeight;
  sketch??=inkDrawing(options.stop);
  inkCtx.drawImage(sketch.source,(width-w)/2,(height-h)/2,w,h);
}

// Fixed, grounded eye: the world is spread around the viewer, who only turns their head.
const eye=new T.Vector3(0,1.62,0);
const pitchBias=isNight?[.10,.06,.30,.10]:[.06,.03,.10,.06];
let bias=pitchBias[cue];
let sceneApi=null, revealed=false, previousTarget=null, lastTarget=-1, lastTargetSend=0;
const shortest=(to,from)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));
function publishTarget(degrees){
  const now=performance.now();
  if(now-lastTargetSend<100) return;
  if(Math.abs(shortest(degrees*rad,lastTarget*rad))<.4*rad&&lastTarget>=0) return;
  lastTargetSend=now;
  lastTarget=degrees;
  send('target:'+degrees.toFixed(1));
}

function fallback(){
  root.querySelector('canvas[data-engine]')?.remove();
  root.classList.add('fallback');
  const tick=()=>{
    progress+=(goal-progress)*.15;
    layoutInk(Math.max(1,root.clientWidth),Math.max(1,root.clientHeight));
    const mix=T.MathUtils.smoothstep(progress,.06,.89);
    poster.style.opacity=mix;
    ink.style.opacity=1-mix;
    requestAnimationFrame(tick);
  };
  tick();
  send('waywhim-ready');
}

function start(){
  const renderer=new T.WebGLRenderer({alpha:true,antialias:false,powerPreference:'high-performance'});
  root.insertBefore(renderer.domElement,ink);
  const pixel=Math.min(devicePixelRatio||1,1.65);
  renderer.setPixelRatio(pixel);
  renderer.setClearColor(0,0);
  renderer.autoClear=false;
  const present=presentDay(options.stop);
  ink.style.opacity=0;
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(60,1,.1,155);
  let baseFov=60;
  scene.fog=new T.FogExp2('#070d1d',.021);
  scene.add(new T.HemisphereLight(0x9ab9ff,0x141c45,1.14));
  const light=new T.DirectionalLight(0xc5d5ff,1.31);
  light.position.set(-8,11,7);
  scene.add(light);
  const uniforms={
    uProgress:{value:progress},uTime:{value:0},uPixel:{value:pixel},
    uFocus:{value:new T.Vector3(0,1,-10)},uLight:{value:.34},
    uClock:{value:0},uAspect:{value:1},uRipples:{value:ripples},uMotion:{value:reduced?0:1},
  };
  const build=isNight?night:race;
  const animate=pointillism(scene,s=>(sceneApi=build(s)),present.strokes,uniforms);
  let running=true, width=0, height=0, ready=false;
  renderer.domElement.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    if(running){running=false;fallback();}
  });
  const target=new T.Vector3();
  let last=performance.now(), time=0;
  const render=now=>{
    if(!running) return;
    try{
      const dt=T.MathUtils.clamp((now-last)/1000,0,.054);
      last=now;
      const blend=1-Math.exp(-7.5*dt),focusBlend=1-Math.exp(-3.3*dt);
      if(!reduced&&document.visibilityState!=='hidden') time+=dt;
      progress+=(goal-progress)*blend;
      if(Math.abs(goal-progress)<.0004) progress=goal;
      const w=Math.max(1,root.clientWidth),h=Math.max(1,root.clientHeight);
      if(width!==w||height!==h){
        width=w;height=h;
        renderer.setSize(w,h,false);
        camera.aspect=w/h;
        // ~64° horizontal field where possible, capped so tall phones are not fish-eyed.
        baseFov=T.MathUtils.clamp(2*Math.atan(Math.tan(34*rad)/camera.aspect)/rad,50,72);
        uniforms.uAspect.value=camera.aspect;
        camera.updateProjectionMatrix();
      }
      if(!revealed&&progress>.14){
        revealed=true;
        sceneApi.align(time,((yaw/rad)%360+360)%360);
      }
      const targetBearing=sceneApi.target(cue);
      // Feed-forward the target's angular speed so follow keeps pace with the gallop.
      const targetSpeed=previousTarget===null||dt<=0?0:
        T.MathUtils.clamp(shortest(targetBearing*rad,previousTarget*rad)/dt,-1.2,1.2);
      previousTarget=targetBearing;
      uniforms.uFocus.value.lerp(sceneApi.focus,focusBlend);
      if(progress>.58) publishTarget(targetBearing);
      if(heading===null){
        if(follow&&!manualHold&&pointers.size===0&&progress>.72){
          const tracking=T.MathUtils.smoothstep(progress,.72,1);
          touchYaw+=tracking*(targetSpeed*dt+shortest(targetBearing*rad,touchYaw)*(1-Math.exp(-2.4*dt)));
          publishBearing();
        }
        yaw+=(touchYaw-yaw)*blend;
      }else{
        const compassDelta=shortest(heading*rad,yaw);
        yaw+=compassDelta*(Math.abs(compassDelta)<.00006?1:blend);
        if(progress<.92) publishBearing(yaw);
      }
      zoom+=(touchZoom-zoom)*(Math.abs(touchZoom-zoom)<.00006?1:blend);
      pitch+=(touchPitch-pitch)*blend;
      bias+=(pitchBias[cue]-bias)*focusBlend;
      const look=T.MathUtils.clamp(T.MathUtils.lerp(isNight?.11:.045,bias,T.MathUtils.smoothstep(progress,.20,.87))+pitch,-.4,.62);
      const fov=T.MathUtils.clamp(baseFov/zoom,30,86);
      if(Math.abs(camera.fov-fov)>.0001){camera.fov=fov;camera.updateProjectionMatrix();}
      camera.position.copy(eye);
      target.set(eye.x+Math.sin(yaw)*Math.cos(look),eye.y+Math.sin(look),eye.z-Math.cos(yaw)*Math.cos(look));
      camera.lookAt(target);
      uniforms.uProgress.value=progress;
      uniforms.uTime.value=time;
      uniforms.uClock.value=performance.now()/1000;
      uniforms.uLight.value+=( (cue===0?.34:cue===3?.22:.91)-uniforms.uLight.value)*focusBlend;
      renderer.clear();
      const modern=1-T.MathUtils.smoothstep(progress,.11,.72);
      if(modern>.001){
        present.fade(modern);
        renderer.render(present.scene,camera);
      }
      if(progress>.004){
        renderer.clearDepth();
        animate(time,progress);
        renderer.render(scene,camera);
      }
      if(!ready){
        ready=true;
        send('waywhim-ready');
      }
      requestAnimationFrame(render);
    }catch(error){
      console.error(error);
      running=false;
      fallback();
    }
  };
  requestAnimationFrame(render);
}
try{start();}catch(error){console.warn(error);fallback();}
