import * as T from 'three';
import { rng, observeBake, TAU } from './models.js';

const random=rng(23192310);
const shaders=new Map(), subjectShaders=new Map();
const edgeCache=new WeakMap();
const a=new T.Vector3(), b=new T.Vector3(), c=new T.Vector3();
const d=new T.Vector3(), e=new T.Vector3();
const s=new T.Vector3(), n=new T.Vector3();
const transform=new T.Matrix4(), inverse=new T.Matrix4(), normalMatrix=new T.Matrix3();

function collect(mesh,matrix,owner,strength=1,edgeStrength=1){
  if(!mesh.isMesh||!mesh.geometry.attributes.position) return null;
  const g=mesh.geometry;
  g.computeBoundingBox();
  d.setFromMatrixColumn(matrix,0);
  e.setFromMatrixColumn(matrix,1);
  s.setFromMatrixColumn(matrix,2);
  const size=new T.Vector3();
  g.boundingBox.getSize(size);
  size.multiply(new T.Vector3(d.length(),e.length(),s.length()));
  if((size.x>19&&size.z>19)||(size.x>18&&size.y<.055)||(size.y<.046&&size.x>.34&&size.z>.3)) return null;
  const attr=g.attributes.position, index=g.index;
  const lookup=i=>index?index.getX(i):i;
  const faces=[];
  let area=0;
  for(let i=0;i<(index?index.count:attr.count);i+=3){
    a.fromBufferAttribute(attr,lookup(i)).applyMatrix4(matrix);
    b.fromBufferAttribute(attr,lookup(i+1)).applyMatrix4(matrix);
    c.fromBufferAttribute(attr,lookup(i+2)).applyMatrix4(matrix);
    d.subVectors(b,a);
    e.subVectors(c,a);
    const faceArea=d.cross(e).length()*.5;
    if(faceArea<.000001) continue;
    area+=faceArea;
    faces.push([i,area]);
  }
  if(!faces.length) return null;
  const color=mesh.material.color;
  const sourceLight=color?Math.max(color.r,color.g,color.b):.42;
  const subject=mesh.userData.racingSubject===true;
  const dim=mesh.userData.dim?.42:1;
  const luminous=mesh.material.isMeshBasicMaterial;
  const count=Math.max(4,Math.min(3000,Math.round(area*(luminous?128:66)*strength)));
  const data=[];
  if(luminous&&Math.max(size.x,size.y,size.z)<.42){
    s.copy(g.boundingBox.getCenter(new T.Vector3())).applyMatrix4(matrix);
    data.push(s.x,s.y,s.z,0,0,0,2.65);
  }
  const norm=g.attributes.normal;
  normalMatrix.getNormalMatrix(matrix);
  function store(x,y,z,w){
    data.push(x,y,z,n.x,n.y,n.z,w);
  }
  for(let j=0;j<count;j++){
    const ticket=random()*area;
    let lo=0,hi=faces.length-1;
    while(lo<hi){
      const mid=(lo+hi)>>1;
      if(faces[mid][1]<ticket) lo=mid+1;
      else hi=mid;
    }
    const i=faces[lo][0], i0=lookup(i),i1=lookup(i+1),i2=lookup(i+2);
    const v=Math.sqrt(random()), f=v*(1-random()),h=v-f,k=1-v;
    a.fromBufferAttribute(attr,i0);
    b.fromBufferAttribute(attr,i1);
    c.fromBufferAttribute(attr,i2);
    s.copy(a).multiplyScalar(k).addScaledVector(b,f).addScaledVector(c,h).applyMatrix4(matrix);
    if(norm){
      n.fromBufferAttribute(norm,i0).multiplyScalar(k)
        .addScaledVector(d.fromBufferAttribute(norm,i1),f).addScaledVector(d.fromBufferAttribute(norm,i2),h);
    }else n.subVectors(b,a).cross(d.subVectors(c,a));
    n.applyNormalMatrix(normalMatrix);
    s.addScaledVector(n,subject?.026:.015);
    store(s.x,s.y,s.z,dim*Math.min(1.5,(luminous?1.3:.33+sourceLight*.38)*(.55+random()*.7)));
  }
  const architectural=g.type!=='SphereGeometry'&&g.type!=='IcosahedronGeometry';
  if(architectural&&edgeStrength>0&&Math.max(size.x,size.y,size.z)>.19){
    let edges=edgeCache.get(g);
    if(!edges){
      edges=new T.EdgesGeometry(g,38).attributes.position;
      edgeCache.set(g,edges);
    }
    for(let i=0;i<edges.count;i+=2){
      a.fromBufferAttribute(edges,i).applyMatrix4(matrix);
      b.fromBufferAttribute(edges,i+1).applyMatrix4(matrix);
      const length=a.distanceTo(b);
      const steps=Math.min(480,Math.floor(length*(g.type==='BoxGeometry'?11:8)*edgeStrength*(dim<1?.6:1)));
      n.set(0,0,0);
      for(let j=0;j<steps;j++){
        s.copy(a).lerp(b,(j+.12+random()*.76)/steps);
        const spread=.021;
        store(s.x+(random()-.5)*spread,s.y+(random()-.5)*spread,s.z+(random()-.5)*spread,
          dim*(luminous?1.46:.89+sourceLight*.24)*(.58+random()*.69));
      }
    }
  }
  return {owner,data,subject};
}

