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
export function stageHeight(x,z){
  const a=Math.floor(x/grid)*grid,b=Math.floor(z/grid)*grid,u=(x-a)/grid,v=(z-b)/grid;
  const h=rawHeight(a,b),f=rawHeight(a+grid,b+grid);
  return u>v?h*(1-u)+rawHeight(a+grid,b)*(u-v)+f*v:h*(1-v)+rawHeight(a,b+grid)*(v-u)+f*u;
}
const tangent=i=>path[Math.min(path.length-1,i+1)].clone().sub(path[Math.max(0,i-1)]).normalize();
export function createRallyStage(){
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
  function surface(positions,uv,index,texture,tint){
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(index);g.computeVertexNormals();
    const map=new T.TextureLoader().load(texture);map.wrapS=map.wrapT=T.RepeatWrapping;map.colorSpace=T.SRGBColorSpace;
    const mesh=new T.Mesh(g,new T.MeshStandardMaterial({map,color:tint,roughness:1,side:T.DoubleSide}));mesh.receiveShadow=true;group.add(mesh);
  }
  const ground=[],gu=[],gi=[],bounds=new T.Box3().setFromPoints(path);
  const lo=Math.floor(bounds.min.x/grid)-12,hi=Math.ceil(bounds.max.x/grid)+12,cols=hi-lo+1;
  for(let j=Math.floor(bounds.min.z/grid)-12,row=0;j<=Math.ceil(bounds.max.z/grid)+12;j++,row++)for(let i=lo;i<=hi;i++){
    const x=i*grid,z=j*grid,k=ground.length/3;ground.push(x,stageHeight(x,z),z);gu.push(x/9,z/9);
    if(row && i>lo)gi.push(k-cols-1,k,k-cols,k-cols-1,k-1,k);
  }
  surface(ground,gu,gi,'trail_pasture.jpg',0x94a176);
  const road=[],ru=[],ri=[];
  const pose=new T.Object3D(),trees=new T.InstancedMesh(new T.ConeGeometry(1,1,9),new T.MeshStandardMaterial({color:0x476044}),Math.ceil(path.length/3)*6);
  const trunks=new T.InstancedMesh(new T.CylinderGeometry(.18,.29,2.6,7),new T.MeshStandardMaterial({color:0x574533}),Math.ceil(path.length/3)*2);
  const obstacles=new Map();let count=0,trunkCount=0;
  for(let i=0;i<path.length;i++){
    const p=path[i],dir=tangent(i);
    for(const side of [-1,0,1]){
      const x=p.x-dir.z*side*4.6,z=p.z+dir.x*side*4.6;
      road.push(x,stageHeight(x,z)+.075,z);ru.push(side*.7,i*spacing/7);
      const k=road.length/3-1;if(i && side!==-1)ri.push(k-4,k-1,k,k-4,k,k-3);
    }
    if(i%3===0)for(const side of [-1,1]){
      const seed=Math.abs(Math.sin(i*43+side*25)),distance=11+37*seed;
      const x=p.x-dir.z*side*distance,z=p.z+dir.x*side*distance;
      if(nearest(x,z).d<8)continue;
      const cell=key(x,z),tree={x,z,r:.29,top:stageHeight(x,z)+5,kind:'tree'};
      if(!obstacles.has(cell))obstacles.set(cell,[]);obstacles.get(cell).push(tree);
      pose.position.set(x,stageHeight(x,z)+1.3,z);pose.scale.setScalar(1);pose.updateMatrix();trunks.setMatrixAt(trunkCount++,pose.matrix);
      for(let layer=0;layer<3;layer++){const h=5+seed*4;
        pose.position.set(x,stageHeight(x,z)+h*(.33+layer*.22),z);pose.scale.setScalar(1);
        pose.scale.set(h*(.32-layer*.066),h*.68,h*(.32-layer*.066));pose.rotation.y=i;pose.updateMatrix();trees.setMatrixAt(count++,pose.matrix);}
    }
  }
  trunks.count=trunkCount;group.add(trunks);trees.count=count;trees.castShadow=true;group.add(trees);surface(road,ru,ri,'trail_gravel.jpg',0xd8b996);
  for(const i of [0,path.length-1]){
    const p=path[i],dir=tangent(i),bar=new T.Mesh(new T.BoxGeometry(11,.74,.38),new T.MeshStandardMaterial({color:i?0xd95932:0xf0cc61}));
    bar.rotation.y=Math.atan2(dir.x,dir.z);bar.position.set(p.x,stageHeight(p.x,p.z)+4.9,p.z);group.add(bar);
    for(const side of [-1,1]){
      const leg=new T.Mesh(new T.BoxGeometry(.24,5,.24),bar.material);
      leg.position.set(p.x-dir.z*5.3*side,bar.position.y-2.5,p.z+dir.x*5.3*side);group.add(leg);
    }
  }
  let next,elapsed,running,finished;
  function reset(){next=10;elapsed=0;running=false;finished=false;}
  reset();
  function spawn(recover=false){
    const i=recover?Math.max(0,next-10):0,p=path[Math.min(i,path.length-1)],dir=tangent(Math.min(i,path.length-1));
    return {x:p.x*10,y:p.z*10,a:Math.atan2(dir.x,-dir.z)};
  }
  function update(x,z,dt){
    const {index,d}=nearest(x,z);
    if(dt>0 && !finished){
      if(index>=1 && index<=4 && d<6)running=true;
      if(running)elapsed+=dt;
      if(running && d<6 && Math.abs(next-index)<4){if(next===path.length-1){
        const end=path[next],dir=tangent(next);
        if((x-end.x)*dir.x+(z-end.z)*dir.z>=0)finished=true;
      }else next=Math.min(path.length-1,next+10);}
    }
    const clock=Math.floor(elapsed/60)+':'+(elapsed%60).toFixed(1).padStart(4,'0');
    if(finished)return 'Flying finish · '+clock;
    if(!running)return 'SS13 Ouninpohja · Drive to start';
    if(index<0 || d>8 || index>next+6)return clock+' · Rejoin the stage';
    const note=turns.find(t=>t.i>=index && t.i<index+37);
    const call=note?(note.bend>0?'Right ':'Left ')+(Math.abs(note.bend)>1?'tight':'bend')+' in '+Math.round((note.i-index)*spacing/5)*5+' m':'Straight';
    return clock+' · '+call+' · '+((length-index*spacing)/1000).toFixed(1)+' km to finish';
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
  return {group,nearest,spawn,reset,update,collide};
}
