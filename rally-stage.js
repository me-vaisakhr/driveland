import * as T from './vendor/three.module.js';

// Centreline traced from the 2024 organizer roadbook, SS13 map, page 83.
// Distances are compressed for play. Terrain heights are authored.
const trace=[[145,1010],[151,998],[152,985],[159,982],[188,988],[195,973],[211,952],[214,940],[239,952],[263,965],[276,961],[286,967],[305,965],[311,954],[319,957],[327,975],[335,1010],[346,1032],[350,1049],[361,1063],[370,1081],[381,1078],[392,1071],[407,1080],[421,1077],[434,1084],[449,1074],[464,1083],[481,1079],[504,1085],[532,1080],[541,1083],[556,1077],[573,1080],[569,1057],[551,1037],[542,1018],[544,991],[549,975],[547,960],[551,947],[550,933],[558,918],[557,889],[564,877],[556,855],[558,838],[567,833],[570,823],[582,816],[584,804],[577,787],[582,778],[591,773],[600,760],[609,752],[612,732],[625,713],[640,683],[654,662],[674,656],[676,648],[688,676],[701,681],[706,689],[692,709],[692,718],[683,729],[681,739],[670,760],[670,769],[660,774],[654,800],[646,817],[648,828],[656,841],[653,856],[665,871],[665,892],[680,895],[701,889],[723,889],[730,884],[732,873],[738,868],[766,867],[780,860],[786,863],[791,847],[784,823],[784,806]];
const curve=new T.CatmullRomCurve3(trace.map(([x,z])=>new T.Vector3((x-145)*3.6,0,(z-1010)*3.6)));
curve.arcLengthDivisions=4000;
const path=curve.getSpacedPoints(Math.ceil(curve.getLength()/3));
const length=curve.getLength(),spacing=length/(path.length-1);
function rawHeight(x,z){return 3.7*Math.sin(z/61)+2.8*Math.sin(x/53+z/91)+.85*Math.sin(z/18+x/27);}
const grid=12;
function baseHeight(x,z){
  const a=Math.floor(x/grid)*grid,b=Math.floor(z/grid)*grid,u=(x-a)/grid,v=(z-b)/grid;
  const h=rawHeight(a,b),f=rawHeight(a+grid,b+grid);
  return u>v?h*(1-u)+rawHeight(a+grid,b)*(u-v)+f*v:h*(1-v)+rawHeight(a,b+grid)*(v-u)+f*u;
}
const tangent=i=>path[Math.min(path.length-1,i+1)].clone().sub(path[Math.max(0,i-1)]).normalize();
// Compact support keeps each crest or hollow local to its part of the route.
const relief=new Map(),landmarks=[];
function reliefKey(x,z){return Math.floor(x/64)+','+Math.floor(z/64);}
for(let distance=58,n=0;distance<length-50;distance+=111+(n*73)%139,n++){
  const index=Math.round(distance/spacing),p=path[index],dir=tangent(index);
  const bump={p,dir,half:n%4===2?23:15+(n%3)*2,height:[1.75,-1.30,2.85,-1.65][n%4],index};
  landmarks.push(bump);
  for(let x=Math.floor((p.x-40)/64);x<=Math.floor((p.x+40)/64);x++)
    for(let z=Math.floor((p.z-40)/64);z<=Math.floor((p.z+40)/64);z++){
      const key=x+','+z;if(!relief.has(key))relief.set(key,[]);relief.get(key).push(bump);
    }
}
// An irregular lake basin beside the first forest straight.
function lakeRadius(x,z){
  const u=(x+39)/36,v=(z+29)/56;
  const a=Math.atan2(v,u);
  return Math.hypot(u,v)/(1+.045*Math.sin(3*a)+.026*Math.cos(5*a));
}
const lakeLevel=-3.8;
export function stageHeight(x,z){
  let y=baseHeight(x,z);
  for(const {p,dir,half,height} of relief.get(reliefKey(x,z))||[]){
    const dx=x-p.x,dz=z-p.z,u=(dx*dir.x+dz*dir.z)/half,v=(dz*dir.x-dx*dir.z)/15;
    if(Math.abs(u)<1 && Math.abs(v)<1)y+=height*(1+Math.cos(Math.PI*u))*.5*(1-v*v)**2;
  }
  const shore=lakeRadius(x,z);
  return T.MathUtils.lerp(lakeLevel-2.8,y,T.MathUtils.smoothstep(shore,.70,1.20));
}
const surfaces=[
  {name:'Packed gravel',grip:1,moisture:.10,tint:[1,.98,.92]},
  {name:'Loose shale',grip:.79,moisture:.06,tint:[.70,.77,.87]},
  {name:'Red clay',grip:.91,moisture:.26,tint:[1.06,.62,.39]},
  {name:'Forest mud',grip:.68,moisture:.88,tint:[.45,.37,.26]}
];
const sectors=[0,195,447,760,1090,1450,1860,2280,2590,2980,3400,3820,4290,4780,5280];
function surfaceAt(i){const sector=sectors.findIndex(end=>end>i*spacing);return surfaces[(sector<0?sectors.length-1:Math.max(0,sector-1))%4];}
export function createRallyStage(forest){
  const group=new T.Group(),cells=new Map(),key=(x,z)=>Math.floor(x/45)+','+Math.floor(z/45);
  const turns=[];
  for(let i=0;i<path.length;i++){
    const p=path[i],k=key(p.x,p.z);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(i);
    if(i<8 || i+8>=path.length)continue;
    const a=tangent(i-6),b=tangent(i+6),bend=Math.atan2(a.x*b.z-a.z*b.x,a.dot(b));
    if(Math.abs(bend)<.30)continue;
    const prev=turns.at(-1);
    if(prev && i-prev.i<14 && Math.sign(prev.bend)===Math.sign(bend)){if(Math.abs(bend)>Math.abs(prev.bend)){prev.i=i;prev.bend=bend;}}
    else turns.push({i,bend});
  }
  function nearest(x,z){
    let index=-1,d=Infinity;
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(const i of cells.get(key(x+45*a,z+45*b))||[]){
      const p=path[i],sq=(x-p.x)**2+(z-p.z)**2;if(sq<d){index=i;d=sq;}
    }
    return {index,d:Math.sqrt(d)};
  }
  function surface(positions,uv,index,texture,tint,shades){
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(index);g.computeVertexNormals();
    const map=new T.TextureLoader().load(texture);map.wrapS=map.wrapT=T.RepeatWrapping;map.colorSpace=T.SRGBColorSpace;
    if(shades)g.setAttribute('color',new T.Float32BufferAttribute(shades,4));
    const mesh=new T.Mesh(g,new T.MeshStandardMaterial({map,color:tint,roughness:1,side:T.DoubleSide,vertexColors:!!shades,transparent:!!shades,depthWrite:!shades}));if(forest)mesh.material.onBeforeCompile=shader=>{
      forest.wetGround(shader);
      if(shades)shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
        #include <map_fragment>
        float gravelLight=dot(diffuseColor.rgb,vec3(.299,.587,.114));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.12,1.04,.96)*gravelLight,.87)*1.42;
      `);
    };
    mesh.material.customProgramCacheKey=()=>shades?'rally-gravel':'rally-meadow';
    if(shades){mesh.material.emissive.setHex(0xa19b85);mesh.material.emissiveIntensity=.09;}
    mesh.receiveShadow=true;group.add(mesh);
  }
  const ground=[],gu=[],gi=[],bounds=new T.Box3().setFromPoints(path);
  const lo=Math.floor(bounds.min.x/grid)-12,hi=Math.ceil(bounds.max.x/grid)+12,cols=hi-lo+1;
  const gridIndices=[];
  for(let j=Math.floor(bounds.min.z/grid)-12,row=0;j<=Math.ceil(bounds.max.z/grid)+12;j++,row++)for(let i=lo;i<=hi;i++){
    const x=i*grid,z=j*grid,k=ground.length/3;ground.push(x,stageHeight(x,z),z);gu.push(x/9,z/9);gridIndices.push(k);
    if(row && i>lo){
      if(relief.get(reliefKey(x-grid/2,z-grid/2))?.some(f=>Math.hypot(x-grid/2-f.p.x,z-grid/2-f.p.z)<37)){
        // Subdivide feature cells so the meadow also follows the wheel surface.
        const start=ground.length/3;
        for(let rz=0;rz<=4;rz++)for(let rx=0;rx<=4;rx++){
          const xx=x-grid+rx*grid/4,zz=z-grid+rz*grid/4,jj=start+rz*5+rx;
          ground.push(xx,stageHeight(xx,zz),zz);gu.push(xx/9,zz/9);
          if(rz && rx)gi.push(jj-6,jj,jj-5,jj-6,jj-1,jj);
        }
      }else {const n=gridIndices.length-1,tl=gridIndices[n-cols-1];gi.push(tl,k,gridIndices[n-cols],tl,gridIndices[n-1],k);}
    }
  }
  surface(ground,gu,gi,'trail_pasture.jpg',0x94a176);
  const waterClock={value:0},lake=new T.Mesh(new T.PlaneGeometry(99,144),
    new T.MeshStandardMaterial({color:0x488988,roughness:.27,metalness:.16}));
  lake.rotation.x=-Math.PI/2;lake.position.set(-39,lakeLevel,-29);
  lake.material.onBeforeCompile=s=>{
    s.uniforms.lakeTime=waterClock;
    s.vertexShader='varying vec2 lakePoint;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlakePoint=position.xy;');
    s.fragmentShader='varying vec2 lakePoint;uniform float lakeTime;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 p=vec2(lakePoint.x/36.,-lakePoint.y/56.);
      float a=atan(p.y,p.x),r=length(p)/(1.+.045*sin(3.*a)+.026*cos(5.*a));
      if(r>.99)discard;
      float ripple=sin(lakePoint.y*2.6+sin(lakePoint.x*.47)+lakeTime*1.7);
      diffuseColor.rgb*=.76+.37*smoothstep(.28,.98,r)+.17*smoothstep(.76,1.,ripple);
    `);
  };
  group.add(lake);
  const road=[],ru=[],ri=[],shades=[],obstacles=new Map(),pose=new T.Object3D(),batches=new Map();
  const random=n=>{const t=Math.sin(n*78.233+12.9898)*43758.5453;return t-Math.floor(t);};
  const types=forest && {
    pine:[[forest.trees.ridge.bark,forest.wood],[forest.trees.ridge.leaves,forest.trees.ridge.foliage]],
    birch:[[forest.trees.country.bark,forest.wood],[forest.trees.country.leaves,forest.trees.country.foliage]],
    grass:[[forest.verge.geometry,forest.verge.material]],stone:[[forest.stone,forest.rockMat]]
  };
  function plant(type,x,z,w,h,angle){
    if(!types)return;
    const id=type+Math.floor(x/90)+','+Math.floor(z/90);
    if(!batches.has(id))batches.set(id,{type,poses:[]});
    pose.position.set(x,stageHeight(x,z),z);pose.rotation.y=angle;pose.scale.set(w,h,w);pose.updateMatrix();batches.get(id).poses.push(pose.matrix.clone());
  }
  const lanes=[-1,-.87,-.56,-.29,0,.29,.56,.87,1],tone=[.64,.80,.85,1,.91,1,.85,.80,.64];
  for(let i=0;i<path.length;i++){
    const p=path[i],dir=tangent(i);
    const width=4.55+.35*Math.sin(i*.041)+.22*Math.sin(i*.113);
    for(let j=0;j<lanes.length;j++){
      const side=lanes[j],edge=side*(width+(Math.abs(side)>.85?.36*random(i+j):0));
      const x=p.x-dir.z*edge,z=p.z+dir.x*edge;
      road.push(x,stageHeight(x,z)+.09,z);ru.push(edge/4.3,i*spacing/4.3);
      const grade=(stageHeight(x+dir.x,z+dir.z)-stageHeight(x-dir.x,z-dir.z))*.5;
      const shade=tone[j]*(.95+.05*random(i+j))*T.MathUtils.clamp(1+.88*grade,.72,1.26);
      const tint=surfaceAt(i).tint;
      shades.push(shade*tint[0],shade*tint[1],shade*tint[2],Math.abs(side)===1?0:1);
      const k=road.length/3-1,n=lanes.length;if(i && j)ri.push(k-n-1,k-1,k,k-n-1,k,k-n);
    }
    for(const side of [-1,1]){
      const salt=i*33+side*973,patch=Math.sin(i*.023+side);
      for(let j=0;j<5;j++){
        const dist=width+.2+random(salt+j)*3.8,along=3*(random(salt+j+16)-.5);
        const x=p.x-dir.z*side*dist+dir.x*along,z=p.z+dir.x*side*dist+dir.z*along;
        const stone=j===0 && random(salt+20)>.58;
        plant(stone?'stone':'grass',x,z,stone?.12+.37*random(salt):1.4,stone?.14:.7+random(salt+j+9),salt+j);
      }
      // Layer woodland behind the verge. The camera-facing bank stays further back.
      for(let band=0;band<2;band++){
        const seed=salt+band*371;
        if(random(seed+1)>(band?.72:(patch>.7?.5:.91)))continue;
        const backBank=(-dir.z*side*-67+dir.x*side*93)<0;
        const clearance=backBank?11:17;
        const dist=clearance+band*15+random(seed+2)*18;
        const x=p.x-dir.z*side*dist,z=p.z+dir.x*side*dist;
        if(lakeRadius(x,z)<1.14 || nearest(x,z).d<clearance)continue;
        const scale=.75+.77*random(seed+5);
        plant(random(seed+4)<.48+patch*.25?'pine':'birch',x,z,scale,scale*1.17,seed);
        const cell=key(x,z),tree={x,z,r:.29*scale,top:stageHeight(x,z)+6*scale,kind:'tree'};
        if(!obstacles.has(cell))obstacles.set(cell,[]);obstacles.get(cell).push(tree);
      }
    }
  }
  for(const {type,poses} of batches.values())for(const [geometry,material] of types[type]){
    const mesh=new T.InstancedMesh(geometry,material,poses.length);poses.forEach((m,i)=>mesh.setMatrixAt(i,m));
    mesh.castShadow=type==='pine'||type==='birch';mesh.receiveShadow=true;group.add(mesh);
  }
  surface(road,ru,ri,'trail_gravel.jpg',0xf1d6b3,shades);
  // The guide uses the same longitudinal samples as the gravel ribbon and tires.
  const guidePositions=[],guideUV=[],grades=[],guideIndices=[];
  for(const feature of landmarks){
    const extent=Math.ceil(feature.half/spacing)+1;
    const first=Math.max(0,feature.index-extent),last=Math.min(path.length-1,feature.index+extent);
    for(let i=first;i<=last;i++){
      const point=path[i],dir=tangent(i);
      const slope=(stageHeight(point.x+dir.x,point.z+dir.z)-stageHeight(point.x-dir.x,point.z-dir.z))*.5;
      for(const side of [-1,1]){
        const x=point.x-dir.z*side*1.65,z=point.z+dir.x*side*1.65;
        const k=guidePositions.length/3;
        guidePositions.push(x,stageHeight(x,z)+.135,z);
        guideUV.push(side,(i-first)*spacing);grades.push(slope);
        if(i>first && side===1)guideIndices.push(k-3,k-1,k,k-3,k,k-2);
      }
    }
  }
  const guideGeometry=new T.BufferGeometry();
  guideGeometry.setAttribute('position',new T.Float32BufferAttribute(guidePositions,3));
  guideGeometry.setAttribute('uv',new T.Float32BufferAttribute(guideUV,2));
  guideGeometry.setAttribute('grade',new T.Float32BufferAttribute(grades,1));
  guideGeometry.setIndex(guideIndices);
  const guideTime={value:0};
  const guideMaterial=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,
    uniforms:{time:guideTime},
    vertexShader:`attribute float grade;varying vec2 lane;varying float incline;
      void main(){lane=uv;incline=grade;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:`uniform float time;varying vec2 lane;varying float incline;
      void main(){
        float phase=lane.y+abs(lane.x)*1.65-time*2.6;
        float stroke=abs(mod(phase+2.7,5.4)-2.7);
        float edge=max(fwidth(stroke),.035);
        float border=1.-smoothstep(.52-edge,.52+edge,stroke);
        float fill=1.-smoothstep(.34-edge,.34+edge,stroke);
        float opacity=border*smoothstep(.011,.045,abs(incline))*(1.-smoothstep(.92,1.,abs(lane.x)));
        if(opacity<.02)discard;
        vec3 ink=incline>0.?vec3(1.,.57,.095):vec3(.14,.84,.99);
        gl_FragColor=vec4(mix(vec3(.06,.10,.10),ink,fill),opacity*.88);
      }`
  });
  const guides=new T.Mesh(guideGeometry,guideMaterial);
  guides.name='Animated road grades';guides.renderOrder=1;guides.layers.set(1);group.add(guides);
  // Marshalled viewing areas face the road, with cameras and fans behind tape.
  const parts=new Map(),cylinder=new T.CylinderGeometry(1,1,1,7),ball=new T.SphereGeometry(1,8,6),box=new T.BoxGeometry();
  const person=new T.Object3D(),up=new T.Vector3(0,1,0);
  const spectators=[],partMeshes=new Map();
  let subject=null,joint=0;
  function addPart(geometry,color){
    if(!parts.has(geometry))parts.set(geometry,[]);
    const instances=parts.get(geometry);
    if(subject)subject.parts.push({geometry,index:instances.length,local:pose.matrix.clone(),joint});
    instances.push([new T.Matrix4().multiplyMatrices(person.matrix,pose.matrix),color]);
  }
  function piece(geometry,x,y,z,w,h,d,color,rot=0){
    pose.position.set(x,y,z);pose.rotation.set(rot,0,0);pose.scale.set(w,h,d);pose.updateMatrix();
    addPart(geometry,color);
  }
  function arm(a,b,color){
    const delta=b.clone().sub(a);pose.position.copy(a).lerp(b,.5);pose.quaternion.setFromUnitVectors(up,delta.clone().normalize());
    pose.scale.set(.068,delta.length(),.068);pose.updateMatrix();
    addPart(cylinder,color);
  }
  for(const [site,metres] of [20,172,465,887,1240,1690,2180,2850,3450,4260,4960,length-14].entries()){
    const i=Math.round(metres/spacing),p=path[i],dir=tangent(i),side=site%2?1:-1;
    const facing=Math.atan2(dir.z*side,-dir.x*side);
    const place=(across,along)=>{
      const x=p.x-dir.z*across*side+dir.x*along,z=p.z+dir.x*across*side+dir.z*along;
      person.position.set(x,stageHeight(x,z),z);person.rotation.y=facing;person.updateMatrix();
    };
    for(let j=0;j<18;j++){
      place(8.4+3*Math.floor(j/9)+random(i+j)*1.6,(j%9-4)*1.64+random(j+i));
      const skin=[0xc69268,0x936647,0xe2b397][j%3],coat=[0xad4030,0x344c69,0xb5a43e,0x486747,0xc6b899][(site+j)%5];
      const h=.9+.17*random(i-j);person.scale.setScalar(h);person.updateMatrix();
      const photo=j%4===0;
      subject={site:site+1,parts:[],pos:person.position.clone(),h,facing,yaw:facing,photo,phase:random(i+73*j)*6.28,
        wave:0,engaged:false,shotAt:0,flashUntil:0,awake:true};
      subject.home=subject.pos.clone();subject.normal=new T.Vector3(-dir.z*side,0,dir.x*side);
      subject.runner=j===7 && site%2===1;subject.crossed=false;subject.travel=0;subject.stride=subject.phase;
      subject.stroller=(j===4 || j===13);
      spectators.push(subject);joint=0;
      for(const side of [-1,1]){joint=side*3;piece(cylinder,.115*side,.705,0,.095,.43,.095,0x313739);
        joint=side*4;piece(cylinder,.115*side,.285,0,.079,.41,.080,0x364147);
        piece(box,.115*side,.075,.052,.168,.11,.26,0x272e30);}joint=0;
      piece(ball,0,1.19,0,.265,.40,.19,coat);piece(ball,0,1.73,0,.15,.19,.145,skin);
      for(const hand of [-1,1]){
        joint=hand;const shoulder=new T.Vector3(.2*hand,1.41,0),elbow=new T.Vector3(.36*hand,photo?1.30:1.46,.11);
        arm(shoulder,elbow,coat);
        arm(elbow,new T.Vector3((photo?.105:.45)*hand,photo?1.63:1.77+.1*random(j),photo?.24:.08),skin);
      }
      joint=2;if(photo){piece(box,0,1.64,.24,.26,.17,.12,0x292d2b);piece(cylinder,0,1.63,.42,.073,.30,.073,0x434644,Math.PI/2);}
      subject=null;joint=0;person.scale.setScalar(1);
    }
    for(const offset of [-8,0,8]){place(7.4,offset);piece(cylinder,0,.58,0,.065,1.16,.065,0x886946);}
    for(let j=0;j<16;j++){place(7.4,j-7.5);piece(box,0,1,0,1.03,.085,.045,j%2?0xf1ece0:0xcb472a);}
  }
  // Short pale verge posts mark both shoulders through the forest in poor light.
  for(let i=8;i<path.length-4;i+=9){
    const p=path[i],dir=tangent(i);
    for(const side of [-1,1]){
      const x=p.x-dir.z*5.8*side,z=p.z+dir.x*5.8*side;
      person.position.set(x,stageHeight(x,z),z);person.rotation.y=0;person.updateMatrix();
      piece(box,0,.44,0,.13,.88,.13,0xddd9bc);
      piece(box,0,.75,0,.15,.15,.15,0xe7a340);
    }
  }
  const chicanes=[340,1350,3150,5040];
  for(const entry of chicanes)for(let row=0;row<2;row++){
    const i=Math.round((entry+row*29)/spacing),p=path[i],dir=tangent(i),side=row%2?1:-1;
    for(let j=0;j<2;j++){
      const off=side*(3.35+j*1.35),x=p.x-dir.z*off,z=p.z+dir.x*off,y=stageHeight(x,z);
      person.position.set(x,y,z);person.rotation.y=Math.atan2(dir.x,dir.z);person.updateMatrix();
      piece(cylinder,0,.65,0,.80,1.30,.80,0xb69253);piece(cylinder,0,.83,0,.815,.13,.815,0xc95536);
      const cell=key(x,z);if(!obstacles.has(cell))obstacles.set(cell,[]);
      obstacles.get(cell).push({x,z,r:.79,top:y+1.30,kind:'bale'});
    }
  }
  for(const [geometry,instances] of parts){
    const mesh=new T.InstancedMesh(geometry,new T.MeshLambertMaterial(),instances.length);
    partMeshes.set(geometry,mesh);mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    instances.forEach(([matrix,color],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,new T.Color(color));});
    mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
  }
  const flashes=new T.InstancedMesh(ball,new T.MeshBasicMaterial({color:0xfff9db,toneMapped:false}),spectators.length);
  flashes.name='Camera flashes';flashes.count=0;flashes.frustumCulled=false;group.add(flashes);
  const armSwing=new T.Matrix4(),jointMatrix=new T.Matrix4(),localMatrix=new T.Matrix4(),pivot=new T.Vector3(),offset=new T.Vector3();
  let crowdClock=0,previousX,previousZ;
  function updateCrowd(x,y,z,dt,speed,event,shutter){
    if(dt<=0)return;
    crowdClock+=dt;flashes.count=0;
    const vx=Number.isFinite(previousX)?(x-previousX)/dt:0,vz=Number.isFinite(previousZ)?(z-previousZ)/dt:0;
    previousX=x;previousZ=z;
    for(const fan of spectators){
      const oldX=fan.pos.x,oldZ=fan.pos.z;
      if(Math.abs(oldX-x)+Math.abs(oldZ-z)>115 && !fan.awake && fan.travel===(fan.crossed?-19:0))continue;
      const range=Math.hypot(x-oldX,z-oldZ);
      if(fan.runner && !fan.crossed && range>31 && range<65 && speed>2 &&
          (oldX-x)*vx+(oldZ-z)*vz>0)fan.crossed=true;
      const strolling=fan.stroller && range<64 && range>29 && Math.sin(crowdClock*.36+fan.phase)>.1;
      const goal=fan.crossed?-19:strolling?2.5:0;
      const v2=vx*vx+vz*vz;
      const lead=T.MathUtils.clamp(((oldX-x)*vx+(oldZ-z)*vz)/(v2||1),0,1.15);
      const threatened=range<36 && Math.hypot(oldX-x-vx*lead,oldZ-z-vz*lead)<4.6;
      const away=(oldX-x)*fan.normal.x+(oldZ-z)*fan.normal.z>=0?1:-1;
      const pace=fan.crossed && Math.abs(goal-fan.travel)>2?5.3:1.25;
      const step=threatened?away*dt*8:T.MathUtils.clamp(goal-fan.travel,-dt*pace,dt*pace);
      fan.travel+=step;
      fan.pos.x=fan.home.x+fan.normal.x*fan.travel;fan.pos.z=fan.home.z+fan.normal.z*fan.travel;
      // Keep the person outside the full car footprint even on a late swerve.
      const projection=(fan.pos.x-x)*fan.normal.x+(fan.pos.z-z)*fan.normal.z;
      const across=(fan.pos.z-z)*fan.normal.x-(fan.pos.x-x)*fan.normal.z;
      if(Math.abs(across)<4 && Math.hypot(across,projection)<4){
        const move=away*Math.sqrt(16-across*across)-projection;
        fan.travel+=move;fan.pos.addScaledVector(fan.normal,move);
      }
      const moved=Math.hypot(fan.pos.x-oldX,fan.pos.z-oldZ),running=moved>.0001;
      const intensity=running?Math.min(1,moved/dt/5):0;
      fan.stride+=Math.min(moved,8*dt)*Math.PI/(.46+.68*intensity);
      if(running)fan.pos.y=stageHeight(fan.pos.x,fan.pos.z);
      const dx=x-fan.pos.x,dz=z-fan.pos.z,distance=Math.hypot(dx,dz);
      const watching=distance<37;
      if(!watching && !fan.awake && !running)continue;
      const angle=running?Math.atan2(fan.pos.x-oldX,fan.pos.z-oldZ):watching?Math.atan2(dx,dz):fan.facing;
      const delta=Math.atan2(Math.sin(angle-fan.yaw),Math.cos(angle-fan.yaw));
      fan.yaw+=T.MathUtils.clamp(delta,-dt*3.8,dt*3.8);
      const excited=distance<28 && speed>2;
      if(excited && !fan.engaged){
        fan.engaged=true;fan.shotAt=crowdClock+.18+fan.phase*.09;
        if(!fan.photo)event?.('cheer',.7,distance);
      }else if(distance>34)fan.engaged=false;
      fan.wave=T.MathUtils.damp(fan.wave,excited?1:0,5,dt);
      person.position.copy(fan.pos);person.rotation.set(0,fan.yaw,0);person.scale.setScalar(fan.h);
      if(running){
        person.rotateX(.055+.12*intensity);
        person.position.y+=Math.abs(Math.cos(fan.stride))*(.035+.043*intensity);
      }else if(!fan.photo)person.position.y+=fan.wave*.075*(1+Math.sin(crowdClock*7+fan.phase));
      person.updateMatrix();
      const aim=watching?T.MathUtils.clamp(Math.atan2(fan.pos.y+1.63*fan.h-y,Math.max(1,distance)),-.55,.65):0;
      if(fan.photo && !running && excited && Math.abs(delta)<.12 && crowdClock>=fan.shotAt){
        fan.flashUntil=crowdClock+.11;fan.shotAt=crowdClock+1.6+.19*fan.phase;
        event?.('shutter',.55,distance);
        const reach=(.07+.60*Math.cos(aim))*fan.h;
        shutter?.({site:fan.site,x:fan.pos.x+Math.sin(fan.yaw)*reach,
          y:fan.pos.y+(1.64-.60*Math.sin(aim))*fan.h,z:fan.pos.z+Math.cos(fan.yaw)*reach,
          carX:x,carY:y,carZ:z,yaw:fan.yaw,tilt:aim});
      }
      for(const part of fan.parts){
        localMatrix.copy(part.local);
        if(part.joint){
          if(Math.abs(part.joint)>=3){
            const side=Math.sign(part.joint),cycle=fan.stride+(side<0?Math.PI:0);
            if(Math.abs(part.joint)===4 && running){
              pivot.set(side*.115,.49,0);
              jointMatrix.makeRotationX((.12+Math.max(0,-Math.cos(cycle)))*(.4+.79*intensity));
              offset.copy(pivot).applyMatrix4(jointMatrix);
              jointMatrix.setPosition(offset.subVectors(pivot,offset));localMatrix.premultiply(jointMatrix);
            }
            pivot.set(side*.115,.92,0);jointMatrix.makeRotationX(running?-Math.sin(cycle)*(.42+.49*intensity):0);
          }
          else if(fan.photo){pivot.set(0,1.64,.07);jointMatrix.makeRotationX(running?.43:aim);}
          else{
            const side=part.joint;pivot.set(.2*side,1.41,0);
            const swing=fan.wave*.39*Math.sin(crowdClock*6+fan.phase+side);
            jointMatrix.makeRotationZ(side*(running?-1.92:-1.15*(1-fan.wave)+swing));
            if(running){
              jointMatrix.premultiply(armSwing.makeRotationX(side*Math.sin(fan.stride)*(.27+.46*intensity)));
            }
          }
          offset.copy(pivot).applyMatrix4(jointMatrix);
          jointMatrix.setPosition(offset.subVectors(pivot,offset));
          localMatrix.premultiply(jointMatrix);
        }
        localMatrix.premultiply(person.matrix);
        const mesh=partMeshes.get(part.geometry);mesh.setMatrixAt(part.index,localMatrix);mesh.instanceMatrix.needsUpdate=true;
      }
      if(fan.photo && fan.flashUntil>crowdClock){
        pose.position.set(0,1.64-.54*Math.sin(aim),.07+.54*Math.cos(aim));pose.rotation.set(0,0,0);
        pose.scale.setScalar(.14+.37*(fan.flashUntil-crowdClock)/.11);pose.updateMatrix();
        flashes.setMatrixAt(flashes.count++,localMatrix.multiplyMatrices(person.matrix,pose.matrix));
      }
      fan.awake=running || watching || fan.wave>.002 || Math.abs(delta)>.003;
    }
    if(flashes.count)flashes.instanceMatrix.needsUpdate=true;
  }
  for(const i of [0,path.length-1]){
    const p=path[i],dir=tangent(i),bar=new T.Mesh(new T.BoxGeometry(11,.74,.38),new T.MeshStandardMaterial({color:i?0xd95932:0xf0cc61}));
    bar.rotation.y=Math.atan2(dir.x,dir.z);bar.position.set(p.x,stageHeight(p.x,p.z)+4.9,p.z);group.add(bar);
    if(globalThis.document){
      const canvas=document.createElement('canvas');canvas.width=512;canvas.height=96;
      const ink=canvas.getContext('2d');
      ink.fillStyle=i?'#702f2a':'#24564c';ink.fillRect(0,0,512,96);
      ink.fillStyle='#fff4d9';ink.font='bold 68px sans-serif';ink.textAlign='center';
      ink.fillText(i?'FINISH':'START',256,72);
      for(let n=0;n<12;n++)for(let j=0;j<2;j++)if((n+j)%2===0){
        ink.fillRect(n*8,j*48,8,48);ink.fillRect(416+n*8,j*48,8,48);
      }
      const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
      const banner=new T.Sprite(new T.SpriteMaterial({map:texture}));
      banner.position.copy(bar.position);banner.position.y+=.65;banner.scale.set(8.2,1.54,1);group.add(banner);
    }
    for(const side of [-1,1]){
      const leg=new T.Mesh(new T.BoxGeometry(.24,5,.24),bar.material);
      leg.position.set(p.x-dir.z*5.3*side,bar.position.y-2.5,p.z+dir.x*5.3*side);group.add(leg);
    }
  }
  const map=globalThis.document?.querySelector('#stage-map'),ctx=map?.getContext('2d');
  let mapClock=0;
  function updateMap(x,z,heading,dt,show){
    if(!ctx)return;
    map.hidden=!show;
    if(!show)return;
    mapClock-=dt;if(mapClock>0)return;mapClock=.09;
    const size=map.width,mid=size/2,scale=size/185;
    // Rotate the local route into the fixed driving camera's screen axes.
    const angle=Math.atan2(67,93),c=Math.cos(angle),s=Math.sin(angle);
    ctx.clearRect(0,0,size,size);ctx.save();ctx.translate(mid,mid);
    ctx.scale(scale,scale);ctx.rotate(-angle);ctx.translate(-x,-z);
    ctx.beginPath();for(let i=0;i<path.length;i+=2){
      const p=path[i];if(!i)ctx.moveTo(p.x,p.z);else ctx.lineTo(p.x,p.z);
    }
    ctx.lineJoin='round';ctx.lineWidth=5;ctx.strokeStyle='#27443d';ctx.stroke();
    ctx.lineWidth=2.8;ctx.strokeStyle='#fae7af';ctx.stroke();
    for(const [label,p] of [['S',path[0]],['F',path.at(-1)]]){
      ctx.save();ctx.translate(p.x,p.z);ctx.rotate(angle);
      ctx.fillStyle=label==='S'?'#36785b':'#994c35';ctx.fillRect(-5,-5,10,10);
      ctx.fillStyle='white';ctx.font='bold 8px sans-serif';ctx.textAlign='center';ctx.fillText(label,0,3);ctx.restore();
    }
    ctx.translate(x,z);ctx.rotate(heading);ctx.beginPath();ctx.moveTo(0,-6);ctx.lineTo(4,4);ctx.lineTo(0,2);ctx.lineTo(-4,4);ctx.closePath();ctx.fillStyle='#ffd056';ctx.fill();ctx.lineWidth=1.1;ctx.strokeStyle='#172721';ctx.stroke();ctx.restore();
  }
  const preview=globalThis.document?.querySelector('#jump-preview'),previewCanvas=preview?.querySelector('canvas'),pen=previewCanvas?.getContext('2d');
  let lastPreview=-Infinity;
  function elevationPreview(index,y,speed,clock,driving){
    if(!preview)return;
    const feature=driving && landmarks.find(f=>f.index>=index-8 && (f.index-index)*spacing<Math.max(50,speed*3.4));
    if(!feature || index<0){preview.hidden=true;return;}
    preview.hidden=false;
    if(clock>=lastPreview && clock-lastPreview<.06)return;
    lastPreview=clock;
    const metres=Math.round((feature.index-index)*spacing/5)*5;
    const clearance=Math.max(0,y-1-stageHeight(path[index].x,path[index].z));
    preview.firstElementChild.textContent=(feature.height>0?'Crest':'Dip')+(clearance>.35?' · Airborne':metres>0?' · '+metres+' m':'');
    const start=Math.max(0,index-7),end=Math.min(path.length-1,index+28),coords=[];
    let min=Infinity,max=-Infinity;
    for(let n=start;n<=end;n++){
      const h=stageHeight(path[n].x,path[n].z);coords.push(h);min=Math.min(min,h);max=Math.max(max,h);
    }
    const sx=n=>6+276*n/Math.max(1,end-start),sy=h=>65-(h-min)*48/Math.max(4,max-min+clearance);
    pen.clearRect(0,0,288,80);pen.beginPath();
    coords.forEach((h,n)=>{if(n)pen.lineTo(sx(n),sy(h));else pen.moveTo(sx(n),sy(h));});
    pen.strokeStyle='#dbc89c';pen.lineWidth=3;pen.stroke();pen.lineTo(sx(end-start),80);pen.lineTo(6,80);pen.closePath();pen.fillStyle='#a7ad7340';pen.fill();
    pen.beginPath();pen.arc(sx(index-start),sy(coords[index-start]+clearance)-5,6,0,Math.PI*2);pen.fillStyle='#ffcc64';pen.fill();
  }
  const hazardNotes=landmarks.map(f=>({i:f.index,id:f.height>0?8:9})).concat(chicanes.map(m=>({i:Math.round(m/spacing),id:10}))).sort((a,b)=>a.i-b.i);
  let remaining=length,next,elapsed,running,finished,lastCalled,lastHazard,best=Infinity;
  try{best=Number(localStorage.getItem('driveland.ouninpohja.challengeBest'))||Infinity;}catch{}
  // The old personal best only stored a finish time. Compare splits and poses
  // against one complete, independently versioned recording.
  const recordKey='driveland.ouninpohja.replay.v1';
  const gates=[];
  for(let metres=1000;metres<length;metres+=1000)gates.push(Math.round(metres/spacing));
  let reference=null,frames=[],splits=[],cursor=0,interval=.12,splitText='',runVehicle='';
  try{
    const saved=JSON.parse(localStorage.getItem(recordKey));
    if(saved && typeof saved.vehicle==='string' && Array.isArray(saved.frames) && saved.frames.length>=2 &&
       saved.frames.length<=18001 && saved.frames.every((f,i)=>Array.isArray(f) && f.length===7 &&
         f.every(Number.isFinite) && (i===0?f[0]===0:f[0]>saved.frames[i-1][0])) &&
       Array.isArray(saved.splits) && saved.splits.length===gates.length+1 &&
       saved.splits.every((t,i)=>Number.isFinite(t) && t>0 && (!i || t>saved.splits[i-1])) &&
       saved.splits.at(-1)===saved.frames.at(-1)[0])reference=saved;
  }catch{}
  function recordPose(t,x,y,z,rotation){
    if(frames.length>=18000){frames=frames.filter((_,i)=>i%2===0);interval*=2;}
    frames.push([t,x,y,z,rotation.x,rotation.y,rotation.z].map(n=>Math.round(n*1000)/1000));
  }
  function showSplit(t,finish){
    const index=splits.length,stamp=Math.round(t*1000)/1000;
    splits.push(stamp);
    const delta=reference?stamp-reference.splits[index]:null;
    const sign=delta===null?'':Math.abs(delta)<.05?' · level':(' · '+Math.abs(delta).toFixed(1)+' s '+(delta<0?'ahead':'behind'));
    splitText=(finish?'Finish':'Split '+(index+1)+' · '+(index+1)+' km')+' · '+formatTime(stamp)+sign;
  }
  function positionGhost(object){
    if(!reference || !running || finished || elapsed>reference.frames.at(-1)[0]){object.visible=false;return;}
    const poses=reference.frames;
    while(cursor<poses.length-2 && poses[cursor+1][0]<=elapsed)cursor++;
    const a=poses[cursor],b=poses[cursor+1];
    const t=Math.hypot(b[1]-a[1],b[3]-a[3])>55*(b[0]-a[0])+1?0:T.MathUtils.clamp((elapsed-a[0])/(b[0]-a[0]),0,1);
    const angle=i=>a[i]+Math.atan2(Math.sin(b[i]-a[i]),Math.cos(b[i]-a[i]))*t;
    object.visible=true;object.position.set(T.MathUtils.lerp(a[1],b[1],t),T.MathUtils.lerp(a[2],b[2],t),T.MathUtils.lerp(a[3],b[3],t));
    object.rotation.set(angle(4),angle(5),angle(6),'YXZ');
  }
  const formatTime=s=>Math.floor(s/60)+':'+(s%60).toFixed(1).padStart(4,'0');
  function reset(){
    previousX=previousZ=undefined;waterClock.value=0;guideTime.value=0;lastPreview=-Infinity;if(preview)preview.hidden=true;crowdClock=0;flashes.count=0;
    for(const fan of spectators){fan.pos.copy(fan.home);fan.stride=fan.phase;fan.crossed=false;fan.travel=0;fan.engaged=false;fan.flashUntil=fan.shotAt=fan.wave=0;fan.yaw=fan.facing;fan.awake=true;}
    frames=[];splits=[];cursor=0;interval=.12;splitText='';runVehicle='';
    remaining=length;lastCalled=lastHazard=-1;next=10;elapsed=0;running=false;finished=false;}
  reset();
  function spawn(recover=false){
    const i=recover?Math.max(0,next-10):0,p=path[Math.min(i,path.length-1)],dir=tangent(Math.min(i,path.length-1));
    return {x:p.x*10,y:p.z*10,a:Math.atan2(dir.x,-dir.z)};
  }
  function update(x,z,dt,speed=0,announce=null,event=null,carY=stageHeight(x,z)+1,shutter=null,vehicle=null,rotation=null){
    waterClock.value+=dt;guideTime.value+=dt;
    updateCrowd(x,carY,z,dt,Math.abs(speed),event,finished?null:shutter);
    const {index,d}=nearest(x,z);
    if(dt>0 && !finished){
      if(!running && index>=1 && index<=4 && d<6){
        running=true;runVehicle=vehicle;
        if(rotation)recordPose(0,x,carY-1,z,rotation);
      }
      if(running)elapsed+=dt;
      if(running && d<6 && Math.abs(next-index)<=12 && index>=gates[splits.length])showSplit(elapsed,false);
      if(running && d<6 && Math.abs(next-index)<4){if(next===path.length-1){
        const end=path[next],dir=tangent(next);
        if((x-end.x)*dir.x+(z-end.z)*dir.z>=0){
          finished=true;
          if(elapsed<best){best=elapsed;try{localStorage.setItem('driveland.ouninpohja.challengeBest',String(best));}catch{}}
        }
      }else next=Math.min(path.length-1,next+10);}
      if(running && rotation && (finished || elapsed-frames.at(-1)[0]>=interval))recordPose(elapsed,x,carY-1,z,rotation);
      if(finished){
        showSplit(elapsed,true);
        if(runVehicle && splits.length===gates.length+1 && (!reference || splits.at(-1)<reference.splits.at(-1))){
          reference={vehicle:runVehicle,splits,frames};
          try{localStorage.setItem(recordKey,JSON.stringify(reference));}catch{}
        }
      }
    }
    if(finished)remaining=0;
    else if(running && index>=0 && d<7 && Math.abs(next-index)<=12)remaining=Math.max(1,length-index*spacing);
    elevationPreview(index,carY,speed,elapsed,running && !finished && d<9);
    const clock=formatTime(elapsed);
    if(finished)return 'Flying finish · '+clock+' · Best '+formatTime(best);
    if(!running)return 'SS13 Ouninpohja · Drive to start';
    if(index<0 || d>8 || index>next+6)return clock+' · Rejoin the stage';
    const note=turns.find(t=>t.i>=index && t.i<index+37);
    const grade=n=>Math.abs(n.bend)>1.9?3:Math.abs(n.bend)>1.05?2:Math.abs(n.bend)>.55?1:0;
    const lead=Math.max(25,Math.min(110,speed*4.2+10));
    if(announce && dt>0 && speed>1){
      const upcoming=turns.find(n=>n.i>lastCalled && n.i>index && (n.i-index)*spacing<=lead);
      const warning=hazardNotes.find(n=>n.i>lastHazard && n.i>index && (n.i-index)*spacing<=lead+(n.id===10?18:0));
      if(warning && (!upcoming || warning.i<=upcoming.i)){
        if(announce(warning.id))lastHazard=warning.i;
      }else if(upcoming && announce(grade(upcoming)*2+Number(upcoming.bend>0)))lastCalled=upcoming.i;
    }
    const call=note?['Fast','Medium','Tight','Hairpin'][grade(note)]+(note.bend>0?' right':' left')+' in '+Math.round((note.i-index)*spacing/5)*5+' m':'Straight';
    const hazard=landmarks.find(f=>f.index>=index && (f.index-index)*spacing<Math.max(45,speed*3));
    const chicane=chicanes.find(m=>index*spacing>=m-Math.max(85,speed*4) && index*spacing<m+29);
    const warning=chicane?'Brake · Chicane · ':hazard?(hazard.height>0?'Crest':'Dip')+' · ':'';
    return clock+' · '+surfaceAt(index).name+' · '+warning+call;
  }
  function collide(body,radius,hit){
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(const tree of obstacles.get(key(body.x+a*45,body.z+b*45))||[]){
      const dx=body.x-tree.x,dz=body.z-tree.z,d=Math.hypot(dx,dz),overlap=radius+tree.r-d;
      if(overlap<=0 || body.bottom>tree.top)continue;
      const nx=d?dx/d:1,nz=d?dz/d:0,vn=body.vx*nx+body.vz*nz;
      body.x+=nx*overlap;body.z+=nz*overlap;
      if(vn<0){body.vx-=1.1*vn*nx;body.vz-=1.1*vn*nz;hit(tree.x+nx*tree.r,tree.z+nz*tree.r,nx,nz,-vn*.1,tree,false);}
    }
  }
  function roadContact(x,z){
    const {index,d}=nearest(x,z);
    return d<4.7?surfaceAt(index):{grip:.61,moisture:.32};
  }
  return {group,nearest,spawn,reset,update,updateMap,collide,roadContact,positionGhost,get ghostVehicle(){return reference?.vehicle;},get splitText(){return splitText;},get remaining(){return remaining;},get finished(){return finished;}};
}