function sampleInk(segments){
  const ends=[];
  let total=0;
  for(const segment of segments){
    total+=segment[6];
    ends.push(total);
  }
  return ()=>{
    const target=random()*total;
    let lo=0,hi=ends.length-1;
    while(lo<hi){
      const mid=(lo+hi)>>1;
      if(ends[mid]<target) lo=mid+1;
      else hi=mid;
    }
    const [x,y,z,u,v,w]=segments[lo], k=random();
    return [x+(u-x)*k,y+(v-y)*k,z+(w-z)*k];
  };
}
function cloud(parts,ink,uniforms,name){
  const count=parts.reduce((acc,p)=>acc+p.data.length/7,0);
  const pos=new Float32Array(count*3),normal=new Float32Array(count*3);
  const seeds=new Float32Array(count*4),origin=new Float32Array(count*3);
  const base=ink?sampleInk(ink):null;
  let point=0;
  for(const part of parts){
    part.start=point;
    for(let i=0;i<part.data.length;i+=7){
      const weight=part.data[i+6];
      const seed=random();
      seeds[point*4]=seed;
      seeds[point*4+1]=weight;
      seeds[point*4+2]=weight>2?6.2+random()*2.0:seed>.974?3.5+random()*1.55:1.32+random()*1.47+Math.max(0,weight-.8)*.56;
      seeds[point*4+3]=part.subject?1:0;
      if(base){
        const [x,y,z]=base();
        origin[point*3]=x;
        origin[point*3+1]=y;
        origin[point*3+2]=z;
      }
      point++;
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage));
  geo.setAttribute('aNormal',new T.BufferAttribute(normal,3).setUsage(T.DynamicDrawUsage));
  geo.setAttribute('aSeed',new T.BufferAttribute(seeds,4));
  geo.setAttribute('aOrigin',new T.BufferAttribute(origin,3));
  const material=new T.ShaderMaterial({
    uniforms:{
      ...uniforms,uAmbient:{value:!ink?1:0},uHero:{value:name.startsWith('Animated')?1:0},
    },
    vertexShader:`
      uniform float uProgress,uTime,uPixel,uAmbient,uLight,uHero,uClock,uAspect,uMotion;
      uniform vec3 uFocus,uRipples[2];
      attribute vec3 aNormal;
      attribute vec4 aSeed;
      attribute vec3 aOrigin;
      varying float vPower,vSilver,vFlare;

      float cubicEase(float t){
        return t<.5 ? 4.*t*t*t : 1.-4.*(1.-t)*(1.-t)*(1.-t);
      }

      void main(){
        vec3 p=position;
        float seed=aSeed.x;
        float alternate=fract(seed*47.319);
        if(uAmbient>.5){
          p+=vec3(sin(uTime*.46+seed*71.),cos(uTime*.52+seed*32.),sin(uTime*.21+seed*42.))*.22;
        }
        vec4 view=modelViewMatrix*vec4(p,1.);
        vec4 dest=projectionMatrix*view;
        vec3 worldNormal=normalize(aNormal+vec3(.00001));
        vec3 facing=normalize(normalMatrix*aNormal+vec3(.00001));
        vec3 toward=normalize(-view.xyz);
        float rim=pow(1.-abs(dot(facing,toward)),2.6);
        float edge=1.-step(.1,length(aNormal));
        float key=pow(max(0.,dot(worldNormal,normalize(vec3(-.43,.93,.58)))),1.3);
        float flash=.5+.5*sin(uTime*(.6+alternate*2.4)+seed*163.);
        float twinkle=pow(flash,24.)*step(.82,alternate)*uMotion;
        float focused=exp(-dot(p-uFocus,p-uFocus)*.030);

        // Staggered by point, so reversing the scrubber retraces the same assembly.
        float start=.09+seed*.34;
        float assembly=cubicEase(clamp((uProgress-start)/(.92-start+seed*.07),0.,1.));
        float inFlight=sin(assembly*3.14159265);
        vec4 inkClip=projectionMatrix*modelViewMatrix*vec4(aOrigin,1.);
        vec2 to=clamp(dest.xy/max(dest.w,.005),vec2(-2.7),vec2(2.7));
        vec2 source=inkClip.xy/max(inkClip.w,.005);
        vec2 from=inkClip.w>.08?clamp(source,vec2(-1.45),vec2(1.45)):
          normalize(to+vec2(.001))*1.25;
        float sourceVisibility=step(.08,inkClip.w)*(1.-smoothstep(.91,1.27,max(abs(source.x),abs(source.y))));
        float inView=mix(sourceVisibility,1.,smoothstep(.42,.94,assembly));
        vec2 travel=to-from;
        vec2 arc=vec2(-travel.y,travel.x)*(.14+.11*alternate)*(seed<.5?-1.:1.);
        vec2 scatter=vec2(sin(seed*585.),cos(seed*279.))*.071;
        vec2 screen=assembly>.999 ? dest.xy/max(dest.w,.005) : mix(from,to,assembly)+(arc+scatter)*inFlight;

        // The expanding ring is in viewport space, so it also works while orbiting.
        float ripple=0.;
        if(uMotion>.5&&uAmbient<.5){
          vec2 aspect=vec2(uAspect,1.);
          for(int i=0;i<2;i++){
            float age=uClock-uRipples[i].z;
            if(age>=0.&&age<1.55){
              vec2 delta=(screen-uRipples[i].xy)*aspect;
              float distance=length(delta);
              float band=(distance-age*.85)*16.;
              float wave=exp(-band*band-age*2.10);
              ripple+=wave;
              screen+=delta/(distance+.002)/aspect*wave*.026;
            }
          }
        }

        float clipW=max(dest.w,.3);
        float clipZ=mix(-.3*clipW,dest.z-step(1.8,aSeed.y)*.004*dest.w,assembly);
        gl_Position=uAmbient>.5 ? dest : vec4(screen*clipW,clipZ,clipW);
        if(assembly>.98&&dest.w<.1) gl_Position=vec4(2.,2.,2.,1.);

        float emerge=smoothstep(.065+seed*.16,.38+seed*.23,uProgress);
        float subject=aSeed.w;
        float lighting=.49+.88*key+.99*rim+.54*edge;
        float silverCoat=subject*(.08+.26*key+.42*rim);
        vSilver=clamp(.35*key+.48*rim+.32*edge+.36*seed+subject*.41,0.,1.);
        vPower=emerge*((aSeed.y*lighting+silverCoat)*(.88+focused*uLight*.48)*(1.+uHero*.30)*
          mix(.26,1.,assembly)+twinkle*.48+ripple*.84)*inView;
        vFlare=max(step(2.,aSeed.y),subject*step(.965,seed)*.66);
        // First-person 360°: points behind the eye never streak across the screen while assembling.
        vPower*=smoothstep(.02,.7,dest.w);
        if(uAmbient>.5){
          vPower=(.64*aSeed.y+twinkle*.42)*smoothstep(.09,.58,uProgress);
          vSilver=.24+seed*.46;
        }
        float perspective=clamp(17./max(2.,-view.z),.48,2.);
        gl_PointSize=uPixel*aSeed.z*perspective*(1.43+.24*edge+uHero*.12+subject*.06)*
          (1.+twinkle*.42+ripple*.24);
      }`,
    fragmentShader:`
      varying float vPower,vSilver,vFlare;
      void main(){
        vec2 offset=gl_PointCoord-.5;
        float distanceSquared=dot(offset,offset);
        if(distanceSquared>.25) discard;
        float core=exp(-distanceSquared*mix(30.,76.,vFlare));
        float halo=exp(-distanceSquared*mix(9.,7.,vFlare))*mix(.31,.35,vFlare);
        float fade=1.-smoothstep(.14,.25,distanceSquared);
        vec3 blue=vec3(.29,.43,1.);
        vec3 silver=vec3(.79,.86,1.);
        vec3 white=vec3(.94,.965,1.);
        float sheen=smoothstep(.10,1.05,vPower*.79+vSilver*.26);
        vec3 center=mix(blue,silver,sheen);
        center=mix(center,white,smoothstep(.87,1.85,vPower));
        vec3 color=mix(mix(blue,silver,.2),center,core/(core+halo));
        gl_FragColor=vec4(color,min(1.,vPower*(core+halo)*fade));
      }`,
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
  });
  const points=new T.Points(geo,material);
  points.name=name;
  points.renderOrder=2;
  points.frustumCulled=false;
  function update(){
    for(const part of parts){
      if(part.owner) normalMatrix.getNormalMatrix(part.owner.matrixWorld);
      for(let i=0,j=part.start*3;i<part.data.length;i+=7,j+=3){
        const data=part.data;
        s.set(data[i],data[i+1],data[i+2]);
        n.set(data[i+3],data[i+4],data[i+5]);
        if(part.owner){
          s.applyMatrix4(part.owner.matrixWorld);
          if(n.lengthSq()>.01) n.applyNormalMatrix(normalMatrix);
        }
        pos[j]=s.x;pos[j+1]=s.y;pos[j+2]=s.z;
        normal[j]=n.x;normal[j+1]=n.y;normal[j+2]=n.z;
      }
    }
    geo.attributes.position.needsUpdate=true;
    geo.attributes.aNormal.needsUpdate=true;
  }
  update();
  return {points,update};
}

