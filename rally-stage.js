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
export function stageHeight(x,z){
  let y=baseHeight(x,z);
  for(const {p,dir,half,height} of relief.get(reliefKey(x,z))||[]){
    const dx=x-p.x,dz=z-p.z,u=(dx*dir.x+dz*dir.z)/half,v=(dz*dir.x-dx*dir.z)/15;
    if(Math.abs(u)<1 && Math.abs(v)<1)y+=height*(1+Math.cos(Math.PI*u))*.5*(1-v*v)**2;
  }
  return y;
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
      const shade=tone[j]*(.95+.05*random(i+j));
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
      if(random(salt+1)>(patch>.7?.23:.81))continue;
      const dist=7+random(salt+2)**1.4*34,x=p.x-dir.z*side*dist,z=p.z+dir.x*side*dist;
      if(nearest(x,z).d<6.4)continue;
      const scale=.85+.72*random(salt+5);
      plant(random(salt+4)<.48+patch*.25?'pine':'birch',x,z,scale,scale*1.17,salt);
      const cell=key(x,z),tree={x,z,r:.29*scale,top:stageHeight(x,z)+6*scale,kind:'tree'};
      if(!obstacles.has(cell))obstacles.set(cell,[]);obstacles.get(cell).push(tree);
    }
  }
  for(const {type,poses} of batches.values())for(const [geometry,material] of types[type]){
    const mesh=new T.InstancedMesh(geometry,material,poses.length);poses.forEach((m,i)=>mesh.setMatrixAt(i,m));
    mesh.castShadow=type==='pine'||type==='birch';mesh.receiveShadow=true;group.add(mesh);
  }
  surface(road,ru,ri,'trail_gravel.jpg',0xf1d6b3,shades);
  // Marshalled viewing areas face the road, with cameras and fans behind tape.
  const parts=new Map(),cylinder=new T.CylinderGeometry(1,1,1,7),ball=new T.SphereGeometry(1,8,6),box=new T.BoxGeometry();
  const person=new T.Object3D(),up=new T.Vector3(0,1,0);
  function piece(geometry,x,y,z,w,h,d,color,rot=0){
    pose.position.set(x,y,z);pose.rotation.set(rot,0,0);pose.scale.set(w,h,d);pose.updateMatrix();
    if(!parts.has(geometry))parts.set(geometry,[]);
    parts.get(geometry).push([new T.Matrix4().multiplyMatrices(person.matrix,pose.matrix),color]);
  }
  function arm(a,b,color){
    const delta=b.clone().sub(a);pose.position.copy(a).lerp(b,.5);pose.quaternion.setFromUnitVectors(up,delta.clone().normalize());
    pose.scale.set(.068,delta.length(),.068);pose.updateMatrix();
    parts.get(cylinder).push([new T.Matrix4().multiplyMatrices(person.matrix,pose.matrix),color]);
  }
  for(const [site,metres] of [20,172,465,887,1240,1690,2180,2850,3450,4260,4960,length-14].entries()){
    const i=Math.round(metres/spacing),p=path[i],dir=tangent(i),side=site%2?1:-1;
    const facing=Math.atan2(dir.z*side,-dir.x*side);
    const place=(across,along)=>{
      const x=p.x-dir.z*across*side+dir.x*along,z=p.z+dir.x*across*side+dir.z*along;
      person.position.set(x,stageHeight(x,z),z);person.rotation.y=facing;person.updateMatrix();
    };
    for(let j=0;j<9;j++){
      place(8.7+random(i+j)*2.8,(j-4)*1.45+random(j+i));
      const skin=[0xc69268,0x936647,0xe2b397][j%3],coat=[0xad4030,0x344c69,0xb5a43e,0x486747,0xc6b899][(site+j)%5];
      const h=.9+.17*random(i-j);person.scale.setScalar(h);person.updateMatrix();
      for(const side of [-1,1])piece(cylinder,.115*side,.48,0,.099,.89,.096,0x313739);
      piece(ball,0,1.19,0,.265,.40,.19,coat);piece(ball,0,1.73,0,.15,.19,.145,skin);
      const photo=j%4===0;
      for(const hand of [-1,1]){
        const shoulder=new T.Vector3(.2*hand,1.41,0),elbow=new T.Vector3(.36*hand,photo?1.30:1.46,.11);
        arm(shoulder,elbow,coat);
        arm(elbow,new T.Vector3((photo?.105:.45)*hand,photo?1.63:1.77+.1*random(j),photo?.24:.08),skin);
      }
      if(photo){piece(box,0,1.64,.24,.26,.17,.12,0x292d2b);piece(cylinder,0,1.63,.42,.073,.30,.073,0x434644,Math.PI/2);}
      person.scale.setScalar(1);
    }
    for(const offset of [-8,0,8]){place(7.4,offset);piece(cylinder,0,.58,0,.065,1.16,.065,0x886946);}
    for(let j=0;j<16;j++){place(7.4,j-7.5);piece(box,0,1,0,1.03,.085,.045,j%2?0xf1ece0:0xcb472a);}
  }
  const chicanes=[340,1350,3150,5040];
  for(const entry of chicanes)for(let row=0;row<3;row++){
    const i=Math.round((entry+row*14)/spacing),p=path[i],dir=tangent(i),side=row%2?1:-1;
    for(let j=0;j<3;j++){
      const off=side*(.42+j*1.34),x=p.x-dir.z*off,z=p.z+dir.x*off,y=stageHeight(x,z);
      person.position.set(x,y,z);person.rotation.y=Math.atan2(dir.x,dir.z);person.updateMatrix();
      piece(cylinder,0,.65,0,.80,1.30,.80,0xb69253);piece(cylinder,0,.83,0,.815,.13,.815,0xc95536);
      const cell=key(x,z);if(!obstacles.has(cell))obstacles.set(cell,[]);
      obstacles.get(cell).push({x,z,r:.79,top:y+1.30,kind:'bale'});
    }
  }
  for(const [geometry,instances] of parts){
    const mesh=new T.InstancedMesh(geometry,new T.MeshLambertMaterial(),instances.length);
    instances.forEach(([matrix,color],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,new T.Color(color));});
    mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
  }
  for(const i of [0,path.length-1]){
    const p=path[i],dir=tangent(i),bar=new T.Mesh(new T.BoxGeometry(11,.74,.38),new T.MeshStandardMaterial({color:i?0xd95932:0xf0cc61}));
    bar.rotation.y=Math.atan2(dir.x,dir.z);bar.position.set(p.x,stageHeight(p.x,p.z)+4.9,p.z);group.add(bar);
    for(const side of [-1,1]){
      const leg=new T.Mesh(new T.BoxGeometry(.24,5,.24),bar.material);
      leg.position.set(p.x-dir.z*5.3*side,bar.position.y-2.5,p.z+dir.x*5.3*side);group.add(leg);
    }
  }
  const hazardNotes=landmarks.map(f=>({i:f.index,id:f.height>0?8:9})).concat(chicanes.map(m=>({i:Math.round(m/spacing),id:10}))).sort((a,b)=>a.i-b.i);
  let next,elapsed,running,finished,lastCalled,lastHazard,best=Infinity;
  try{best=Number(localStorage.getItem('driveland.ouninpohja.challengeBest'))||Infinity;}catch{}
  const formatTime=s=>Math.floor(s/60)+':'+(s%60).toFixed(1).padStart(4,'0');
  function reset(){lastCalled=lastHazard=-1;next=10;elapsed=0;running=false;finished=false;}
  reset();
  function spawn(recover=false){
    const i=recover?Math.max(0,next-10):0,p=path[Math.min(i,path.length-1)],dir=tangent(Math.min(i,path.length-1));
    return {x:p.x*10,y:p.z*10,a:Math.atan2(dir.x,-dir.z)};
  }
  function update(x,z,dt,speed=0,announce=null){
    const {index,d}=nearest(x,z);
    if(dt>0 && !finished){
      if(index>=1 && index<=4 && d<6)running=true;
      if(running)elapsed+=dt;
      if(running && d<6 && Math.abs(next-index)<4){if(next===path.length-1){
        const end=path[next],dir=tangent(next);
        if((x-end.x)*dir.x+(z-end.z)*dir.z>=0){
          finished=true;
          if(elapsed<best){best=elapsed;try{localStorage.setItem('driveland.ouninpohja.challengeBest',String(best));}catch{}}
        }
      }else next=Math.min(path.length-1,next+10);}
    }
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
    return clock+' · '+surfaceAt(index).name+' · '+warning+call+' · '+((length-index*spacing)/1000).toFixed(1)+' km to finish';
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
  return {group,nearest,spawn,reset,update,collide,roadContact};
}
