import * as T from './vendor/three.module.js';

// Adapted from "Toyota FJ Cruiser (GSJ15W) HQinterior 2010" by niev.
// Source and CC BY attribution are also displayed in the game's pause menu.
const finish = [
  0xe9e8d9,0x323837,0xffffff,0x242827,0x202324,0x707371,0xffb719,0x8d9191,
  0xbfc4c5,0xe1ece9,0x434342,0x363b3c,0x292c2d,0x3e4444,0x9bb6ba,0xfaaa2d,
  0x383c3d,0xac1b18,0x9ba0a1,0x242525,0xe9e9e3,0x263c43,0xfffcf3
];
const assets={stagecar:'stage-mesh.gz',hilux83:'hilux83-mesh.gz',fj:'fj-mesh.gz',pickup:'pickup-mesh.gz',cabrio:'cabrio-mesh.gz'};
export function createSUV(model='fj') {
  const rally=model==='rally';
  if(rally)model='pickup';
  const group=new T.Group(), wheels=[];
  const scale=.013, centerZ=-16.75;
  const [halfTrack,hubHeight,halfWheelbase] = {
    stagecar:[1.03,.416,1.729],
    fj:[72*scale,38.7*scale,138.62*scale],
    hilux83:[1.20,.494,1.93435],
    pickup:[1.0734,.5106,2.0078],
    cabrio:[1.041,.4838,1.5579]
  }[model];
  for(const axle of [-halfWheelbase,halfWheelbase])for(const x of [-halfTrack,halfTrack]){
    const pivot=new T.Group(),wheel=new T.Group();
    pivot.position.set(x,hubHeight,axle+(model==="stagecar"?-.052:0));
    pivot.add(wheel);group.add(pivot);wheels.push({pivot,wheel,front:axle<0});
  }
  const materials=finish.map((color,id)=>new T.MeshStandardMaterial({
    color:id===6 && model==="stagecar"?0xece6db:id===6 && rally?0xe52e1b:id===6 && model==='pickup'?0xbc6940:id===6 && model==='cabrio'?0x248a99:color,metalness:[8,14,18].includes(id)?.78:id===6?.23:.06,
    roughness:[6,7,8,9,14,15,17,21,22].includes(id)?.21:.65,
    transparent:id===9||id===21,opacity:id===9?.25:id===21?.8:1,depthWrite:id!==9
  }));
  // Each side keeps separate lower-sill and door-height deposits.
  const dust=new Float32Array(4),mud=new Float32Array(4);
  const dirtyMaterials=new Map();
  for(const id of [3,4,6,7,13]){
    const mat=materials[id].clone();
    mat.onBeforeCompile=shader=>{
      shader.uniforms.bodyDust={value:dust};shader.uniforms.bodyMud={value:mud};
      shader.vertexShader=shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 bodyPoint;')
        .replace('#include <begin_vertex>','#include <begin_vertex>\nbodyPoint=position;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
        varying vec3 bodyPoint;uniform vec4 bodyDust;uniform vec4 bodyMud;
        float gritHash(vec2 p){return fract(sin(dot(p,vec2(47.31,91.73)))*17453.31);}
        float grit(vec2 p){
          vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
          return mix(mix(gritHash(i),gritHash(i+vec2(1,0)),f.x),
                     mix(gritHash(i+vec2(0,1)),gritHash(i+vec2(1,1)),f.x),f.y);
        }`).replace('#include <color_fragment>',`#include <color_fragment>
        vec2 uvGrit=vec2(bodyPoint.z+bodyPoint.x*.65,bodyPoint.y);
        float grain=grit(uvGrit*38.),blotch=grit(uvGrit*5.);
        float side=smoothstep(-.5,.5,bodyPoint.x);
        float heightBand=smoothstep(.6,1.25,bodyPoint.y);
        vec2 deposits=mix(bodyDust.xy,bodyDust.zw,side);
        float powder=mix(deposits.x,deposits.y,heightBand);
        vec2 muck=mix(bodyMud.xy,bodyMud.zw,side);
        float arch=exp(-1.8*abs(abs(bodyPoint.z)-1.8));
        float coverage=1.-smoothstep(.65,1.35+arch*.35+blotch*.22,bodyPoint.y);
        float dusty=powder*coverage*(.35+.65*blotch);
        float flecks=mix(muck.x,muck.y,heightBand)*coverage*smoothstep(.37,.72,grain*.7+blotch*.3);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.53,.39,.20),dusty*.85);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.095,.038),flecks*.95);
        `).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.93,max(dusty,flecks));');
    };
    dirtyMaterials.set(id,mat);
  }
  function soil(dt,tires,travel,speed,slip,airborne){
    const distance=speed*.1*dt;
    for(let side=0;side<2;side++){
      const wheels=[side,side+2];
      for(let band=0;band<2;band++){
        const i=side*2+band;
        for(const w of wheels){
          const t=tires[w],rinse=Math.min(1,Math.max(0,(t.depth-(band?.78:.08))/.45));
          const retain=Math.exp(-rinse*dt*.95);
          dust[i]*=retain;mud[i]*=retain;
          if(airborne || travel[w]<=-.139 || t.depth>.045 || t.paved)continue;
          const pickup=distance*(1+Math.min(3,slip/20))*(band?.004:.021);
          dust[i]+=(1-dust[i])*(1-Math.exp(-pickup*(1-t.moisture)));
          mud[i]+=(1-mud[i])*(1-Math.exp(-pickup*t.moisture));
        }
      }
    }
  }
  // Left lamp, right lamp, windscreen fracture radius and windscreen impact X.
  const fractures=new Float32Array(4);
  const secondCrack=new Float32Array(2),cornerLoad=new Float32Array(4);
  const glassFinish=new Map();
  for(const id of [8,9,21]){
    const mat=materials[id].clone();
    mat.onBeforeCompile=shader=>{
      shader.uniforms.fractures={value:fractures};shader.uniforms.secondCrack={value:secondCrack};
      shader.vertexShader=shader.vertexShader.replace('#include <common>',
        '#include <common>\nattribute vec3 factoryPosition;varying vec3 glassPoint;')
        .replace('#include <begin_vertex>','#include <begin_vertex>\nglassPoint=factoryPosition;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
        varying vec3 glassPoint;uniform vec4 fractures;uniform vec2 secondCrack;
        float fractureLines(vec2 delta){
          float a=atan(delta.y,delta.x+.000001);
          float r=length(delta);
          float ray=abs(sin(a*5.+.65*sin(a*3.)+.14*sin(r*47.+a*2.)))*r;
          float ring=abs(fract((r+.014*sin(a*5.))*14.+.5)-.5)/14.;
          float edge=min(ray,ring+.055*smoothstep(.08,.23,r));
          return 1.-smoothstep(.001,.003+min(.012,fwidth(edge)),edge);
        }`).replace('#include <color_fragment>',`#include <color_fragment>
          vec2 lens=vec2(abs(glassPoint.x)-.581,glassPoint.y-1.149);
          float broken=glassPoint.x>0.?fractures.y:fractures.x;
          if(${id===21?'false':'true'} && broken>.0 && length(lens)<.139 && glassPoint.z< -2.45){
            float seam=fractureLines(lens*1.8);
            diffuseColor.rgb=mix(vec3(.035,.045,.048),vec3(.61,.65,.62),seam);
            diffuseColor.a=1.;
          }
          if(${id===21?'true':'false'} && max(fractures.z,secondCrack.x)>0. && glassPoint.z<-.86 && abs(glassPoint.x)<.94){
            vec2 delta=glassPoint.xy-vec2(fractures.w,1.76);
            float crack=fractureLines(delta)*(1.-smoothstep(fractures.z*.72,max(.001,fractures.z),length(delta)));
            vec2 other=glassPoint.xy-vec2(secondCrack.y,1.81);
            crack=max(crack,fractureLines(other)*(1.-smoothstep(secondCrack.x*.72,max(.001,secondCrack.x),length(other))));
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.82,.89,.87),crack*.94);
            diffuseColor.a=mix(diffuseColor.a,1.,crack);
          }`);
    };
    mat.customProgramCacheKey=()=> 'fracture-'+id;
    glassFinish.set(id,mat);
  }
  const panels=[],pending=[];
  function dent(x,z,nx,nz,impact){
    if(impact<5.5)return;
    const side=x>=0?1:0,corner=(z<0?0:2)+side;
    const stress=((impact-5.5)/13)**1.55;
    cornerLoad[corner]+=stress;
    let glass=false;
    if(z< -1.8 && nz>.3){
      const lensDistance=Math.hypot(Math.abs(x)-.581,z+2.56);
      if(impact>=8 && Math.abs(x)>.18 && lensDistance<.78 && !fractures[side]){
        fractures[side]=1;glass=true;
      }
      const spread=Math.min(1.5,Math.max(0,cornerLoad[corner]-.19)*1.15);
      const crack=side?fractures:secondCrack,index=side?2:0;
      if(spread>crack[index]){
        if(!crack[index])crack[index+1]=Math.max(-.7,Math.min(.7,x));
        crack[index]=spread;
      }
    }
    const force=Math.min(1,(impact-5.5)/16);
    const radius=.55+force*.95+Math.min(.34,cornerLoad[corner]*.22);
    pending.push(deform(x,z,nx,nz,force,radius));
    const total=cornerLoad.reduce((sum,n)=>sum+n,0);
    return {disabled:cornerLoad[corner]>=1.25 || total>=2.1,glass,
      pull:Math.max(-1,Math.min(1,(cornerLoad[1]-cornerLoad[0])/1.25)),
      cooling:Math.min(.86,(cornerLoad[0]+cornerLoad[1])*.66)};
  }
  function* deform(x,z,nx,nz,force,radius){
    for(const panel of panels){
      const {geo,base,normals}=panel,{position,normal}=geo.attributes;
      for(const block of panel.blocks){
        if(x+radius<block.minX || x-radius>block.maxX || z+radius<block.minZ || z-radius>block.maxZ)continue;
        let changed=false;
        for(let i=block.start;i<block.end;i++){
          const k=i*3,dx=base[k]-x,dy=base[k+1]-1.12,dz=base[k+2]-z;
          const d=(dx*dx+dz*dz)/(radius*radius)+(dy/1.05)**2;
          if(d>=1)continue;
          const fold=(1-d)**2*force;
          const ox=position.array[k]-base[k]+nx*.72*fold;
          const oz=position.array[k+2]-base[k+2]+nz*.72*fold;
          const limit=Math.min(1,.85/(Math.hypot(ox,oz)||1));
          const buckle=base[k+1]>1.15?.35*Math.cos(4*dz+2*dx):-.06;
          position.setXYZ(i,base[k]+limit*ox,base[k+1]+Math.max(-.2,Math.min(.35,position.array[k+1]-base[k+1]+buckle*fold)),base[k+2]+limit*oz);
          // Tilt the existing surface normal by the local dent gradient.
          const dot=normal.array[k]*nx*.72+normal.array[k+1]*buckle+normal.array[k+2]*nz*.72;
          const g=4*(1-d)*force*dot;
          const ax=normal.array[k]+g*dx/(radius*radius),ay=normal.array[k+1]+g*dy/1.1025,az=normal.array[k+2]+g*dz/(radius*radius);
          const length=Math.hypot(ax,ay,az)||1;
          normal.setXYZ(i,ax/length,ay/length,az/length);changed=true;
        }
        if(changed){
          panel.dirty=true;
          for(const attr of [position,normal]){
            attr.addUpdateRange(block.start*3,(block.end-block.start)*3);attr.needsUpdate=true;
          }
        }
        yield;
      }
    }
  }
  function updateDents(){
    const deadline=performance.now()+1.6;
    for(let chunks=0;pending.length && chunks<32 && performance.now()<deadline;chunks++){
      if(pending[0].next().done)pending.shift();
    }
    return pending.length>0;
  }
  function repair(){
    pending.length=0;fractures.fill(0);secondCrack.fill(0);cornerLoad.fill(0);
    for(const panel of panels){
      if(!panel.dirty)continue;
      const {position,normal}=panel.geo.attributes;
      position.array.set(panel.base);normal.array.set(panel.normals);
      position.clearUpdateRanges();normal.clearUpdateRanges();position.needsUpdate=normal.needsUpdate=true;
      panel.dirty=false;
    }
  }
  async function load(){
    const response=await fetch(assets[model]);
    if(!response.ok)throw Error('FJ Cruiser download failed');
    const bytes=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const view=new DataView(bytes);let offset=0;
    function uint(){const value=view.getUint32(offset,true);offset+=4;return value;}
    for(let n=uint();n>0;n--){
      const wheelId=uint(),material=uint(),count=uint(),indexCount=uint();
      const positions=new Float32Array(count*3),normals=new Float32Array(count*3);
      const pivot=wheelId?wheels[wheelId-1].pivot.position:null;
      for(let i=0;i<count;i++){
        for(let axis=0;axis<3;axis++){
          const coordinate=view.getInt16(offset,true)/100;offset+=2;
          positions[i*3+axis]=(coordinate-(axis===2?centerZ:0))*scale-(pivot?pivot.getComponent(axis):0);
        }
        for(let axis=0;axis<3;axis++){normals[i*3+axis]=view.getInt16(offset,true)/32000;offset+=2;}
      }
      const indices=new Uint32Array(bytes,offset,indexCount);offset+=indexCount*4;
      const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(positions,3));
      geo.setAttribute('normal',new T.BufferAttribute(normals,3));geo.setIndex(new T.BufferAttribute(indices,1));
      if(model==='hilux83'){
        geo.setAttribute('uv',new T.BufferAttribute(new Float32Array(bytes,offset,count*2),2));
        offset+=count*8;
      }
      if(!wheelId){
        const blocks=[];
        for(let start=0;start<count;start+=512){
          const end=Math.min(start+512,count);
          let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
          for(let j=start*3;j<end*3;j+=3){
            minX=Math.min(minX,positions[j]);maxX=Math.max(maxX,positions[j]);
            minZ=Math.min(minZ,positions[j+2]);maxZ=Math.max(maxZ,positions[j+2]);
          }
          blocks.push({start,end,minX,maxX,minZ,maxZ});
        }
        geo.computeBoundingSphere();geo.boundingSphere.radius+=1;
        panels.push({geo,blocks,base:positions.slice(),normals:normals.slice(),dirty:false});
        if(glassFinish.has(material))geo.setAttribute('factoryPosition',geo.attributes.position.clone());
      }
      const mesh=new T.Mesh(geo,(!wheelId && (glassFinish.get(material)||dirtyMaterials.get(material))) || materials[material]);mesh.castShadow=material!==9&&material!==21;mesh.receiveShadow=true;
      (wheelId?wheels[wheelId-1].wheel:group).add(mesh);
    }
    if(model==='hilux83'){
      const loader=new T.TextureLoader();
      const textures=await Promise.all(['image/png','image/png','image/jpeg','image/png'].map(async(type,i)=>{
        const size=uint(),url=URL.createObjectURL(new Blob([new Uint8Array(bytes,offset,size)],{type}));
        offset+=size;
        try{
          const texture=await loader.loadAsync(url);
          texture.flipY=false;
          if(i===0||i===2)texture.colorSpace=T.SRGBColorSpace;
          return texture;
        }finally{URL.revokeObjectURL(url);}
      }));
      for(const mat of [dirtyMaterials.get(6),materials[19]]){
        mat.color.set(0xffffff);mat.emissive.set(0xffffff);
        [mat.map,mat.roughnessMap,mat.emissiveMap,mat.normalMap]=textures;
        mat.metalnessMap=mat.roughnessMap;mat.metalness=mat.roughness=1;
        mat.side=T.DoubleSide;mat.alphaTest=.25;mat.needsUpdate=true;
      }
    }
    if(model==='stagecar'){
      const red=new T.MeshStandardMaterial({color:0xb92d25,roughness:.42});
      const box=(w,h,d,x,y,z,mat)=>{const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),mat);mesh.position.set(x,y,z);group.add(mesh);};
      box(2.15,.09,.35,0,1.48,2.19,red);
      for(const side of [-1,1])box(.09,.30,.19,side*.73,1.32,2.19,materials[3]);
      for(const x of [-.54,-.18,.18,.54]){
        const lamp=new T.Mesh(new T.CylinderGeometry(.16,.17,.13,12),materials[22]);
        lamp.rotation.x=Math.PI/2;lamp.position.set(x,.72,-2.85);group.add(lamp);
      }
      const canvas=document.createElement('canvas');canvas.width=256;canvas.height=192;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#b32a22';ctx.fillRect(0,0,256,192);ctx.fillStyle='white';ctx.font='bold italic 155px Arial';ctx.textAlign='center';ctx.fillText('13',126,151);
      const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
      const plate=new T.Mesh(new T.PlaneGeometry(.96,.72),new T.MeshStandardMaterial({map}));
      plate.rotation.x=-Math.PI/2;plate.position.set(0,1.88,0);group.add(plate);
    }
    if(rally){
      // A bed-mounted spare, race number and gravel flaps distinguish the rally build.
      const spare=wheels[0].wheel.clone();spare.rotation.z=Math.PI/2;spare.position.set(0,1.26,2.02);group.add(spare);
      const plate=document.createElement('canvas');plate.width=256;plate.height=192;
      const ink=plate.getContext('2d');ink.fillStyle='#fff3d4';ink.fillRect(0,0,256,192);
      ink.fillStyle='#232824';ink.font='italic bold 165px Arial';ink.textAlign='center';ink.fillText('27',122,152);
      const decal=new T.CanvasTexture(plate);decal.colorSpace=T.SRGBColorSpace;
      const panel=new T.Mesh(new T.PlaneGeometry(.98,.75),new T.MeshStandardMaterial({map:decal}));
      panel.rotation.x=-Math.PI/2;panel.position.set(0,2.49,-.50);group.add(panel);
      for(const {pivot} of wheels){
        const flap=new T.Mesh(new T.BoxGeometry(.37,.40,.055),materials[3]);
        flap.position.copy(pivot.position);flap.position.z+=.45;flap.position.y-=.13;group.add(flap);
      }
    }
    if(model!=='fj')return;
    const route=[[1.04,1.43,-1.74],[1.12,1.46,-1.59],[1.12,1.58,-1.13],[1.02,2.08,-.88],[1.01,2.37,-.85]];
    const trim=materials[4],pipe=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(route.map(p=>new T.Vector3(...p))),32,.078,12,false),trim);
    pipe.castShadow=true;group.add(pipe);
    const intake=new T.Mesh(new T.BoxGeometry(.21,.14,.27),trim);intake.position.set(1.01,2.4,-.9);group.add(intake);
  }
  const bodyHalfLength={stagecar:3.01,hilux83:3.78,fj:3.05,pickup:3.52,cabrio:2.64}[model];
  return {group,wheels,headlightBroken:side=>fractures[side]>0,bodyHalfLength,hubHeight,halfTrack,halfWheelbase,soil,dent,repair,updateDents,clean(){dust.fill(0);mud.fill(0);},ready:load()};
}
