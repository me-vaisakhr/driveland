import {createRallyPhotos} from './rally-photos.js';
import {createDriverOutline} from './driver-outline.js';
import {createPuddles} from './puddles.js';
import {createVillages} from './villages.js';
import {createWeather} from './weather.js';
import {bonnetSmoke} from './smoke.js';
import {createBeachAudio} from './audio.js';
import * as T from './vendor/three.module.js';
import {shore,step,waterDepth} from './physics.mjs';
import {createRallyStage,createDirtCircuit,circuitRemaining,circuitPosition,setTerrainWeather,riverFordZ,inVillage,trailSection,createTrails,setRegion,trailCenter,createWorld,terrainHeight,coast,washDistance,waterSurface} from './world.js';
import {furnishBeach} from './scenery.js';
import {beachObjects} from './wildlife.js';
import {createSUV} from './suv.js';
const canvas=document.querySelector('canvas'),keys={},car={x:0,y:0,a:.42,vx:0,vy:0};let started=false,paused=false,sound=false,audio=null,time=0,last=0,speed=0,depth=0;
const touchDevice=matchMedia("(pointer: coarse)").matches;
let renderer;try{renderer=new T.WebGLRenderer({canvas,antialias:!touchDevice,powerPreference:'high-performance'})}catch(e){document.querySelector('#ride-info').textContent='This 3D game needs WebGL. Please try a current Chrome, Safari, or Firefox browser.';throw e}
renderer.setPixelRatio(Math.min(devicePixelRatio||1,touchDevice?1.25:1.75));renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=!touchDevice;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.92;renderer.outputColorSpace=T.SRGBColorSpace;
const scene=new T.Scene();scene.background=new T.Color(0xc3dcd4);scene.fog=new T.FogExp2(0xc3d6bd,.0009);const camera=new T.OrthographicCamera(-45,45,40,-40,.1,500);camera.layers.enable(1);let half=43;
const hemi=new T.HemisphereLight(0xc6e5e8,0xd9ac69,.95);scene.add(hemi);const sun=new T.DirectionalLight(0xffe3b5,2.7);sun.position.set(-60,42,-45);sun.castShadow=true;sun.shadow.mapSize.setScalar(touchDevice?1024:2048);Object.assign(sun.shadow.camera,{left:-65,right:65,top:65,bottom:-65,near:1,far:200});sun.shadow.bias=-.00035;sun.shadow.normalBias=.035;sun.shadow.radius=3;scene.add(sun);scene.add(sun.target);
// A warm sky reflection gives paint, chrome and windows a natural response to light.
const sky=document.createElement('canvas');sky.width=512;sky.height=256;const sg=sky.getContext('2d'),grad=sg.createLinearGradient(0,0,0,256);grad.addColorStop(0,'#7eafbd');grad.addColorStop(.5,'#e2e8d5');grad.addColorStop(.53,'#f3d6a1');grad.addColorStop(1,'#c99b61');sg.fillStyle=grad;sg.fillRect(0,0,512,256);const env=new T.CanvasTexture(sky);env.mapping=T.EquirectangularReflectionMapping;env.colorSpace=T.SRGBColorSpace;scene.environment=env;scene.environmentIntensity=.75;
const climate=createWeather(scene,sun,hemi,renderer,touchDevice);
const weatherLabel=document.getElementById('weather-label');
document.getElementById('weather-select').onchange=e=>climate.setWeather(e.target.value);
document.getElementById('time-select').onchange=e=>climate.setTime(e.target.value);
const beach=new T.Group();scene.add(beach);
const world=createWorld(beach),trails=createTrails(scene,createVillages);
const puddles=createPuddles(scene,terrainHeight,waterSurface,trailCenter,coast,(x,z)=>trails.isPaved(x,z));
const locationPicker=document.querySelector('#destination');
const album=createRallyPhotos(renderer,scene,()=>setPause(true),()=>setPause(false));
const photoQueue=[];
let stage=null,stageActive=false;
const splitLabel=document.querySelector('#race-split');
const progressLabel=document.querySelector('#race-progress');
let rural=false,circuit=null,lap=1,lapArc=0,lastAngle=0;
const fleet={
  stagecar:{footprint:[1.27,3.0,3.0,1370],label:"Corolla Stage Rally",description:"Gravel rally sedan · quick turn-in and strong acceleration",power:1.66,turn:1.12,grip:1.10,limit:350,brakes:235,driftGrip:.70,intake:.75},
  rally:{footprint:[1.26,3.28,3.63,1910],label:"Hilux Rally Raid",description:"Dirt racer · quick acceleration and loose-surface grip",power:1.20,turn:1.07,grip:1.25,limit:213,intake:1.28},
  hilux83:{footprint:[1.37,2.91,3.78,1560],label:'1983 Toyota Hilux',description:'Classic pickup · gentle acceleration',power:.84,turn:1.02,grip:1.08,limit:174,intake:1.05},
  fj:{footprint:[1.24,2.84,3.28,1970],label:'Toyota FJ Cruiser',description:'Deep wading · balanced handling',power:1,turn:1,grip:1,limit:200,intake:2.4},
  pickup:{footprint:[1.26,3.28,3.63,1910],label:'Toyota Hilux Mk8',description:'Steady on loose sand · wide turns',power:.91,turn:.86,grip:1.21,limit:188,intake:1.28},
  raider:{footprint:[1.28,2.36,2.72,1430],label:"Wrangler Gravel Raid",description:"Short-wheelbase rally raid · quick rotation and strong gravel grip",power:1.43,turn:1.16,grip:1.18,limit:273,brakes:210,driftGrip:.76,intake:1.15},
  cabrio:{footprint:[1.28,2.36,2.72,1390],label:'1987 Jeep Wrangler YJ',description:'Short wheelbase · tight turns',power:1.02,turn:1.18,grip:1.08,limit:180,intake:1.08}
};
const picker=document.querySelector('#vehicle'),models=new Map();
try{const saved=localStorage.getItem('shoreline.vehicle');if(Object.hasOwn(fleet,saved))picker.value=saved;}catch{}
const outlineDriver=createDriverOutline(scene);
let suv,loaded=false;
const ghostMaterial=new T.MeshBasicMaterial({color:0x81e7e1,transparent:true,opacity:.23,depthWrite:false});
let ghost=null,ghostKey='';
function updateGhost(){
  const key=stage.ghostVehicle;
  if(key && key!==ghostKey && Object.hasOwn(fleet,key)){
    if(ghost)stage.group.remove(ghost);
    ghost=null;ghostKey=key;
    if(!models.has(key))models.set(key,createSUV(key));
    const source=models.get(key);
    source.ready.then(()=>{
      if(ghostKey!==key)return;
      ghost=source.group.clone(true);ghost.name='Personal best ghost';
      ghost.traverse(node=>{if(node.isMesh){node.material=ghostMaterial;node.castShadow=node.receiveShadow=false;}});
      ghost.visible=false;stage.group.add(ghost);
    }).catch(()=>{});
  }
  if(ghost)stage.positionGhost(ghost);
}
function selectVehicle(){
  const key=picker.value;
  if(!models.has(key))models.set(key,createSUV(key));
  if(suv)scene.remove(suv.group);
  suv=models.get(key);scene.add(suv.group);car.profile=fleet[key];loaded=false;
  document.querySelector('#ride-info').textContent=car.profile.description;
  for(const id of ['start','dunes'])document.getElementById(id).disabled=true;
  const selected=suv;
  selected.ready.then(()=>{
    if(suv!==selected)return;
    loaded=true;for(const id of ['start','dunes'])document.getElementById(id).disabled=false;
    try{localStorage.setItem('shoreline.vehicle',key);}catch{}
  }).catch(()=>{
    models.delete(key);
    if(suv===selected)document.querySelector('#ride-info').textContent='Vehicle could not load. Choose another vehicle or refresh.';
  });
}
picker.onchange=selectVehicle;selectVehicle();
const smoke=bonnetSmoke(scene,terrainHeight,waterSurface);
function resize(){const w=innerWidth,h=innerHeight;renderer.setSize(w,h,false);half=w<h?27:34;camera.left=-half*w/h;camera.right=half*w/h;camera.top=half;camera.bottom=-half;camera.updateProjectionMatrix();}addEventListener('resize',resize);resize();
// Tire impressions are world-space geometry and remain where you drove.
const trackColor=new T.Color();
const maxTracks=9000,trackMesh=new T.InstancedMesh(new T.BoxGeometry(.25,.018,1),new T.MeshStandardMaterial({color:0xffffff,transparent:true,opacity:.61,roughness:1,depthWrite:false}),maxTracks);trackMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);trackMesh.renderOrder=1;trackMesh.count=0;trackMesh.frustumCulled=false;scene.add(trackMesh);let trackCount=0,trackIndex=0,previous=null;const mat=new T.Matrix4(),rot=new T.Quaternion(),scale=new T.Vector3(),at=new T.Vector3();
const maxParticles=1400,particles=[],pGeo=new T.BufferGeometry(),positions=new Float32Array(maxParticles*3),pColors=new Float32Array(maxParticles*3),pSizes=new Float32Array(maxParticles),pAlpha=new Float32Array(maxParticles);pGeo.setAttribute('position',new T.BufferAttribute(positions,3));pGeo.setAttribute('color',new T.BufferAttribute(pColors,3));pGeo.setAttribute('size',new T.BufferAttribute(pSizes,1));pGeo.setAttribute('alpha',new T.BufferAttribute(pAlpha,1));const pMat=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{uScale:{value:10}},vertexShader:`attribute float size;attribute float alpha;attribute vec3 color;varying vec3 vColor;varying float vAlpha;uniform float uScale;void main(){vColor=color;vAlpha=alpha;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=size*uScale;}`,fragmentShader:`varying vec3 vColor;varying float vAlpha;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;float wet=step(vColor.r,vColor.b);float edge=mix(pow(1.-r,1.5),1.-smoothstep(.32,1.,r),wet);float glint=wet*(1.-smoothstep(.0,.30,length(gl_PointCoord-vec2(.36,.31))));gl_FragColor=vec4(vColor+vec3(glint*.16),edge*vAlpha);}`});const points=new T.Points(pGeo,pMat);pGeo.setDrawRange(0,0);points.renderOrder=5;points.frustumCulled=false;scene.add(points);
function spawn(x,y,z,wet,vx=car.vx*.1,vz=car.vy*.1){particles.push({x,y,z,vx:-vx*.12+(Math.random()-.5)*(wet?2:3),vz:-vz*.12+(Math.random()-.5)*3,vy:wet?2+Math.random()*3:.4+Math.random()*1.6,age:0,life:wet?.65:1.5,size:wet?.15+Math.random()*.25:.65+Math.random()*.7,wet});if(particles.length>maxParticles)particles.shift()}
function createWaterWakes(){
  const sheetGeometry=new T.BufferGeometry(),vertices=[],opacity=[],indices=[];
  for(let j=0;j<=10;j++){
    const f=j/10,edge=Math.sin(Math.PI*f),z=2*f-1;
    // Three rows curl outward to a ragged crest and leave the heel transparent.
    const rim=edge*(.88+.12*Math.sin(j*4.3));
    vertices.push(.08,.015,z*.52, .55*edge,.48*rim,z*.81, edge,rim,z);
    opacity.push(.025,.50*edge,.93*edge);
    if(j)for(let row=0;row<2;row++){
      const a=(j-1)*3+row;indices.push(a,a+3,a+1,a+1,a+3,a+4);
    }
  }
  sheetGeometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  sheetGeometry.setAttribute('foam',new T.Float32BufferAttribute(opacity,1));
  sheetGeometry.setIndex(indices);
  const ring=new T.RingGeometry(.90,1,36,2);ring.rotateX(-Math.PI/2);
  const ringOpacity=[];
  for(let i=0;i<ring.attributes.position.count;i++){
    const x=ring.attributes.position.getX(i),z=ring.attributes.position.getZ(i);
    const radius=Math.hypot(x,z),angle=Math.atan2(z,x);
    ringOpacity.push(Math.max(0,1-Math.abs(radius-.95)*20)*(.58+.38*Math.sin(angle*3+.7)));
  }
  ring.setAttribute('foam',new T.Float32BufferAttribute(ringOpacity,1));
  function batch(geometry,name,capacity,tint){
    geometry.setAttribute('strength',new T.InstancedBufferAttribute(new Float32Array(capacity),1).setUsage(T.DynamicDrawUsage));
    const material=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
      uniforms:{tint:{value:new T.Color(tint)}},
      vertexShader:'attribute float foam;attribute float strength;varying float alpha;void main(){alpha=foam*strength;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
      fragmentShader:'uniform vec3 tint;varying float alpha;void main(){gl_FragColor=vec4(tint,alpha);\n#include <colorspace_fragment>\n}'});
    const mesh=new T.InstancedMesh(geometry,material,capacity);
    mesh.name=name;mesh.renderOrder=4;mesh.frustumCulled=false;mesh.count=0;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(mesh);
    return mesh;
  }
  const sheets=batch(sheetGeometry,'Wheel splash sheets',48,0xc5e8e5),rings=batch(ring,'Wheel ripples',72,0xe0f2e7);
  const events=[],pose=new T.Object3D();
  function emit(x,y,z,angle,power,impact,carryX,carryZ,puddle=false){
    if(events.length>=72)events.shift();
    events.push({x,y,z,angle,power,impact,carryX,carryZ,puddle,age:0});
  }
  function draw(mesh,x,y,z,angle,sx,sy,sz,alpha){
    if(mesh.count>=mesh.instanceMatrix.count)return;
    pose.position.set(x,y,z);pose.rotation.y=angle;pose.scale.set(sx,sy,sz);pose.updateMatrix();
    mesh.setMatrixAt(mesh.count,pose.matrix);
    mesh.geometry.attributes.strength.setX(mesh.count++,alpha);
  }
  function update(dt){
    sheets.count=rings.count=0;
    for(let i=events.length-1;i>=0;i--){
      const e=events[i];e.age+=dt;
      const life=1.05+e.power*.4,fade=1-e.age/life;
      if(fade<=0){events.splice(i,1);continue;}
      const sheetLife=.27+.19*e.power,phase=e.age/sheetLife;
      if(phase<1 && e.power>.12){
        const crest=Math.sin(Math.PI*(.14+.86*phase));
        draw(sheets,e.x+e.carryX*e.age,e.y+.025,e.z+e.carryZ*e.age,e.angle,
          (.35+e.power*1.35)*(.28+phase),(.18+1.25*e.power+e.impact*.075)*crest,
          (.38+.69*e.power)*(.65+phase),(.38+.43*e.power)*(1-phase*.64));
      }
      const surface=e.puddle?e.y:waterSurface(e.x,e.z,time);
      if(Number.isFinite(surface)){
        const size=.23+e.age*(1.08+1.42*e.power);
        draw(rings,e.x,surface+.041,e.z,e.angle,size,1,size*(.76+.12*e.power),.80*fade*fade);
      }
    }
    for(const mesh of [sheets,rings]){
      mesh.instanceMatrix.needsUpdate=true;mesh.geometry.attributes.strength.needsUpdate=true;
    }
  }
  return {emit,update,clear(){events.length=0;sheets.count=rings.count=0;}};
}
const waterWakes=createWaterWakes(),wetWheels=[false,false,false,false],wakeDelay=[0,0,0,0];
const puddleTimers=new WeakMap();
function splashPuddle(pool,x,z,nx,nz,vx,vz,speed,owner,wheel){
  let timers=puddleTimers.get(owner);
  if(!timers){timers=[-Infinity,-Infinity,-Infinity,-Infinity];puddleTimers.set(owner,timers);}
  if(speed<.65 || time<timers[wheel])return;
  timers[wheel]=time+Math.max(.12,.28-speed*.012);
  const power=Math.min(.88,speed*.085)*Math.sqrt(Math.min(1,pool.depth/.055));
  waterWakes.emit(x,pool.y,z,Math.atan2(-nz,nx),power,0,vx*.15,vz*.15,true);
  for(let j=0;j<Math.ceil(power*9);j++){
    spawn(x,pool.y+.035,z,true);
    const drop=particles[particles.length-1],kick=(.4+Math.random()*2.3)*power;
    drop.vx=vx*.22+nx*kick;drop.vz=vz*.22+nz*kick;
    drop.vy=.45+power*(.65+Math.random()*1.8);drop.size=.055+power*.12;
    drop.life=.30+.17*drop.vy;
  }
}
const trafficContacts=new WeakMap();
function trafficWheel(dt,x,z,nx,nz,vx,vz,vehicle,i){
  let state=trafficContacts.get(vehicle);
  if(!state){state={delay:[0,0,0,0],wet:[],last:[]};trafficContacts.set(vehicle,state);}
  const floor=terrainHeight(x,z),surface=waterSurface(x,z,time),depth=Math.max(0,surface-floor);
  const wet=depth>.006,entry=wet && !state.wet[i],v=Math.hypot(vx,vz);
  state.wet[i]=wet;state.delay[i]=Math.max(0,state.delay[i]-dt);
  if(wet){
    waterWheel(dt,x,z,surface,depth,floor,nx,nz,vx,vz,v,0,entry,state.delay,i);
    state.last[i]=null;return;
  }
  const pool=puddles.at(x,z);
  if(pool){splashPuddle(pool,x,z,nx,nz,vx,vz,v,vehicle,i);state.last[i]=null;return;}
  if(i<2)return;
  const paved=trails.isPaved(x,z),surfaceWetness=tireWetness();
  if(!paved)stampTrack(state.last[i],x,z);
  state.last[i]=paved?null:{x,z};
  if(v>1.5)landWheel(dt,{x,z,floor,paved,surfaceWetness,moisture:Math.max(.18,surfaceWetness)},nx,nz,vx,vz,v,Math.abs(vx*nx+vz*nz)>1.6);
}
function tireWetness(){
  return T.MathUtils.smoothstep(Math.max(climate.state.rain*2,climate.state.wet),.025,.30);
}
let previousFall=0;
// Only impressions within reach of the surf need another waterline check.
const exposedTracks = new Map();
const erasedTrack = new T.Matrix4().makeScale(0,0,0);
function washTracks() {
  for (const [index, contact] of exposedTracks) {
    if (washDistance(contact.x,contact.z,time) < 0) continue;
    trackMesh.setMatrixAt(index,erasedTrack);
    trackMesh.instanceMatrix.needsUpdate=true;
    exposedTracks.delete(index);
  }
}
function stampTrack(old,tx,tz){
  if(!old)return;
  const dx=tx-old.x,dz=tz-old.z,length=Math.hypot(dx,dz);
  if(length<=.012 || length>=3)return;
  const x=(tx+old.x)/2,z=(tz+old.z)/2;
  at.set(x,terrainHeight(x,z)+.045,z);
  rot.setFromAxisAngle(T.Object3D.DEFAULT_UP,Math.atan2(dx,dz));scale.set(1,1,length+.03);
  mat.compose(at,rot,scale);trackMesh.setMatrixAt(trackIndex,mat);trackMesh.instanceMatrix.needsUpdate=true;
  exposedTracks.delete(trackIndex);
  if(!rural && x>=coast(z)-5.6)exposedTracks.set(trackIndex,{x,z});
  trackMesh.setColorAt(trackIndex,trackColor.set(rural?0x67543a:coast(tz)-tx<7?0x514736:0x8d7550));
  trackMesh.instanceColor.needsUpdate=true;
  trackIndex=(trackIndex+1)%maxTracks;trackCount=Math.min(maxTracks,trackCount+1);
}
function landWheel(dt,tire,nx,nz,vx,vz,v,drifting){
  const {x:tx,z:tz,floor:ty}=tire;
  const wetness=tire.surfaceWetness;
  if(tire.paved && wetness<.12)return;
  const rate=(drifting?110:24)*Math.min(1,v/5.5)*(tire.paved?wetness:.45+.55*(1-wetness));
  for(let k=0,n=Math.floor(rate*dt+Math.random());k<n;k++){
    const damp=Math.random()<Math.max(tire.moisture,wetness);
    if(damp && !drifting && wetness<.45)continue;
    spawn(tx,ty+.06,tz,tire.paved,vx,vz);
    const grain=particles[particles.length-1];
    grain.damp=damp && !tire.paved;
    if(stageActive && !grain.damp && !tire.paved && wetness<.18){
      const plume=Math.min(1,v/15)*(1-wetness/.18);
      grain.life+=plume*(drifting?1.45:.8);grain.size*=1+plume;
      grain.vy+=plume*.45;
    }
    if(damp){grain.size=.08+Math.random()*.1;grain.life=.45;grain.vy=.35+Math.random()*.8;}
    if(drifting){
      grain.vx+=nx*(1+Math.random()*2)-vx*.12;
      grain.vz+=nz*(1+Math.random()*2)-vz*.12;
      grain.vy+=damp?.55:1.3;
    }
  }
}
function effects(dt,tires){washTracks();const x=car.x/10,z=car.y/10;let current=[];if(speed>5&&!airborne){for(let side of [-1,1]){const i=side<0?2:3,tire=tires[i],tx=tire.x,tz=tire.z,ty=tire.floor;
  const touching=wheelTravel[i]>-.139;
  current.push(touching?{x:tx,y:ty,z:tz}:null);
  if(!touching)continue;
  const old=previous?.[i-2],covered=tire.depth>.001 || !!tire.pool;
  if(!covered && !tire.paved)stampTrack(old,tx,tz);
  if(!covered && speed>15){
    const drifting=keys[' '] || Math.abs(car.vx*Math.cos(car.a)+car.vy*Math.sin(car.a))>16;
    landWheel(dt,tire,side*Math.cos(car.a),side*Math.sin(car.a),car.vx*.1,car.vy*.1,speed*.1,drifting);
  }
}previous=current;}else previous=null;
for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.age+=dt;if(p.age>=p.life || ((p.wet || p.damp) && p.vy<0 && p.y<=Math.max(terrainHeight(p.x,p.z),waterSurface(p.x,p.z,time)))){particles.splice(i,1);continue}if(!p.wet&&!p.damp)p.vx+=dt*(.3+1.2*climate.state.wind);p.x+=p.vx*dt;p.z+=p.vz*dt;p.y+=p.vy*dt;p.vy-=dt*(p.wet||p.damp?9:.5)}pGeo.setDrawRange(0,particles.length);for(let i=0;i<particles.length;i++){const p=particles[i];positions[i*3]=p.x;positions[i*3+1]=p.y;positions[i*3+2]=p.z;pSizes[i]=p.size*(p.wet?1:1+p.age);pAlpha[i]=(1-p.age/p.life)*(p.wet?.85:.48);pColors[i*3]=p.wet?.9:p.damp?.37:.85;pColors[i*3+1]=p.wet?.97:p.damp?.28:.69;pColors[i*3+2]=p.wet?.94:p.damp?.17:.43}for(const key of ['position','size','alpha','color'])pGeo.attributes[key].needsUpdate=true;pMat.uniforms.uScale.value=innerHeight/(half*2)*renderer.getPixelRatio();}
// Small gulls flap above the wash; shadows remain on the sand below.
const birds=[];
const feathers=new T.MeshStandardMaterial({color:0xeee8d9}),tips=new T.MeshStandardMaterial({color:0x434746}),bill=new T.MeshStandardMaterial({color:0xe6aa4b});
const oval=new T.SphereGeometry(1,10,8);
function plumage(parent,material,x,y,z,w,h,d){
  const part=new T.Mesh(oval,material);part.position.set(x,y,z);part.scale.set(w,h,d);part.castShadow=true;parent.add(part);return part;
}
for(let i=0;i<12;i++){
  const bird=new T.Group(), wings=[], legs=[], head=new T.Group();bird.add(head);head.position.set(0,.54,-.21);
  plumage(bird,feathers,0,.39,0,.19,.21,.44);
  plumage(head,feathers,0,.12,-.09,.135,.16,.15);
  plumage(head,bill,0,.11,-.27,.047,.034,.14);
  for(const side of [-1,1]){
    const leg=new T.Group();leg.position.set(side*.089,.27,.045);bird.add(leg);legs.push(leg);
    plumage(leg,bill,0,-.125,0,.024,.136,.024);plumage(leg,bill,0,-.25,-.044,.045,.019,.085);
    plumage(head,tips,side*.117,.15,-.13,.024,.024,.019);
    const wing=new T.Group();wing.position.set(side*.13,.46,0);bird.add(wing);
    const wingGeo=new T.BufferGeometry();
    const outline=[[0,0,-.17],[.42,.09,-.21],[.75,.12,-.08],[1.13,.07,.31],[.61,.04,.19],[.21,.02,.22],[0,0,.16]];
    const verts=[],colors=[];
    for(let k=1;k<outline.length-1;k++)for(const pt of [outline[0],outline[k],outline[k+1]]){
      verts.push(side*pt[0],pt[1],pt[2]);
      const shade=pt[0]>.78?.065:.64;colors.push(shade,shade*1.02,shade*1.04);
    }
    wingGeo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
    wingGeo.setAttribute('color',new T.Float32BufferAttribute(colors,3));wingGeo.computeVertexNormals();
    const flightFeathers=new T.Mesh(wingGeo,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide}));
    flightFeathers.castShadow=true;wing.add(flightFeathers);
    wings.push(wing);
  }
  const z=(i-8)*4.8,x=coast(z)-8-i%3*3;
  bird.position.set(x,terrainHeight(x,z),z);bird.scale.setScalar(1.12);beach.add(bird);
  bird.rotation.y=i*2.399;birds.push({bird,wings,head,legs,flight:0,dx:0,dz:0});
}
function updateGulls(dt){
  for(const [i,gull] of birds.entries()){
    const {bird,wings}=gull,p=bird.position,dx=p.x-car.x/10,dz=p.z-car.y/10,d=Math.hypot(dx,dz);
    if(d>110){
      p.z=car.y/10+(car.vy>0?1:-1)*(25+i*2);
      p.x=coast(p.z)-8-i%5*2.5;gull.flight=0;
    }else if(gull.flight<=0 && d<7+i%5 && speed>9){
      const landingZ=p.z+(dz>=0?1:-1)*(9+i%6);
      const landingX=Math.min(p.x+dx/(d||1)*7,coast(landingZ)-8-i%3);
      audio?.event('gull',1,d);gull.flight=3.5;gull.dx=(landingX-p.x)/14;gull.dz=(landingZ-p.z)/14;
    }
    let elevation=0;
    if(gull.flight>0){
      gull.flight=Math.max(0,gull.flight-dt);
      p.x+=gull.dx*dt*4;p.z+=gull.dz*dt*4;
      elevation=4*Math.sin(Math.PI*gull.flight/3.5);
      bird.rotation.y=Math.atan2(-gull.dx,-gull.dz);
    }
    const phase=time*(.75+(i%3)*.13)+i*2.41;
    const walking=climate.state.daylight>.28 && climate.state.rain<.55 && !gull.flight && Math.sin(phase)>.05;
    if(walking){
      bird.rotation.y+=Math.sin(phase*.67+i)*.48*dt;
      p.x-=Math.sin(bird.rotation.y)*dt*.65;p.z-=Math.cos(bird.rotation.y)*dt*.65;
    }
    gull.head.rotation.x=gull.flight?-.35:walking?.1*Math.sin(time*8+i):.85*Math.max(0,Math.sin(phase*3))**5;
    gull.head.rotation.y=gull.flight?0:.45*Math.sin(phase*1.8);
    gull.legs.forEach((leg,j)=>leg.rotation.x=gull.flight?.95:walking?.65*Math.sin(time*8+i+j*Math.PI):0);
    p.x=Math.min(p.x,coast(p.z)-6.4);p.y=terrainHeight(p.x,p.z)+elevation;
    for(let j=0;j<2;j++){
      const side=j*2-1;
      wings[j].scale.setScalar(gull.flight?1:.48);wings[j].rotation.y=side*(gull.flight?0:-1.47);
      wings[j].rotation.z=side*(gull.flight?Math.sin(time*10+i)*.58*Math.min(1,gull.flight):0);
    }
  }
}
const scenery=furnishBeach(beach,coast,terrainHeight);
const {collide}=scenery;
const props=beachObjects(beach,coast,terrainHeight,waterSurface,collide,(strength,distance)=>audio?.event('ball',strength,distance));
// World-space chips tumble away from the contact and settle against the beach.
const chips=[],chipPose=new T.Object3D();
const chipMesh=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({roughness:.62}),160);
chipMesh.setColorAt(0,new T.Color());chipMesh.count=0;chipMesh.frustumCulled=false;scene.add(chipMesh);
let lastContact=new WeakMap();
function impactBurst(x,y,z,nx,nz,impact,kind,glass,breaks){
  const count=Math.min(40,Math.ceil(impact*1.3)+(breaks?8:0));
  for(let i=0;i<count;i++){
    const side=(Math.random()-.5)*Math.min(9,impact),kick=.5+Math.random()*Math.min(4,impact*.24);
    const shard=glass && i%3===0,wood=kind && i%2===0;
    chips.push({x,y,z,vx:nx*kick+nz*side,vy:1.2+Math.random()*Math.min(5,impact*.42),vz:nz*kick-nx*side,
      age:0,life:.5+Math.random()*.65,spin:(Math.random()-.5)*16,size:.035+Math.random()*.068,
      color:shard?0xc3e9ef:wood?0xb38c57:i%3?0x494641:0xdba73a,aspect:shard||wood?2.4:1.3});
  }
  if(chips.length>160)chips.splice(0,chips.length-160);
}
const chipTint=new T.Color();
function updateChips(dt){
  for(let i=chips.length-1;i>=0;i--){
    const p=chips[i];p.age+=dt;
    if(p.age>=p.life){chips.splice(i,1);continue;}
    p.vy-=9.81*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;
    const floor=terrainHeight(p.x,p.z)+.035;
    if(p.y<floor){p.y=floor;p.vy=Math.max(0,-p.vy*.22);p.vx*=.73;p.vz*=.73;}
  }
  chipMesh.count=chips.length;
  chips.forEach((p,i)=>{
    chipPose.position.set(p.x,p.y,p.z);chipPose.rotation.set(p.spin*p.age,p.spin,p.spin*.6*p.age);
    const size=p.size*Math.min(1,(p.life-p.age)*5);
    chipPose.scale.set(size*p.aspect,size*.5,size);chipPose.updateMatrix();
    chipMesh.setMatrixAt(i,chipPose.matrix);chipMesh.setColorAt(i,chipTint.setHex(p.color));
  });
  if(chips.length){chipMesh.instanceMatrix.needsUpdate=true;chipMesh.instanceColor.needsUpdate=true;}
}
function collideCar(){
  for(const offset of [-1.45,1.45]){
    const dx=Math.sin(car.a)*offset,dz=-Math.cos(car.a)*offset;
    const body={x:car.x/10+dx,z:car.y/10+dz,vx:car.vx,vz:car.vy};
    body.bottom=jumpY+.32;
    (stageActive?stage.collide:rural?trails.collide:collide)(body,1.18,(x,z,nx,nz,impact,obstacle,breaks)=>{
      if(impact<2 || time-(lastContact.get(obstacle)??-Infinity)<.2)return;
      lastContact.set(obstacle,time);
      const c=Math.cos(car.a),s=Math.sin(car.a),rx=x-car.x/10,rz=z-car.y/10;
      const damage=suv.dent(rx*c+rz*s,-rx*s+rz*c,nx*c+nz*s,-nx*s+nz*c,impact);
      if(damage){car.steeringPull=damage.pull;car.coolingDamage=damage.cooling;}
      impactBurst(x,jumpY+1.05,z,nx,nz,impact,obstacle.kind,damage?.glass,breaks);
      if(impact>19 || damage?.disabled)wreck('Collision',damage?.disabled?1:(impact/19)**2);
      if(impact>1.6)audio?.event('crash',impact/11);
    });
    car.x=(body.x-dx)*10;car.y=(body.z-dz)*10;
    car.vx=body.vx;car.vy=body.vz;
  }
}
let wildlifeNotice='',wildlifeNoticeUntil=0;
function animalContact(hit){
  const vehicleMass=car.profile.footprint[3],share=hit.mass/(vehicleMass+hit.mass);
  const transfer=Math.min(.24,.75*share*hit.drive),reaction=hit.speed*transfer;
  car.vx*=1-transfer;car.vy*=1-transfer;speed=Math.hypot(car.vx,car.vy);
  const jolt=Math.min(1.25,.07*Math.sqrt(hit.speed)+reaction*.32);
  pitchRate+=jolt*T.MathUtils.clamp(-hit.localZ/suv.bodyHalfLength,-1,1);
  rollRate+=jolt*T.MathUtils.clamp(hit.localX/(suv.halfTrack+.2),-1,1)*.65;
  const load=hit.speed*Math.sqrt(share)*1.12;
  if(load>=5.5){
    const damage=suv.dent(hit.localX,hit.localZ,-hit.localNX,-hit.localNZ,Math.min(13.5,load));
    if(damage){car.steeringPull=damage.pull;car.coolingDamage=damage.cooling;}
  }
  if(sound)audio?.event('animal',Math.min(1,.11+load*.083));
  wildlifeNotice=hit.species[0].toUpperCase()+hit.species.slice(1)+(hit.speed<4?' bumped':' struck');
  wildlifeNoticeUntil=time+1.55;
}
const landingPoint=new T.Vector3(),screenPoint=new T.Vector3(),jumpFocus=new T.Vector3();