function twilightMaterial(original,subject){
  const cache=subject?subjectShaders:shaders;
  if(cache.has(original)) return cache.get(original);
  const old=original.color;
  const value=old?old.r*.28+old.g*.47+old.b*.25:.35;
  const color=new T.Color().setRGB(.009+value*.019,.018+value*.042,.048+value*.105);
  const light=original.isMeshBasicMaterial;
  const surface={side:original.side,transparent:true,opacity:0,depthWrite:false};
  const m=subject?new T.MeshPhongMaterial({
    ...surface,
    color:new T.Color().setRGB(.046+value*.28,.083+value*.31,.156+value*.36),
    emissive:0x233c69,emissiveIntensity:.56,
    specular:0xadc5ff,shininess:24,
  }):new T.MeshLambertMaterial({...surface,color,emissive:light?0x172a57:0x040a1d});
  if(subject){
    m.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>', `
        float grazing = 1.0 - abs(dot(normal, normalize(vViewPosition)));
        float silhouette = pow(clamp(grazing, 0.0, 1.0), 2.6);
        outgoingLight += vec3(0.15, 0.22, 0.34) * silhouette;
        #include <opaque_fragment>
      `);
    };
  }
  cache.set(original,m);
  return m;
}

export function pointillism(scene,makeScene,ink,uniforms){
  const still=[],moving=[];
  const bakedMeshes=new Set();
  observeBake((root,animated)=>{
    inverse.copy(root.matrixWorld).invert();
    root.traverse(obj=>{
      if(!obj.isMesh) return;
      const matrix=animated?transform.multiplyMatrices(inverse,obj.matrixWorld):obj.matrixWorld;
      const part=collect(obj,matrix,animated?root:null,1,1);
      if(part) (animated?moving:still).push(part);
    });
    bakedMeshes.add(root);
  });
  const animate=makeScene(scene);
  observeBake(undefined);
  scene.updateMatrixWorld(true);
  const extras=[];
  scene.traverse(obj=>{
    if(obj.isSprite){
      extras.push({obj,opacity:obj.material.opacity*.42});
      obj.material.color.set('#587efa');
      return;
    }
    if(!obj.isMesh) return;
    if(obj.material.map){
      extras.push({obj,opacity:obj.material.opacity*.75});
      return;
    }
    if(!bakedMeshes.has(obj.parent)){
      const part=collect(obj,obj.matrixWorld,obj,obj.userData.racingSubject?2.45:2.61,.59);
      if(part){
        inverse.copy(obj.matrixWorld).invert();
        normalMatrix.getNormalMatrix(inverse);
        for(let i=0;i<part.data.length;i+=7){
          s.fromArray(part.data,i).applyMatrix4(inverse).toArray(part.data,i);
          n.fromArray(part.data,i+3);
          if(n.lengthSq()>.01) n.applyNormalMatrix(normalMatrix).toArray(part.data,i+3);
        }
        moving.push(part);
      }
    }
    obj.material=twilightMaterial(obj.material,obj.userData.racingSubject);
    obj.renderOrder=-3;
  });
  const stars=[];
  for(let i=0;i<2650;i++){
    const angle=random()*TAU,radius=12+random()*40;
    const x=Math.cos(angle)*radius,z=Math.sin(angle)*radius;
    stars.push(x,-2+random()*37,z,0,0,0,.15+Math.pow(random(),6)*1.5);
  }
  for(let i=0;i<3200;i++){
    const x=(random()-.5)*52,z=(random()-.5)*43;
    stars.push(x,.044+random()*.10,z,0,0,0,.12+random()*.26);
  }
  for(let i=0;i<100;i++){
    const angle=random()*TAU, radius=3+random()*14;
    stars.push(Math.cos(angle)*radius,.2+random()*12,Math.sin(angle)*radius,0,0,0,.20+random()*.58);
  }
  const fixed=cloud(still,ink,uniforms,'Architectural particle surfaces');
  const figures=cloud(moving,ink,uniforms,'Animated particle surfaces');
  const air=cloud([{owner:null,data:stars}],null,uniforms,'Atmospheric dust');
  scene.add(fixed.points,figures.points,air.points);
  return (time,progress)=>{
    animate(time);
    scene.updateMatrixWorld(true);
    figures.update();
    const fade=T.MathUtils.smoothstep(progress,.46,.93);
    for(const materials of [shaders,subjectShaders]){
      materials.forEach(m=>{
        m.opacity=fade;
        m.depthWrite=fade>.54;
      });
    }
    extras.forEach(({obj,opacity})=>{obj.material.opacity=opacity*fade;});
  };
}
