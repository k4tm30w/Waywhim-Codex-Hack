import React, { useEffect, useMemo, useRef } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import mapData from './geo/little-india.json';

type CityMapProps = {
  stop: number;
  progress: number;
  transit: boolean;
  overview: boolean;
  selected?: number | null;
  onPin: (i: number) => void;
  reset: number;
};

type MapState = Omit<CityMapProps, 'onPin'> & { headerClearance: number };

const background = '#070d1d';
const attribution = 'https://www.openstreetmap.org/copyright';

function mapDocument(initialState: MapState) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
  *{box-sizing:border-box}
  html,body{margin:0;width:100%;height:100%;overflow:hidden;background:${background};overscroll-behavior:none}
  body{font-family:system-ui,sans-serif;color:#dce9fc}
  canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none}
  button{font:inherit;color:inherit;-webkit-tap-highlight-color:transparent;cursor:pointer;touch-action:manipulation}
  button:focus-visible{outline:2px solid #ebfff8;outline-offset:2px}
  .pin{--pin:#88e9fa;--halo:#88e9fa66;position:absolute;z-index:1;display:grid;place-items:center;
    width:48px;height:48px;margin:-24px 0 0 -24px;padding:0;border:0;border-radius:50%;
    background:radial-gradient(circle,#88a9ff33 13px,transparent 24px)}
  .pin.lilac{--pin:#c4b1ff;--halo:#c4b1ff70}
  .pin span{display:grid;place-items:center;width:26px;height:26px;border:1px solid var(--pin);
    border-radius:50%;background:#10243b;color:var(--pin);font-size:13px;font-weight:750}
  .pin.active{background:radial-gradient(circle,var(--halo) 17px,transparent 24px)}
  .pin.active span{width:31px;height:31px;background:var(--pin);color:#0b1630}
  .pin.active::before{content:"";position:absolute;inset:3px;border:1px solid var(--pin);
    border-radius:50%;pointer-events:none}
  #controls{position:absolute;right:15px;bottom:47px;z-index:2;display:grid;gap:6px}
  #controls button{display:grid;place-items:center;width:48px;height:48px;padding:0;
    border:1px solid #486383;background:#0c192ceb;color:#d4ebff}
  #controls button:active{background:#203754}
  #zoom{display:grid;border-radius:14px;overflow:hidden;box-shadow:0 4px 15px #03060b80}
  #zoom button{font-size:21px;line-height:1}
  #zoom button:focus-visible{outline-offset:-4px}
  #zoomIn{border-radius:14px 14px 0 0}
  #controls #zoomOut{border-radius:0 0 14px 14px;border-top:0}
  #recenter{border-radius:14px;box-shadow:0 4px 15px #03060b80}
  #recenter svg{width:19px;height:19px}
  #info{position:absolute;left:13px;bottom:33px;display:flex;align-items:flex-start;flex-direction:column;gap:3px}
  #scenario,#credit{background:#070d1de8;border-radius:4px;color:#afbbd2;font-size:10px;line-height:1.25;padding:3px 5px}
  #scenario[hidden]{display:none}
  #credit{border:0;text-align:left;text-decoration:underline;text-underline-offset:2px}
</style></head><body>
<canvas id="map" aria-label="Interactive street map of Little India and Farrer Park"></canvas>
<button class="pin" id="pin0" aria-label="Stop 1, Farrer Park"><span>1</span></button>
<button class="pin lilac" id="pin1" aria-label="Stop 2, New World"><span>2</span></button>
<div id="controls"><div id="zoom" role="group" aria-label="Map zoom">
<button id="zoomIn" aria-label="Zoom in">+</button><button id="zoomOut" aria-label="Zoom out">−</button>
</div><button id="recenter" aria-label="Recenter map">
<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
  <circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>
</svg></button></div>
<div id="info"><div id="scenario"></div><button id="credit">© OpenStreetMap contributors</button></div>
<script>
(() => {
const data = ${JSON.stringify(mapData)};
let state = ${JSON.stringify(initialState)};
const canvas = document.getElementById('map');
const ctx = canvas.getContext('2d');
const base = document.createElement('canvas');
const basemap = base.getContext('2d');
const pins = [document.getElementById('pin0'), document.getElementById('pin1')];
const scenario = document.getElementById('scenario');
const titles = [['Farrer Park','Race Course Road'],['New World','City Square Mall']];
const stationIndices = [[1,0],[1,2]];
const mint = '#a6f2d5';
const colors = ['#89e9fa','#c6b2ff'];
const landColors = ['#172a42','#14263e','#192e49'];
let width = 0, height = 0, ratio = 1, pending = false, baseDirty = true;
let camera = {x:0,y:0,scale:1};
let fitted = camera;
let manualCamera = false;
let manualZoom = false;
let zoomAnimation = null;
let displayProgress = state.progress;
let progressFrom = displayProgress, progressStarted = 0;
let lastFrame = -Infinity;
let visible = {left:26,right:26,top:121,bottom:91};
let labelRects = [];
const pointer = new Map();
let gestureStart = null, lastTap = null, lastTouch = -Infinity;
const send = message => {
  const serialized = JSON.stringify(message);
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(serialized);
  else if (window.parent !== window) window.parent.postMessage(serialized, '*');
};
const clamp = (v,lo,hi) => Math.max(lo,Math.min(hi,v));
const point = (x,y) => [x * camera.scale + camera.x, y * camera.scale + camera.y];
const translate = ([x,y]) => point(x,y);
const route = () => data.routes[state.stop][state.transit ? 1 : 0];
const activePin = () => state.overview && state.selected !== undefined ? state.selected : state.stop;
const labelTop = () => state.headerClearance ?? 84;
const trip = data.routes.map(options => options.map(segments => {
  let length = 0;
  const edges = [];
  segments.forEach(segment => segment.slice(1).forEach((b,i) => {
    const a = segment[i];
    const distance = Math.hypot(b[0]-a[0],b[1]-a[1]);
    if (distance) {
      edges.push({a,b,distance,start:length});
      length += distance;
    }
  }));
  return {edges,length};
}));

function projectFeatures(features) {
  return features.map((coordinates,i) => {
    const path = new Path2D();
    path.moveTo(coordinates[0],coordinates[1]);
    let left = coordinates[0], right = left, top = coordinates[1], bottom = top;
    for (let j = 2; j < coordinates.length; j += 2) {
      const x = coordinates[j], y = coordinates[j+1];
      path.lineTo(x,y);
      left = Math.min(left,x); right = Math.max(right,x);
      top = Math.min(top,y); bottom = Math.max(bottom,y);
    }
    return {path,left,right,top,bottom,shade:i % landColors.length};
  });
}
const layers = data.layers.map(projectFeatures);

function queueDraw() {
  if (!pending) {
    pending = true;
    requestAnimationFrame(draw);
  }
}

function markerAt(progress) {
  const {edges,length} = trip[state.stop][state.transit ? 1 : 0];
  const covered = progress*length;
  const edge = edges.find(e => covered < e.start+e.distance) || edges[edges.length-1];
  const t = clamp((covered-edge.start)/edge.distance,0,1);
  const dx = edge.b[0]-edge.a[0], dy = edge.b[1]-edge.a[1];
  return {x:edge.a[0]+dx*t,y:edge.a[1]+dy*t,heading:Math.atan2(dy,dx)};
}

function updateFollow(marker) {
  if (manualCamera) return;
  let next = fitted;
  if (marker && displayProgress > 0) {
    const t = Math.min(1,displayProgress/.25);
    const eased = t*t*(3-2*t);
    const scale = fitted.scale*(1+.65*eased);
    const [destX,destY] = data.stops[state.stop];
    const [left,right] = [visible.left,width-visible.right];
    const [top,bottom] = [visible.top,height-visible.bottom];
    const centerX = (left+right)/2, centerY = (top+bottom)/2;
    const anchor = (position,target,low,high,center,offset) => {
      const start = clamp(position*fitted.scale+offset,low,high);
      const focus = clamp(center-(target-position)*scale*.18,low,high);
      return start+(focus-start)*eased-position*scale;
    };
    next = {
      x:anchor(marker.x,destX,left,right,centerX,fitted.x),
      y:anchor(marker.y,destY,top,bottom,centerY,fitted.y),
      scale
    };
  }
  if (camera.x === next.x && camera.y === next.y && camera.scale === next.scale) return;
  camera = next;
  baseDirty = true;
}

function fit(keepManual = false) {
  const points = state.overview ? [data.hotel,...data.stops] : route().flat();
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const x1 = Math.min(...xs), x2 = Math.max(...xs), y1 = Math.min(...ys), y2 = Math.max(...ys);
  visible = {
    left:Math.min(55,width*.15), right:Math.min(63,width*.17),
    top:Math.max(labelTop()+25,Math.min(138,height*.31)),
    bottom:Math.min(114,height*(state.overview ? .18 : .23))
  };
  const boxWidth = Math.max(40,width-visible.left-visible.right);
  const boxHeight = Math.max(40,height-visible.top-visible.bottom);
  const fitScale = Math.min(.83,boxWidth/Math.max(290,x2-x1),boxHeight/Math.max(300,y2-y1));
  fitted = {
    x: visible.left + boxWidth/2 - (x1+x2)/2 * fitScale,
    y: visible.top + boxHeight/2 - (y1+y2)/2 * fitScale,
    scale:fitScale
  };
  zoomAnimation = null;
  if (!keepManual) manualCamera = manualZoom = false;
  queueDraw();
}

function resize() {
  const nextWidth = canvas.clientWidth, nextHeight = canvas.clientHeight;
  const nextRatio = Math.min(2.5, window.devicePixelRatio || 1);
  if (!nextWidth || !nextHeight || (width===nextWidth && height===nextHeight && ratio===nextRatio)) return;
  if (manualCamera) {
    camera = {
      x:camera.x+(nextWidth-width)/2,
      y:camera.y+(nextHeight-height)/2,
      scale:camera.scale
    };
  }
  width = nextWidth; height = nextHeight; ratio = nextRatio;
  canvas.width = base.width = Math.round(width * ratio);
  canvas.height = base.height = Math.round(height * ratio);
  baseDirty = true;
  fit(manualCamera);
}

function paintBase() {
  const g = basemap;
  g.setTransform(ratio,0,0,ratio,0,0);
  g.fillStyle = '${background}';
  g.fillRect(0,0,width,height);
  const atmosphere = g.createRadialGradient(width*.48,height*.53,8,width*.48,height*.53,Math.max(width,height)*.74);
  atmosphere.addColorStop(0,'#14233b');
  atmosphere.addColorStop(1,'#090f20');
  g.fillStyle = atmosphere;
  g.fillRect(0,0,width,height);
  const unit = camera.scale;
  const minX = (-camera.x-16)/unit, maxX = (width-camera.x+16)/unit;
  const minY = (-camera.y-16)/unit, maxY = (height-camera.y+16)/unit;
  g.translate(camera.x,camera.y);
  g.scale(unit,unit);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const render = (i,fill,stroke,pixels) => {
    if (fill) g.fillStyle = fill;
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = pixels / unit;
    }
    for (const feature of layers[i]) {
      if (feature.right<minX || feature.left>maxX || feature.bottom<minY || feature.top>maxY) continue;
      if (i === 0) g.fillStyle = landColors[feature.shade];
      if (fill) g.fill(feature.path);
      if (stroke) g.stroke(feature.path);
    }
  };
  render(0,'#172b44','#243c56',.55);
  render(1,'#16363b','#285451',.7);
  render(2,'#263c54',unit > .45 ? '#32506a' : null,.37);
  render(3,'#081625','#24445f',1);
  render(4,null,'#14283f',Math.max(3,unit*8));
  render(4,null,'#2c5266',Math.max(1.1,unit*3));
  if (unit > .24) render(5,null,unit > .5 ? '#3d5267' : '#32465b',.58);
  render(6,null,'#435b75',.88);
  render(7,null,'#192941',3.4);
  render(8,null,'#17263d',4.6);
  render(7,null,'#506c8e',1.25);
  render(8,null,'#5d7b9c',1.65);
  g.setTransform(ratio,0,0,ratio,0,0);
  const shade = g.createLinearGradient(0,0,0,height);
  shade.addColorStop(0,'#070d1de8');
  shade.addColorStop(.23,'#070d1d12');
  shade.addColorStop(.80,'#070d1d00');
  shade.addColorStop(1,'#070d1dbd');
  g.fillStyle = shade;
  g.fillRect(0,0,width,height);
}

function reserve(x,y,w,h) {
  const rect = [x,y,x+w,y+h];
  const collision = labelRects.some(r => rect[0]<r[2] && rect[2]>r[0] && rect[1]<r[3] && rect[3]>r[1]);
  if (collision || rect[0]<6 || rect[2]>width-6 || rect[1]<labelTop() || rect[3]>height-40) return false;
  labelRects.push(rect);
  return true;
}

function text(str,x,y,ink) {
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#090f20f5';
  ctx.lineWidth = 3.5;
  ctx.strokeText(str,x,y);
  ctx.fillStyle = ink;
  ctx.fillText(str,x,y);
}

function roadLabels() {
  const used = new Set();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [name,rank,coordinates] of data.roads) {
    if (used.has(name) || (rank>17 && camera.scale<.40)) continue;
    ctx.font = rank<7 ? '550 10px system-ui' : '500 9px system-ui';
    const w = ctx.measureText(name).width;
    const candidates = [];
    for (let i=0;i<coordinates.length-2;i+=2) {
      const [x,y] = point(coordinates[i],coordinates[i+1]);
      const [a,b] = point(coordinates[i+2],coordinates[i+3]);
      const distance = Math.hypot(a-x,b-y);
      if (distance > w*.58) candidates.push({x:(x+a)/2,y:(y+b)/2,angle:Math.atan2(b-y,a-x),distance});
    }
    candidates.sort((a,b) => b.distance-a.distance);
    for (const candidate of candidates) {
      let {x,y,angle} = candidate;
      if (angle > Math.PI/2) angle -= Math.PI;
      if (angle < -Math.PI/2) angle += Math.PI;
      const rw = Math.abs(Math.cos(angle))*w+13;
      const rh = Math.abs(Math.sin(angle))*w+15;
      if (!reserve(x-rw/2,y-rh/2,rw,rh)) continue;
      ctx.save(); ctx.translate(x,y); ctx.rotate(angle);
      text(name,0,0,rank<7 ? '#acbdd5' : '#8c9fb9');
      ctx.restore();
      used.add(name);
      break;
    }
  }
}

function detailLabels() {
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.font = '600 9px system-ui';
  for (const [label,p] of data.places) {
    const [x,y] = translate(p);
    const w = ctx.measureText(label).width;
    if (reserve(x-w/2-5,y-8,w+10,16)) text(label,x,y,'#98b9be');
  }
}

function pinLabels() {
  const selected = activePin();
  const order = selected === 1 ? [1,0] : [0,1];
  for (const i of order) {
    const [x,y] = translate(data.stops[i]);
    const pin = pins[i];
    pin.hidden = x<-14 || x>width+14 || y<labelTop()+22 || y>height-25;
    pin.style.display = pin.hidden ? 'none' : 'grid';
    pin.style.left = x+'px';
    pin.style.top = y+'px';
    const active = i === selected;
    pin.classList.toggle('active',active);
    pin.setAttribute('aria-pressed',String(active));
    const radius = active ? 23 : 19;
    labelRects.push([x-radius,y-radius,x+radius,y+radius]);
  }
}

function titleLabels() {
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const selected = activePin();
  for (const i of selected === 1 ? [1,0] : [0,1]) {
    if (pins[i].hidden) continue;
    const [x,y] = translate(data.stops[i]);
    const [title,subtitle] = titles[i];
    const active = i === selected;
    const titleFont = active ? '780 14px system-ui' : '650 13px system-ui';
    ctx.font = titleFont;
    const nameWidth = ctx.measureText(title).width;
    ctx.font = '500 9px system-ui';
    const w = Math.max(nameWidth,ctx.measureText(subtitle).width);
    const preferred = i === 0 ? [x+29,x-w-29] : [x-w-29,x+29];
    const centered = clamp(x-w/2,10,width-w-10);
    for (const [u,v] of [[preferred[0],y-14],[preferred[1],y-14],[centered,y+28],[centered,y-55]]) {
      if (!reserve(u-3,v,w+6,28)) continue;
      ctx.font = titleFont;
      text(title,u,v+7,active ? '#f2f7ff' : '#b7c8de');
      ctx.font = '500 9px system-ui';
      text(subtitle,u,v+20,'#c3cee0');
      break;
    }
  }
}

function routes() {
  route().forEach((segment,i) => {
    ctx.beginPath();
    segment.forEach((p,j) => {
      const [x,y] = translate(p);
      if (!j) ctx.moveTo(x,y); else ctx.lineTo(x,y);
    });
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const rail = state.transit && i === 1;
    ctx.setLineDash([]);
    ctx.strokeStyle = rail ? '#1b1535' : '#061624';
    ctx.lineWidth = rail ? 7 : 8;
    ctx.stroke();
    ctx.strokeStyle = rail ? colors[1] : '#82d9e9';
    ctx.lineWidth = rail ? 3 : 3.5;
    if (rail) ctx.setLineDash([4,6]);
    ctx.stroke();
    ctx.setLineDash([]);
  });
}

function stationLabels() {
  if (!state.transit || state.overview) return;
  ctx.font = '650 10px system-ui';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (const i of stationIndices[state.stop]) {
    const [codes,name,p] = data.stations[i];
    const code = codes.split('/')[i === 1 ? state.stop : 0];
    const [x,y] = translate(p);
    ctx.beginPath(); ctx.arc(x,y,5,0,Math.PI*2);
    ctx.fillStyle = '#211939'; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = colors[1]; ctx.stroke();
    for (const label of [code+' '+name,code]) {
      const w = ctx.measureText(label).width;
      const places = [[x+10,y],[x-w-10,y],[x-w/2,y+14],[x-w/2,y-14]];
      const spot = places.find(([u,v]) => reserve(u-2,v-7,w+4,14));
      if (spot) {
        text(label,spot[0],spot[1],'#dbccff');
        break;
      }
    }
  }
}

function hotelLabel(x,y) {
  const name = 'Hotel Mi Rochor';
  ctx.font = '650 10px system-ui';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(name).width;
  for (const [u,v] of [[x+14,y],[x-w-14,y],[x-w/2,y+18]]) {
    if (!reserve(u-2,v-7,w+4,14)) continue;
    text(name,u,v,'#c4efdf');
    break;
  }
}

function hotelDot() {
  if (!state.overview && state.stop > 0) return;
  const [x,y] = translate(data.hotel);
  if (state.overview || state.progress > .008) {
    ctx.beginPath(); ctx.arc(x,y,6,0,Math.PI*2);
    ctx.fillStyle = '#0e2531'; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = mint; ctx.stroke();
    ctx.beginPath(); ctx.arc(x,y,2,0,Math.PI*2);
    ctx.fillStyle = mint; ctx.fill();
  }
  hotelLabel(x,y);
}

function drawLocationMarker(x,y,heading) {
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(heading);
  const beam = ctx.createLinearGradient(1,0,42,0);
  beam.addColorStop(0,'#a6f2d58a');
  beam.addColorStop(1,'#a6f2d500');
  ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(42,-19); ctx.lineTo(42,19); ctx.closePath();
  ctx.fillStyle = beam; ctx.fill();
  const halo = ctx.createRadialGradient(0,0,5,0,0,16);
  halo.addColorStop(0,'#a6f2d567');
  halo.addColorStop(1,'#a6f2d500');
  ctx.beginPath(); ctx.arc(0,0,16,0,Math.PI*2);
  ctx.fillStyle = halo; ctx.fill();
  ctx.beginPath(); ctx.arc(0,0,13,0,Math.PI*2);
  ctx.fillStyle = '#a6f2d52e'; ctx.fill();
  ctx.strokeStyle = '#a6f2d55c'; ctx.lineWidth = 1; ctx.stroke();
  ctx.beginPath(); ctx.arc(0,0,6.3,0,Math.PI*2);
  ctx.fillStyle = mint; ctx.fill();
  ctx.strokeStyle = '#dcfff0'; ctx.lineWidth = 1.3; ctx.stroke();
  ctx.restore();
}

function reliefAt(scale) {
  const t = clamp((scale/fitted.scale-1.04)/.52,0,1);
  return t*t*(3-2*t);
}

function landmarkRelief() {
  return manualCamera && manualZoom ? reliefAt(camera.scale) : 0;
}

function drawLandmarks() {
  const rise = landmarkRelief();
  if (!rise) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0,labelTop(),width,height-labelTop());
  ctx.clip();
  data.stops.forEach((location,i) => {
    const [pinX,pinY] = translate(location);
    if (pinX<-85 || pinX>width+85 || pinY<labelTop() || pinY>height+60) return;
    const size = clamp(Math.sqrt(camera.scale/fitted.scale),1,1.55);
    const x = pinX, y = pinY-25*rise;
    const [roof,front,side,edge,light] = i
      ? ['#ac8deb','#7257af','#382655','#decaff','#fff2d3']
      : ['#74cfe4','#316c89','#193d60','#b0f2ff','#d8ffff'];
    const project = ([u,v,z]) => [(u-v*.46)*size,(u*.15+v*.44-z*rise)*size];
    const face = (points,fill,outline=edge) => {
      ctx.beginPath();
      points.forEach((point,j) => {
        const [a,b] = project(point);
        if (j) ctx.lineTo(a,b); else ctx.moveTo(a,b);
      });
      ctx.closePath();
      ctx.fillStyle = fill; ctx.fill();
      if (outline) {ctx.strokeStyle=outline;ctx.stroke();}
    };
    const box = (a,b,w,d,bottom,top) => {
      face([[a+w,b,bottom],[a+w,b+d,bottom],[a+w,b+d,top],[a+w,b,top]],side);
      face([[a,b+d,bottom],[a+w,b+d,bottom],[a+w,b+d,top],[a,b+d,top]],front);
      face([[a,b,top],[a+w,b,top],[a+w,b+d,top],[a,b+d,top]],roof);
    };
    const lamp = (p,r=1.1) => {
      const [a,b] = project(p);
      ctx.beginPath(); ctx.arc(a,b,r,0,Math.PI*2);
      ctx.fillStyle = light; ctx.fill();
    };
    ctx.save();
    ctx.translate(x,y);
    ctx.globalAlpha = rise;
    ctx.lineJoin = 'round';
    ctx.lineWidth = .8;
    // Draw the feathered shadow directly to avoid WebView blur layers at zoom.
    ctx.save();
    ctx.translate(5,6);
    ctx.rotate(.15);
    ctx.scale(34*size,13*size);
    const shadow = ctx.createRadialGradient(0,0,.25,0,0,1);
    shadow.addColorStop(0,'#040817d9');
    shadow.addColorStop(1,'#04081700');
    ctx.beginPath(); ctx.arc(0,0,1,0,Math.PI*2);
    ctx.fillStyle = shadow; ctx.fill();
    ctx.restore();
    box(-27,-8,54,16,0,2);
    if (i === 0) {
      // Racecourse grandstand with stepped seating and a pitched canopy.
      box(-23,-6,46,12,2,7);
      box(-22,-6,44,8,7,10);
      box(-21,-5,42,5,10,13);
      for (const u of [-20,-10,0,10,20]) box(u,-5,1.5,2,12,24);
      face([[25,-8,24],[25,-2,33],[25,8,24]],side);
      face([[-25,-2,33],[25,-2,33],[25,8,24],[-25,8,24]],roof);
      face([[-25,-8,24],[25,-8,24],[25,-2,33],[-25,-2,33]],'#5ab2cd');
      for (let j=-19;j<=19;j+=6) lamp([j,8,6],.9);
    } else {
      // New World entrance with twin towers and a theatre marquee.
      for (const u of [-22,13]) {
        box(u,-4,9,9,2,24);
        box(u-1,-5,11,11,24,27);
        face([[u-1,6,27],[u+10,6,27],[u+4.5,.5,34]],roof);
        face([[u+10,-5,27],[u+10,6,27],[u+4.5,.5,34]],side);
        lamp([u+4.5,6,21],1.35);
      }
      box(-13,-3,26,7,17,21);
      face([[-13,4,21],[-9,4,24],[-5,4,26],[0,4,27],[5,4,26],[9,4,24],[13,4,21]],roof);
      for (let j=-10;j<=10;j+=4) lamp([j,4.2,19],1);
      lamp([0,4.2,24],1.45);
    }
    ctx.restore();
    if (rise>.35) labelRects.push([x-29*size,y-37*rise*size,x+29*size,y+10*size]);
  });
  ctx.restore();
}

function draw(now) {
  pending = false;
  if (!width || !height) return;
  const t = clamp((now-progressStarted)/90,0,1);
  const animating = displayProgress !== state.progress && t < 1;
  // Coalesce incoming progress and cap animated canvas paints at about 30 fps.
  if (animating && now-lastFrame < 30) {
    queueDraw();
    return;
  }
  if (displayProgress !== state.progress) {
    displayProgress = t === 1 ? state.progress : progressFrom+(state.progress-progressFrom)*t;
  }
  lastFrame = now;
  if (zoomAnimation) {
    const {anchor,from,to,started,focus,target} = zoomAnimation;
    const fraction = clamp((now-started)/190,0,1);
    const eased = 1-(1-fraction)**3;
    const factor = (from+(to-from)*eased)/camera.scale;
    if (focus) {
      const [x,y] = translate(focus);
      const next = {x:anchor.x+(target.x-anchor.x)*eased,y:anchor.y+(target.y-anchor.y)*eased};
      applyCamera({x,y},next,factor);
    } else {
      applyCamera(anchor,anchor,factor);
    }
    if (fraction === 1) zoomAnimation = null;
  }
  const marker = state.overview ? null : markerAt(displayProgress);
  updateFollow(marker);
  if (baseDirty) {
    paintBase();
    baseDirty = false;
  }
  ctx.setTransform(1,0,0,1,0,0);
  ctx.drawImage(base,0,0);
  ctx.setTransform(ratio,0,0,ratio,0,0);
  labelRects = [[0,height-76,172,height],[width-70,height-204,width,height-43]];
  drawLandmarks();
  if (!state.overview) routes();
  pinLabels();
  const markerPoint = marker && point(marker.x,marker.y);
  if (markerPoint) {
    const [x,y] = markerPoint;
    labelRects.push([x-14,y-14,x+14,y+14]);
  }
  titleLabels();
  hotelDot();
  stationLabels();
  roadLabels();
  detailLabels();
  if (markerPoint) drawLocationMarker(markerPoint[0],markerPoint[1],marker.heading);
  scenario.hidden = state.overview;
  scenario.textContent = state.transit ? 'Simulated route · Walk + MRT' : 'Simulated walk';
  if (animating || zoomAnimation) queueDraw();
}

function gesture() {
  const [a,b] = [...pointer.values()];
  if (!a) return;
  return b
    ? {x:(a.x+b.x)/2,y:(a.y+b.y)/2,span:Math.hypot(a.x-b.x,a.y-b.y)}
    : {x:a.x,y:a.y,span:0};
}

function applyCamera(before,after,factor) {
  const next = clamp(camera.scale*factor,fitted.scale*.65,fitted.scale*4.5);
  const zoom = next/camera.scale;
  camera = {
    x:clamp(after.x-(before.x-camera.x)*zoom,width*.23-next*1400,width*.77+next*1200),
    y:clamp(after.y-(before.y-camera.y)*zoom,height*.26-next*1500,height*.76+next*1300),
    scale:next
  };
  baseDirty = true;
}

function moveCamera(before,after,factor) {
  zoomAnimation = null;
  manualCamera = true;
  if (factor !== 1) manualZoom = true;
  applyCamera(before,after,factor);
  queueDraw();
}

function animateZoom(anchor,factor,focus) {
  const from = camera.scale;
  const to = clamp((zoomAnimation?.to ?? from)*factor,fitted.scale*.65,fitted.scale*4.5);
  if (from === to && !focus) return;
  manualCamera = manualZoom = true;
  const target = focus ? landmarkCenter(to) : anchor;
  zoomAnimation = {anchor,from,to,started:performance.now(),focus,target};
  queueDraw();
}

function eventPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {x:event.clientX-rect.left,y:event.clientY-rect.top};
}

canvas.addEventListener('pointerdown',e => {
  if ((e.pointerType === 'mouse' && e.button !== 0) || pointer.size >= 2) return;
  canvas.setPointerCapture(e.pointerId);
  const p = eventPoint(e);
  pointer.set(e.pointerId,p);
  if (pointer.size === 1) gestureStart = {p,time:e.timeStamp,moved:false,multi:false};
  else {
    gestureStart.multi = true;
    lastTap = null;
  }
});
canvas.addEventListener('pointermove',e => {
  if (!pointer.has(e.pointerId)) return;
  const previous = gesture();
  const p = eventPoint(e);
  pointer.set(e.pointerId,p);
  const current = gesture();
  if (pointer.size === 1 && !gestureStart.moved && !gestureStart.multi) {
    const start = gestureStart.p;
    if (Math.hypot(p.x-start.x,p.y-start.y)<5) return;
    gestureStart.moved = true;
    lastTap = null;
    moveCamera(start,current,1);
    return;
  }
  gestureStart.moved = true;
  moveCamera(previous,current,previous.span > 1 && current.span > 1 ? current.span/previous.span : 1);
});
canvas.addEventListener('pointerup',e => {
  if (!pointer.delete(e.pointerId) || e.pointerType !== 'touch') return;
  lastTouch = performance.now();
  if (gestureStart.multi || gestureStart.moved || e.timeStamp-gestureStart.time>250) return;
  const p = eventPoint(e);
  if (lastTap && e.timeStamp-lastTap.time<320 && Math.hypot(p.x-lastTap.x,p.y-lastTap.y)<30) {
    lastTap = null;
    animateZoom(p,1.55);
  } else {
    lastTap = {...p,time:e.timeStamp};
  }
});
for (const type of ['pointercancel','lostpointercapture']) {
  canvas.addEventListener(type,e => {
    if (pointer.delete(e.pointerId)) lastTap = null;
  });
}
canvas.addEventListener('wheel',e => {
  e.preventDefault();
  const p = eventPoint(e);
  moveCamera(p,p,Math.exp(-clamp(e.deltaY,-100,100)*.004));
},{passive:false});
canvas.addEventListener('dblclick',e => {
  if (performance.now()-lastTouch>500) animateZoom(eventPoint(e),1.55);
});
const zoomCenter = () => ({
  x:(visible.left+width-visible.right)/2,
  y:(visible.top+height-visible.bottom)/2
});
function landmarkCenter(scale) {
  const size = clamp(Math.sqrt(scale/fitted.scale),1,1.55);
  const roofClearance = (25+38*size)*reliefAt(scale)+10;
  return {
    x:(width-68)/2,
    y:Math.min(height-51,Math.max((labelTop()+height-42)/2,labelTop()+Math.max(28,roofClearance)))
  };
}

function zoomByButton(factor) {
  if (state.overview && (state.selected === 0 || state.selected === 1)) {
    const landmark = data.stops[state.selected];
    const [x,y] = translate(landmark);
    animateZoom({x,y},factor,landmark);
  } else {
    animateZoom(zoomCenter(),factor);
  }
}
document.getElementById('zoomIn').addEventListener('click',() => zoomByButton(1.4));
document.getElementById('zoomOut').addEventListener('click',() => zoomByButton(1/1.4));
document.getElementById('recenter').addEventListener('click',() => {
  zoomAnimation = null;
  manualCamera = manualZoom = false;
  queueDraw();
});
document.getElementById('credit').addEventListener('click',() => send({type:'attribution'}));
pins.forEach((button,index) => button.addEventListener('click',() => send({type:'pin',index})));

window.updateCityMap = next => {
  const refit = next.stop!==state.stop || next.overview!==state.overview ||
    next.reset!==state.reset || (next.transit!==state.transit && !next.overview) ||
    (next.progress===0 && state.progress>0);
  const changedProgress = next.progress!==state.progress;
  const changedSelection = next.selected!==state.selected;
  const changedHeader = next.headerClearance!==state.headerClearance;
  state = next;
  if (refit) {
    displayProgress = progressFrom = next.progress;
    fit();
  } else if (changedProgress) {
    progressFrom = displayProgress;
    progressStarted = performance.now();
    queueDraw();
    if (changedHeader) fit(manualCamera);
  } else if (changedHeader) {
    fit(manualCamera);
  } else if (changedSelection) {
    queueDraw();
  }
};
window.addEventListener('message',event => {
  if (event.source===window.parent && event.data?.type==='waywhim-map-state') window.updateCityMap(event.data.state);
});
window.addEventListener('resize',resize);
new ResizeObserver(resize).observe(canvas);
resize();
send({type:'ready'});
})();
</script></body></html>`;
}

export default function CityMap({ stop, progress, transit, overview, onPin, reset, selected }: CityMapProps) {
  const native = useRef<WebView<unknown>>(null);
  const web = useRef<HTMLIFrameElement>(null);
  const { top } = useSafeAreaInsets();
  // The outer header starts four pixels below the inset and uses 48px controls.
  const headerClearance = Math.ceil(top + 62);
  const state = {
    stop: stop === 1 ? 1 : 0,
    progress: Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0,
    transit,
    overview,
    headerClearance,
    selected: selected === 0 || selected === 1 ? selected : selected === undefined ? undefined : null,
    reset: Number.isFinite(reset) ? reset : 0,
  };
  const latestState = useRef(state);
  latestState.current = state;
  const initialState = useRef(state);
  const source = useMemo(() => ({ html: mapDocument(initialState.current) }), []);

  function sync() {
    if (Platform.OS === 'web') {
      web.current?.contentWindow?.postMessage({ type: 'waywhim-map-state', state: latestState.current }, '*');
    } else {
      native.current?.injectJavaScript(`window.updateCityMap?.(${JSON.stringify(latestState.current)});true;`);
    }
  }

  function receive(message: unknown) {
    if (typeof message !== 'string') return;
    let parsed: { type?: string; index?: number } | null;
    try {
      parsed = JSON.parse(message);
    } catch {
      return;
    }
    if (parsed?.type === 'ready') sync();
    if (parsed?.type === 'pin' && (parsed.index === 0 || parsed.index === 1)) onPin(parsed.index);
    if (parsed?.type === 'attribution') void Linking.openURL(attribution).catch(() => {});
  }

  useEffect(sync, [stop, progress, transit, overview, reset, selected, headerClearance]);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    function onMessage(event: MessageEvent) {
      if (event.source === web.current?.contentWindow) receive(event.data);
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onPin]);

  if (Platform.OS === 'web') {
    return (
      <View style={styles.fill}>
        {React.createElement('iframe', {
          ref: web,
          title: 'Little India tour map',
          sandbox: 'allow-scripts',
          srcDoc: source.html,
          onLoad: sync,
          style: { border: 0, width: '100%', height: '100%', position: 'absolute' },
        })}
      </View>
    );
  }

  return (
    <WebView<unknown>
      ref={native}
      source={source}
      style={styles.fill}
      containerStyle={styles.fill}
      originWhitelist={['*']}
      javaScriptEnabled
      scrollEnabled={false}
      bounces={false}
      overScrollMode="never"
      setSupportMultipleWindows={false}
      onMessage={event => receive(event.nativeEvent.data)}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: background, overflow: 'hidden' },
});