// Find the first intersection of the ballistic arc with the terrain ahead.
const rallyShadow=new T.Mesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
  transparent:true,depthWrite:false,uniforms:{strength:{value:.25}},
  vertexShader:'varying vec2 p;void main(){p=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec2 p;uniform float strength;void main(){float a=1.-smoothstep(.17,.5,length(p));gl_FragColor=vec4(.09,.065,.045,a*strength);}'
}));
rallyShadow.renderOrder=2;rallyShadow.visible=false;scene.add(rallyShadow);
function updateStageShadow(x,z){
  rallyShadow.visible=stageActive && started;
  if(!rallyShadow.visible)return;
  const ground=terrainHeight(x,z),clearance=Math.max(0,suv.group.position.y-ground);
  const sx=Math.sin(car.a),cz=Math.cos(car.a);
  const forward=(terrainHeight(x+sx,z-cz)-terrainHeight(x-sx,z+cz))*.5;
  const across=(terrainHeight(x+cz,z+sx)-terrainHeight(x-cz,z-sx))*.5;
  rallyShadow.position.set(x,ground+.18,z);
  rallyShadow.rotation.set(-Math.PI/2+Math.atan(forward),-car.a,Math.atan(across),'YZX');
  rallyShadow.scale.set(3.5+clearance*.22,6+clearance*.32,1);
  rallyShadow.material.uniforms.strength.value=.34/(1+clearance*.35);
}
function predictLanding(x,z){
  const vx=car.vx*.1,vz=car.vy*.1;
  let previous=0,t=0;
  const clearance=at=>jumpY+jumpVelocity*at-4.905*at*at-terrainHeight(x+vx*at,z+vz*at);
  do{
    previous=t;t+=.125;
    if(clearance(t)<=0){
      for(let i=0;i<6;i++){
        const mid=(previous+t)*.5;
        if(clearance(mid)>0)previous=mid;else t=mid;
      }
      break;
    }
  }while(t<12);
  const tx=x+vx*t,tz=z+vz*t;
  return landingPoint.set(tx,terrainHeight(tx,tz),tz);
}

function frameJump(x,z,base,dt){
  const inFlight=started && airborne;
  if(inFlight){
    const landing=predictLanding(x,z);
    screenPoint.set((x+landing.x)*.5-camX-3,(jumpY+1+landing.y)*.5-base,(z+landing.z)*.5-camZ+5);
  }else screenPoint.set(0,0,0);
  jumpFocus.lerp(screenPoint,1-Math.exp(-dt*(inFlight?8:4)));
  if(!started)return;
  // Keep the existing camera angle while moving the focus through the jump.
  camera.position.add(jumpFocus);
  camera.updateMatrixWorld();
  let fit=1;
  if(inFlight){
    for(const point of [suv.group.position,landingPoint]){
      screenPoint.copy(point).applyMatrix4(camera.matrixWorldInverse);
      fit=Math.min(fit,camera.right*.78/(Math.abs(screenPoint.x)+2.7),
        camera.top*.63/(Math.abs(screenPoint.y)+2.7));
    }
  }
  const zoom=Math.min(fit,T.MathUtils.damp(camera.zoom,fit,4,dt));
  if(Math.abs(zoom-camera.zoom)>.00001){camera.zoom=zoom;camera.updateProjectionMatrix();}
}
function wheelSupport(t){
  const heights=[],depths=[],tires=[],c=Math.cos(car.a),s=Math.sin(car.a);
  for(const {pivot} of suv.wheels){
    const {x:side,z:axle}=pivot.position;
    const x=car.x/10+side*c-axle*s,z=car.y/10+side*s+axle*c;
    const floor=terrainHeight(x,z),surface=waterSurface(x,z,t);
    const edge=rural?1:Math.min(1,Math.max(0,washDistance(x,z,t)));
    const depth=Math.max(0,surface-floor)*edge;
    // The full swash band stays damp when a wave pulls back.
    const moisture=rural?Math.min(1,.18+depth*3):Math.min(1,Math.max(0,(x-coast(z)+10)/4.4));
    const contact=stageActive?stage.roadContact(x,z):null;
    const dryGrip=stageActive?contact.grip:circuit?.visible?(Math.abs(circuitPosition(x,z).offset)<6?.97:.66):rural?(Math.abs(x-trailCenter(z))<3.4?.95:.76):1;
    const grip=dryGrip*(1-.24*Math.min(1,depth/.18))/(1+.38*depth*depth);
    tires.push({x,z,floor,depth,moisture:contact?.moisture??moisture,grip});
    heights.push(floor);depths.push(depth);
  }
  const mean=values=>values.reduce((a,b)=>a+b,0)/4;
  return {heights,tires,firmness:mean(tires.map(w=>w.moisture)),depth:mean(depths),height:mean(heights),pitch:Math.atan2(heights[0]+heights[1]-heights[2]-heights[3],4*suv.halfWheelbase),
    roll:Math.atan2(heights[1]+heights[3]-heights[0]-heights[2],4*suv.halfTrack),
    grip:mean(tires.map(w=>w.grip))};
}
function spray(dt,tires){
  const c=Math.cos(car.a),s=Math.sin(car.a),vx=car.vx*.1,vz=car.vy*.1,v=Math.hypot(vx,vz);
  const fall=Math.max(0,-jumpVelocity,previousFall);
  for(let i=0;i<4;i++){
    const tire=tires[i],wheel=suv.wheels[i].pivot.position,side=wheel.x<0?-1:1;
    const surface=tire.depth>.006?waterSurface(tire.x,tire.z,time):-Infinity;
    const wheelBottom=jumpY-wheel.z*Math.sin(pitch)+wheel.x*Math.sin(roll)+wheelTravel[i];
    const wet=Number.isFinite(surface) && wheelBottom<=surface+.045;
    const entry=wet && !wetWheels[i],impact=entry?Math.min(11,fall):0;
    wetWheels[i]=wet;wakeDelay[i]=Math.max(0,wakeDelay[i]-dt);
    if(!wet || (v<.35 && impact<.9))continue;
    waterWheel(dt,tire.x,tire.z,surface,tire.depth,wheelBottom,side*c,side*s,vx,vz,v,impact,entry,wakeDelay,i);
  }
  previousFall=Math.max(0,-jumpVelocity);
  waterWakes.update(dt);
}
function waterWheel(dt,x,z,surface,depth,wheelBottom,nx,nz,vx,vz,v,impact,entry,delay,i){
    const loaded=Math.min(1,Math.min(depth,surface-wheelBottom+.05)/.22);
    const power=Math.min(1,.15+v*.052+impact*.105)*Math.sqrt(Math.max(0,loaded));
    const slip=vx*nx+vz*nz;
    const kick=(1.15+v*.30+impact*.32)*(.65+power*.45);
    const outward=Math.max(.45,kick+slip*.19);
    const carryX=vx*.30,carryZ=vz*.30;
    // The car carries some water forward while tread throws it away from the wheel.
    if(entry || delay[i]===0){
      waterWakes.emit(x,surface,z,Math.atan2(-nz,nx),power,impact,carryX,carryZ);
      delay[i]=Math.max(.10,.26-v*.008)+(i%2)*.017;
    }
    const count=Math.floor(dt*(8+76*power)+Math.random())+(entry?Math.ceil(power*(3+impact)):0);
    for(let j=0;j<count;j++){
      const tangent=(Math.random()-.5)*(1.2+power*2.3);
      spawn(x,surface+.06,z,true);
      const drop=particles[particles.length-1],eject=outward*(.55+.7*Math.random());
      drop.vx=carryX+nx*eject-nz*tangent;drop.vz=carryZ+nz*eject+nx*tangent;
      drop.vy=.6+(1.0+3.2*power+impact*.26)*(.43+.60*Math.random());
      drop.life=.36+drop.vy*.22;drop.size=.075+Math.random()*(.14+.12*power);
    }
}
let camX=0,camZ=0,displaySpeed=document.querySelector('#speed'),stateLabel=document.querySelector('.location span');
let jumpY=0,jumpVelocity=0,airborne=false,previousFloor=null;
let pitch=0,roll=0,pitchRate=0,rollRate=0;
const wheelTravel=[0,0,0,0];
let strandedSeconds=0, recoveredUntil=0;
function intakeSubmerged(){
  // Rotate the snorkel opening through the same YXZ pose as the vehicle mesh.
  const intakeHeight=car.profile?.intake??2.4;
  const localX=1.01*Math.cos(roll)-intakeHeight*Math.sin(roll);
  const tiltedY=1.01*Math.sin(roll)+intakeHeight*Math.cos(roll);
  const localZ=tiltedY*Math.sin(pitch)-.9*Math.cos(pitch);
  const y=jumpY+tiltedY*Math.cos(pitch)+.9*Math.sin(pitch);
  const x=car.x/10+localX*Math.cos(car.a)-localZ*Math.sin(car.a);
  const z=car.y/10+localX*Math.sin(car.a)+localZ*Math.cos(car.a);
  return waterSurface(x,z,time)>=y;
}
function placeOnDryTrail(){
  if(stageActive){Object.assign(car,stage.spawn(true));camX=car.x/10;camZ=car.y/10;return;}
  if(circuit?.visible){car.x=car.y=car.a=camX=camZ=lapArc=lastAngle=0;return;}
  const startZ=car.y/10,oldHeading=car.a;
  let best=null;
  // The center of each trail is kept clear of rocks, trees and farm fences.
  // Search both directions for dry, gently graded support under all four tires.
  for(let offset=0;offset<=96;offset+=6){
    for(const direction of (offset?[-1,1]:[1])){
      const z=startZ+offset*direction,x=trailCenter(z);
      const forward=-Math.atan2(trailCenter(z+1)-trailCenter(z-1),2);
      const a=forward+(Math.cos(oldHeading-forward)<0?Math.PI:0);
      car.x=x*10;car.y=z*10;car.a=a;
      const support=wheelSupport(time);
      if(support.tires.some(tire=>waterSurface(tire.x,tire.z,time)>tire.floor-.1))continue;
      const grade=Math.abs(support.pitch)+2*Math.abs(support.roll);
      if(!best || grade<best.grade)best={x,z,a,grade};
      if(grade<.22)break;
    }
    if(best && best.grade<.22)break;
  }
  // Rivers are narrower than the search span. The dry route origin also
  // provides a fallback if a future location has no suitable nearby trail.
  const point=best??{x:trailCenter(0),z:0,a:-Math.atan2(trailCenter(1)-trailCenter(-1),2)};
  car.x=point.x*10;car.y=point.z*10;car.a=point.a;
  camX=point.x;camZ=point.z;
}
function recoverFromSea(dt){
  const flooded=intakeSubmerged();
  strandedSeconds=flooded?strandedSeconds+dt:Math.max(0,strandedSeconds-2*dt);
  if(strandedSeconds<4)return;
  if(rural)placeOnDryTrail();
  else{car.x=(coast(car.y/10)-10)*10;car.a=0;}
  car.vx=car.vy=0;
  // The tow changes ground height instantly. Start a fresh suspension sample on land.
  airborne=false;
  jumpVelocity=0;
  previousFloor=null;
  camX=car.x/10;camZ=car.y/10;depth=speed=0;previous=null;
  strandedSeconds=0;recoveredUntil=time+2.5;clearKeys();
}
// Collision points on the sill and the four roof corners, in vehicle space.
const hullPoints=[];
for(const side of [-1,1])for(const end of [-1,1]){
  hullPoints.push([1.12*side,.42,2.34*end],[.94*side,2.32,1.52*end]);
}
let tippedSeconds=0,crashReason='',wreckDamage=0;
let wreckGroundTime=0,wreckAtRest=false;
function wreck(reason,severity){
  crashReason||=reason;
  wreckDamage=Math.max(wreckDamage,Math.min(1,severity));
}
function resolveBodyContact(dt){
  const cp=Math.cos(pitch),sp=Math.sin(pitch),cr=Math.cos(roll),sr=Math.sin(roll);
  const ca=Math.cos(car.a),sa=Math.sin(car.a);
  let penetration=0,pitchArm=0,rollArm=0;
  for(const [x,y,z] of hullPoints){
    const rx=x*cr-y*sr,ry=x*sr+y*cr;
    const rz=ry*sp+z*cp,vertical=ry*cp-z*sp;
    const floor=terrainHeight(car.x/10+rx*ca-rz*sa,car.y/10+rx*sa+rz*ca);
    const overlap=floor+.025-jumpY-vertical;
    if(overlap>penetration){penetration=overlap;pitchArm=-rz;rollArm=rx*cp;}
  }
  if(penetration>0){
    jumpY+=penetration;
    const approach=jumpVelocity+pitchArm*pitchRate+rollArm*rollRate;
    if(-approach>14)wreck('Body impact',(approach/19)**2);
    const impulse=Math.max(0,-approach)/(1+pitchArm*pitchArm/3.1+rollArm*rollArm/1.8);
    jumpVelocity+=impulse;pitchRate+=pitchArm*impulse/3.1;rollRate+=rollArm*impulse/1.8;
  }
  if(cp*cr<.25 && penetration>0){
    const friction=Math.exp(-3*dt);
    car.vx*=friction;car.vy*=friction;
    tippedSeconds+=dt;
    if(tippedSeconds>.85)wreck('Rollover',.24);
  }else if(cp*cr>=.25)tippedSeconds=0;
  return penetration>0;
}
function updateJump(dt){
  // A tumble can leave an upright chassis facing 180° from its stored yaw.
  // Express the same orientation with an upright pitch before sampling the axles.
  if(previousFloor!==null && Math.cos(pitch)<0 && Math.cos(roll)<0){
    car.a+=Math.PI;
    pitch=Math.asin(Math.sin(pitch));
    roll=Math.atan2(-Math.sin(roll),-Math.cos(roll));
    pitchRate=-pitchRate;
    previousFloor=previousFloor.slice().reverse();
  }
  const support=wheelSupport(time);
  if(previousFloor===null){
    tippedSeconds=wreckGroundTime=0;wreckAtRest=false;
    jumpY=support.height;jumpVelocity=0;
    pitch=support.pitch;roll=support.roll;pitchRate=rollRate=0;
    previousFloor=support.heights;
  }
  let lift=0,pitchTorque=0,rollTorque=0,contacts=0;
  for(let i=0;i<4;i++){
    const forward=-suv.wheels[i].pivot.position.z,side=suv.wheels[i].pivot.position.x;
    const armPitch=forward*Math.cos(pitch),armRoll=side*Math.cos(roll);
    const hubBase=jumpY+forward*Math.sin(pitch)+side*Math.sin(roll);
    const offset=support.heights[i]-hubBase;
    wheelTravel[i]=Math.max(-.14,Math.min(.16,offset));
    if(offset<=-.14 || Math.cos(pitch)*Math.cos(roll)<=0)continue;
    const floorRate=(support.heights[i]-previousFloor[i])/dt;
    const hubRate=jumpVelocity+armPitch*pitchRate+armRoll*rollRate;
    // Each corner supports a quarter of the static weight at ride height.
    const spring=9.81+offset*145+Math.max(0,offset-.16)*700;
    if(airborne && hubRate-floorRate < -14)wreck('Hard landing',((floorRate-hubRate)/22)**2);
    // Limit each tire to five times its static corner load at full compression.
    const load=Math.min(5*9.81,Math.max(0,spring+17*(floorRate-hubRate)))*.25;
    if(load>0)contacts++;
    lift+=load;pitchTorque+=armPitch*load;rollTorque+=armRoll*load;
  }
  airborne=contacts===0;
  jumpVelocity+=(lift-9.81)*dt;
  jumpY+=jumpVelocity*dt;
  pitchRate+=pitchTorque/3.1*dt;rollRate+=rollTorque/1.8*dt;
  if(contacts){pitchRate*=Math.exp(-1.7*dt);rollRate*=Math.exp(-3.8*dt);}
  pitch+=pitchRate*dt;roll+=rollRate*dt;
  previousFloor=support.heights;
  const hullGrounded=resolveBodyContact(dt);
  if(crashReason && (hullGrounded || contacts)){
    const drag=Math.exp(-7*dt);
    pitchRate*=drag;rollRate*=drag;car.vx*=drag;car.vy*=drag;
    wreckGroundTime+=dt;
    const slow=Math.hypot(car.vx,car.vy)<.6 && Math.hypot(pitchRate,rollRate)<.45 && Math.abs(jumpVelocity)<.6;
    // A steep bank can keep feeding a ground-contact impulse into a stationary wreck.
    if((wreckGroundTime>.4 && slow) || wreckGroundTime>1.2){
      wreckAtRest=true;airborne=false;
      pitchRate=rollRate=jumpVelocity=car.vx=car.vy=speed=0;
    }
  }
}
function advanceCar(dt){
  if(wreckAtRest && crashReason && previousFloor!==null){
    recoverFromSea(dt);
    return;
  }
  const support=wheelSupport(time);
  if(crashReason){const drag=Math.exp(-dt*(airborne?.3:5));car.vx*=drag;car.vy*=drag;}
  if(airborne){
    car.x+=car.vx*dt;car.y+=car.vy*dt;
  }else{
    const controls=crashReason || (support.depth>.5 && intakeSubmerged())?{}:keys;
    const areaLimit=rural && !stageActive && !circuit?.visible && inVillage(car.x/10,car.y/10)?112:Infinity;
    step(car,controls,dt,support.depth,support.grip*(car.weatherGrip??1),support.firmness,areaLimit);
    // Gravity along the contact plane slows the climb and accelerates the descent.
    const along=-98.1*Math.sin(support.pitch)*support.grip*dt;
    const across=-98.1*Math.sin(support.roll)*support.grip*dt;
    if(Math.hypot(car.vx,car.vy)>2){
      car.vx+=along*Math.sin(car.a)+across*Math.cos(car.a);
      car.vy+=-along*Math.cos(car.a)+across*Math.sin(car.a);
    }
  }
  collideCar();speed=Math.hypot(car.vx,car.vy);depth=support.depth;
  recoverFromSea(dt);updateJump(dt);
}
let frameSum=0,frameCount=0,goodWindows=0,lastDriveFPS=0,lastShadow=-Infinity,shadowFrames=0;
const fpsReadout=document.getElementById('drive-fps');
function mobileResolution(elapsed){
  if(!touchDevice || !started || paused || elapsed<=0 || elapsed>5 || document.hidden)return;
  frameSum+=elapsed;frameCount++;
  if(frameSum<3)return;
  const average=frameSum/frameCount,ratio=renderer.getPixelRatio();
  lastDriveFPS=Math.round(1/average);
  goodWindows=average<.020?goodWindows+1:0;
  if(average>.033 && ratio>.85)renderer.setPixelRatio(Math.max(.85,ratio-.15));
  else if(goodWindows>=4 && ratio<Math.min(devicePixelRatio,1.25)){
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.25,ratio+.1));goodWindows=0;
  }
  frameSum=frameCount=0;
}
function render(now){mobileResolution((now-last)/1000);const dt=Math.min((now-last)/1000,.035)||.016;last=now;const x0=car.x/10,z0=car.y/10,a0=car.a,bottom0=suv.group.position.y+.15,entrySpeed=Math.hypot(car.vx,car.vy)*.1;if(!paused){time+=dt;if(started){const steps=Math.ceil(dt*120);for(let i=0;i<steps;i++){
  const falling=airborne?-jumpVelocity:0;advanceCar(dt/steps);
  if(falling>3.5 && !airborne)audio?.event('crash',falling/15);
}const {tires}=wheelSupport(time);
const rainWetness=tireWetness();
for(const [i,tire] of tires.entries()){
  tire.pool=!airborne && wheelTravel[i]>-.139 && puddles.at(tire.x,tire.z);
  if(tire.pool){
    const side=suv.wheels[i].pivot.position.x<0?-1:1;
    splashPuddle(tire.pool,tire.x,tire.z,side*Math.cos(car.a),side*Math.sin(car.a),car.vx*.1,car.vy*.1,speed*.1,suv,i);
  }
  tire.surfaceWetness=rainWetness;
  tire.moisture=Math.max(tire.moisture,rainWetness);
  tire.paved=rural && trails.isPaved(tire.x,tire.z);
}
suv.soil(dt,tires,wheelTravel,speed,Math.abs(car.vx*Math.cos(car.a)+car.vy*Math.sin(car.a)),airborne);
spray(dt,tires);effects(dt,tires)}suv.updateDents();updateChips(dt);if(!rural){scenery.update(dt);props.update(dt,time,car);world.uniforms.uTime.value=time;world.uniforms.uCar.value.set(car.x/10,car.y/10);world.uniforms.uSpeed.value=speed;updateGulls(dt);} }
const x=car.x/10,z=car.y/10;const initial=previousFloor===null?wheelSupport(time):null;
suv.group.position.set(x,initial?initial.height:jumpY,z);
suv.group.rotation.set(initial?initial.pitch:pitch,-car.a,initial?initial.roll:roll,'YXZ');
if(!paused && started)smoke.update(dt,time,Math.max(wreckDamage,car.coolingDamage||0),suv.group,car,innerHeight*renderer.getPixelRatio()/(2*half));
for(let i=0;i<suv.wheels.length;i++)suv.wheels[i].pivot.position.y=suv.hubHeight+wheelTravel[i];
if (!paused) {
  const steer = -((Number(!!(keys.ArrowRight || keys.d))-Number(!!(keys.ArrowLeft || keys.a))) || keys.touchSteer || 0);
  for (const {pivot, wheel, front} of suv.wheels) {
    if (front) pivot.rotation.y = T.MathUtils.damp(pivot.rotation.y, steer * .35, 10, dt);
    const heading = car.a - pivot.rotation.y;
    const rollingSpeed = car.vx * Math.sin(heading) - car.vy * Math.cos(heading);
    wheel.rotation.x -= rollingSpeed * .1 * dt / suv.hubHeight;
  }
}
const ease=1-Math.exp(-dt*3);const lead=stageActive?.048:.009;camX+=(x+car.vx*lead-camX)*ease;camZ+=(z+car.vy*lead-camZ)*ease;const base=rural?terrainHeight(camX,camZ):Math.max(0,terrainHeight(camX,camZ)-4);
// Extra orthographic camera clearance keeps nearby ridges inside the near plane.
if(rural)camera.position.set(camX-67,(stageActive?66:92)+base,camZ+93);
else camera.position.set(camX-32,46+base,camZ+44);
camera.lookAt(camX+3,base,camZ-5);
frameJump(x,z,base,dt);
const weather=climate.update(started&&!paused?dt:0,x,terrainHeight(x,z),z,suv,terrainHeight,started&&!paused&&sound?audio:null);
setTerrainWeather(time,weather.wind,weather.wet);
car.weatherGrip=1-(rural?.14:.06)*weather.wet;
if(weatherLabel.textContent!==weather.label)weatherLabel.textContent=weather.label;
displaySpeed.textContent=Math.round(speed*.35);const accident=document.querySelector('#accident');
if(crashReason && accident.hidden)audio?.event('crash',.85);
accident.hidden=!crashReason;
document.querySelector('#incident').textContent=crashReason;
let routeLabel='Free roam',remaining=null;
if(stageActive)stage.updateMap(x,z,car.a,dt,started && !paused);
if(stageActive)routeLabel=stage.update(x,z,started&&!paused?dt:0,(car.vx*Math.sin(car.a)-car.vy*Math.cos(car.a))*.1,sound&&!crashReason?audio?.announce:null,sound?audio?.event:null,suv.group.position.y+1,shot=>photoQueue.push(shot),picker.value,suv.group.rotation);
else if(circuit?.visible){
  const {angle,offset}=circuitPosition(x,z);
  const delta=Math.atan2(Math.sin(angle-lastAngle),Math.cos(angle-lastAngle));
  if(started && !paused){
    if(Math.abs(offset)>6.4)lapArc=0;
    else lapArc+=delta;
    if(lastAngle<0 && angle>=0 && delta>0){if(lapArc>6.1)lap++;lapArc=0;}
  }
  remaining=circuitRemaining(lapArc);
  lastAngle=angle;routeLabel='Red Clay Circuit · Lap '+lap;
}else if(rural){
  routeLabel=trailSection(z);
  const ford=riverFordZ(z),distance=Math.abs(ford-z);
  if(distance>=7 && distance<90 && Math.abs(x-trailCenter(z))<9 && (ford-z)*Math.cos(car.a)<0)
    routeLabel+=' · Ford '+Math.round(distance)+' m';
}
if(stageActive){remaining=stage.remaining;updateGhost();}
const splitText=stageActive && started && !paused?stage.splitText:'';
if(splitLabel.textContent!==splitText)splitLabel.textContent=splitText;
splitLabel.hidden=!splitText;
progressLabel.hidden=!started || paused || remaining===null;
if(!progressLabel.hidden){
  const distance=remaining>=1000?(remaining/1000).toFixed(2)+' km':Math.ceil(remaining)+' m';
  const label=distance+(stageActive?' to stage finish':' to complete lap');
  if(progressLabel.textContent!==label)progressLabel.textContent=label;
}
stateLabel.textContent=crashReason?'Vehicle disabled':airborne?"Airborne":strandedSeconds>0?'Intake submerged · tow in '+Math.ceil(4-strandedSeconds)+'s':time<recoveredUntil?(rural?'Back on the trail':'Back on the beach'):depth>.70?'Wading · intake clear':depth>.02?(rural?'River crossing':'Through the surf'):rural && time<wildlifeNoticeUntil?wildlifeNotice:routeLabel;if(sound && !paused && started){
  const nearest=Math.min(...birds.map(({bird})=>Math.hypot(bird.position.x-x,bird.position.z-z)));
  const wash=Math.min(1,Math.max(0,(washDistance(coast(z),z,time)+1.4)/7));
  audio.update(speed,keys.w||keys.s||keys.ArrowUp||keys.ArrowDown||Math.abs(keys.touchThrottle||0)>.1,rural?1e9:x-coast(z),wash,time,rural?1e9:nearest,strandedSeconds>0 || !!crashReason,car.vx*Math.sin(car.a)-car.vy*Math.cos(car.a),locationPicker.value,z,weather);
}if(!started){
  const panel=document.getElementById('intro').getBoundingClientRect();
  const beside=innerWidth-panel.right>Math.max(260,innerWidth*.34);
  const focalX=beside?(innerWidth+panel.right)/2:innerWidth*.5;
  const focalY=beside?innerHeight*.47:Math.max(40,panel.top*.5);
  // Frame the vehicle in the visible space around the garage controls.
  const clearWidth=beside?innerWidth-panel.right:innerWidth;
  const clearHeight=beside?innerHeight:Math.max(80,panel.top);
  camera.zoom=Math.min(5,2*half/innerHeight*Math.min(clearWidth/7.6,clearHeight/5.6));
  camera.position.set(x+(locationPicker.value==='ridge'?-54:54),suv.group.position.y+62,z-62);
  camera.lookAt(x,suv.group.position.y+1,z);
  const metresPerPixel=2*half/(camera.zoom*innerHeight);
  camera.translateX((innerWidth*.5-focalX)*metresPerPixel);
  camera.translateY((focalY-innerHeight*.5)*metresPerPixel);
  camera.updateProjectionMatrix();
}
if(rural){
  const moved=Math.hypot(x-x0,z-z0);
  const turn=Math.atan2(Math.sin(car.a-a0),Math.cos(car.a-a0));
  const [width,front,rear,mass]=car.profile.footprint;
  const speedAtBody=Math.max(entrySpeed,speed*.1,Math.abs(turn)*Math.max(front,rear)/dt);
  const vehicle=started && !paused && (moved>.0001 || Math.abs(turn)>.0001) && moved<8
    ? {x0,z0,x1:x,z1:z,a0,turn,bottom0,bottom:suv.group.position.y+.15,pitch,roll,
      speed:speedAtBody,width,front,rear,mass,onContact:animalContact}
    : null;
  const driver={width,front,rear,heading:car.a,y:suv.group.position.y+.15,speed:speed*.1,grounded:started && !paused && !airborne};
  if(!stageActive && !circuit?.visible && trails.update(x,z,time,vehicle,weather.wind,weather.trafficLights,weather,driver)){
    car.vx=car.vy=speed=0;
    audio?.updateSiren(Infinity);
    setPause(true,true);
  }

}else world.updateGrass(suv);
puddles.update(started&&!paused?dt:0,time,x,z,locationPicker.value,weather);
if(rural && started && !paused)trails.visitTrafficWheels(x,z,trafficWheel.bind(null,dt));
if(audio && sound && !paused)audio.updateSiren(rural?trails.pursuitDistance(x,z):Infinity);
trackMesh.count=trackCount;
outlineDriver(suv.group,camera,loaded && started && depth<.12,innerWidth,innerHeight,renderer.getPixelRatio());
if(touchDevice && (++shadowFrames>=2 && now-lastShadow>90 || lastShadow===-Infinity)){
  renderer.shadowMap.needsUpdate=true;lastShadow=now;shadowFrames=0;
}
updateStageShadow(x,z);renderer.render(scene,camera);
if(stageActive){
  for(const shot of photoQueue)album.capture(shot,car.profile.label);
  photoQueue.length=0;if(stage.finished)album.finish();
}
requestAnimationFrame(render)}requestAnimationFrame(render);
function start(){if(!loaded)return;frameCount=frameSum=lastDriveFPS=0;started=true;audio?.setEnabled(sound);camera.zoom=1;camera.updateProjectionMatrix();document.querySelector('#intro').hidden=true;document.querySelector('#intro').style.display='none'}document.querySelector('#start').onclick=start;
document.querySelector('#dunes').onclick=()=>{
  car.x=-80;car.y=-40;car.a=0;camX=-8;camZ=-4;previousFloor=null;start();
};
document.querySelector('#garage').onclick=()=>{
  document.querySelector('#reset').click();
  started=false;audio?.setEnabled(false);
  const intro=document.querySelector('#intro');intro.hidden=false;intro.style.display='';
  picker.focus();
};
function clearKeys(){resetSteering();for(const key in keys)keys[key]=false;document.querySelectorAll('.active').forEach(b=>b.classList.remove('active'))}
function setPause(value,trafficStop=false){
  if(!value || trafficStop || !paused){
    document.querySelector('#pause-title').textContent=trafficStop?'Pulled over · warning issued':'Paused';
    document.querySelector('#resume').textContent=trafficStop?'Continue driving':'Resume drive';
  }
  paused=value;clearKeys();frameCount=frameSum=0;
  fpsReadout.hidden=!touchDevice||!lastDriveFPS;fpsReadout.textContent=lastDriveFPS?'Recent driving · '+lastDriveFPS+' FPS':'';document.querySelector('#paused').hidden=!value;document.querySelector('#pause').textContent=value?'Resume':'Pause';audio?.setEnabled(sound&&!paused);
if(value)document.querySelector('#resume').focus();
else{document.querySelector('#paused details').open=false;document.querySelector('#pause').focus();}}document.querySelector('#pause').onclick=()=>{if(!started)return;setPause(!paused)};document.querySelector('#resume').onclick=()=>setPause(false);addEventListener('blur',()=>{if(started)setPause(true)});document.addEventListener('visibilitychange',()=>{if(document.hidden&&started)setPause(true)});
const normalize=k=>k.startsWith('Arrow')?k:k.toLowerCase();addEventListener('keydown',e=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key))e.preventDefault();if(!started)return;if(e.key==='Escape'){setPause(!paused);return}keys[normalize(e.key)]=true});addEventListener('keyup',e=>keys[normalize(e.key)]=false);
const steeringPad=document.getElementById('steer-pad');
let steeringPointer=null,startTouchX=0,startTouchY=0;
const portraitPad=matchMedia('(pointer:coarse) and (orientation:portrait)');
function drivingGesture(e){
  return started && !paused && !(e.target instanceof Element && e.target.closest('select,input,a,textarea'));
}
for(const type of ['contextmenu','selectstart','dragstart']){
  document.addEventListener(type,e=>{if(drivingGesture(e))e.preventDefault();},true);
}
function setSteering(value){
  keys.touchSteer=value;steeringPad.style.setProperty('--turn',value);
  steeringPad.setAttribute('aria-valuenow',String(Math.round(value*100)));
}
function resetSteering(){steeringPointer=null;keys.touchThrottle=0;steeringPad.style.setProperty('--pedal',0);setSteering(0);}
function steerPointer(e){
  const box=steeringPad.getBoundingClientRect();
  const dx=portraitPad.matches?e.clientX-startTouchX:e.clientX-box.left-box.width/2;
  const value=T.MathUtils.clamp(dx/(box.width*(portraitPad.matches?.29:.41)),-1,1);
  if(portraitPad.matches){
    const up=T.MathUtils.clamp((startTouchY-e.clientY)/(box.height*.29),-1,1);
    keys.touchThrottle=Math.sign(up)*Math.max(0,(Math.abs(up)-.1)/.9);
    steeringPad.style.setProperty('--pedal',keys.touchThrottle);
  }
  setSteering(Math.sign(value)*Math.max(0,(Math.abs(value)-.06)/.94)**1.35);
}
steeringPad.onpointerdown=e=>{
  if(!started || paused || steeringPointer!==null)return;
  e.preventDefault();startTouchX=e.clientX;startTouchY=e.clientY;steeringPointer=e.pointerId;steeringPad.setPointerCapture(e.pointerId);steerPointer(e);
};
steeringPad.onpointermove=e=>{if(e.pointerId===steeringPointer)steerPointer(e);};
steeringPad.onpointerup=steeringPad.onpointercancel=steeringPad.onlostpointercapture=e=>{if(e.pointerId===steeringPointer)resetSteering();};
for(const b of document.querySelectorAll('[data-key]')){b.onpointerdown=e=>{e.preventDefault();if(!started)start();b.setPointerCapture(e.pointerId);keys[b.dataset.key]=true;b.classList.add('active')};b.onpointerup=b.onpointercancel=()=>{keys[b.dataset.key]=false;b.classList.remove('active')}}
document.querySelector('#recover').onclick=()=>{
  if(!crashReason)return;
  suv.repair();car.steeringPull=car.coolingDamage=0;lastContact=new WeakMap();
  if(rural)placeOnDryTrail();
  else if(depth>.1)car.x=(coast(car.y/10)-10)*10;
  crashReason='';wreckDamage=0;car.vx=car.vy=speed=depth=0;airborne=false;previousFloor=null;
  previous=null;strandedSeconds=0;clearKeys();updateJump(1/120);
};
document.querySelector('#reset').onclick=()=>{lap=1;lapArc=lastAngle=0;trails.stopPursuit();wildlifeNoticeUntil=0;jumpFocus.set(0,0,0);chips.length=chipMesh.count=0;lastContact=new WeakMap();suv.repair();car.steeringPull=car.coolingDamage=0;scenery.reset();suv.clean();smoke.clear();wreckDamage=0;crashReason='';airborne=false;previousFloor=null;jumpVelocity=0;strandedSeconds=recoveredUntil=0;props.reset();Object.assign(car,{x:0,y:0,a:circuit?.visible?0:rural?-Math.atan((trailCenter(.1)-trailCenter(-.1))/.2):.42,vx:0,vy:0});camX=camZ=speed=depth=0;if(stageActive){album.clear();photoQueue.length=0;audio?.stopCall();stage.reset();Object.assign(car,stage.spawn());}clearKeys();previous=null;particles.length=0;waterWakes.clear();pGeo.setDrawRange(0,0);wetWheels.fill(false);wakeDelay.fill(0);previousFall=0;trackCount=trackIndex=trackMesh.count=0;exposedTracks.clear();for(let i=0;i<maxParticles;i++)pAlpha[i]=0;pGeo.attributes.alpha.needsUpdate=true;setPause(false)};
document.querySelector('#sound').onclick=async()=>{
  audio??=createBeachAudio();await audio.ctx.resume();sound=!sound;audio.setEnabled(sound&&!paused);if(stageActive && sound)audio.prepareCalls();
  document.querySelector('#sound').textContent=sound?'Sound on':'Sound off';
  document.querySelector('#sound').setAttribute('aria-pressed',String(sound));
};
window.__game={car,keys,get depth(){return depth},get tracks(){return trackCount},get paused(){return paused},get started(){return started},renderer};

const driveLocation=document.querySelector('#drive-location');
for(const option of locationPicker.options)driveLocation.add(option.cloneNode(true));
driveLocation.onchange=()=>{
  locationPicker.value=driveLocation.value;
  changeLocation();
  driveLocation.blur();
};
function changeLocation(){
  const key=locationPicker.value;
  setRegion(key);rural=key!=='coast';beach.visible=!rural;
  if(key==='circuit' && !circuit){circuit=createDirtCircuit();scene.add(circuit);}
  if(circuit)circuit.visible=key==='circuit';
  audio?.stopCall();
  document.querySelector('#stage-map').hidden=true;
  document.querySelector('#jump-preview').hidden=true;
  if(stageActive)album.clear();
  stageActive=key==='stage';
  if(stageActive && !stage){stage=createRallyStage(trails.forest);scene.add(stage.group);}
  if(stageActive && sound)audio?.prepareCalls();
  if(stage)stage.group.visible=stageActive;
  trails.select(rural && !stageActive && key!=='circuit');
  document.querySelector('#dunes').hidden=rural;
  driveLocation.value=key;
  document.querySelector('#reset').click();
  try{localStorage.setItem('shoreline.location',key);}catch{}
}
locationPicker.onchange=changeLocation;
try{const saved=localStorage.getItem('shoreline.location');if(['country','ridge','circuit','stage'].includes(saved)){locationPicker.value=saved;changeLocation();}}catch{}
