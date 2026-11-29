import * as T from './vendor/three.module.js';

// Batch the furniture and foliage so each material uses a single draw call.
export function furnishBeach(scene, coast, ground) {
  const trunk=new T.CylinderGeometry(.19,.26,1,9), plank=new T.BoxGeometry(1,1,1);
  const leaf=new T.BufferGeometry();
  leaf.setAttribute('position',new T.Float32BufferAttribute([0,0,0,-.07,.09,.42,0,-.16,1,0,0,0,0,-.16,1,.07,.09,.42],3));
  leaf.computeVertexNormals();
  const batches=new Map(), obstacles=[], pose=new T.Object3D();
  const broken=new Set(),falling=new Set();
  let owner=null;
  function prop(kind,x,y,z,strength){
    owner={kind,x,y,z,strength,parts:[],fallen:false};
    return owner;
  }
  function place(geo,color,x,y,z,w,h,d,rx=0,ry=0,rz=0){
    if(!batches.has(geo))batches.set(geo,[]);
    pose.position.set(x,y,z);pose.rotation.set(rx,ry,rz,'YXZ');pose.scale.set(w,h,d);
    pose.updateMatrix();batches.get(geo).push([pose.matrix.clone(),new T.Color(color),owner]);
  }
  for(let n=-22;n<=22;n++){
    const z=n*32+5*Math.sin(n*7);
    const palmX=coast(z)-33+5*Math.cos(n*2);
    const x=z< -67 && z> -240?Math.min(-25,palmX):palmX,y=ground(x,z);
    const palm=prop('palm',x,y,z,13);
    obstacles.push({x,z,r:.28,owner:palm,height:6});
    for(let j=0;j<8;j++)place(trunk,j%2?0x89704f:0x9a8464,x+j*j*.009,y+j*.72+.36,z,1-j*.045,.75,1-j*.045,0,0,-.02*j);
    for(let k=0;k<12;k++){
      const a=k*2.4+n, length=3.6+.7*Math.sin(k*8+n);
      for(let j=0;j<13;j++){
        const u=j/13,xx=x+.52+Math.sin(a)*length*u,zz=z+Math.cos(a)*length*u;
        const yy=y+5.8+1.05*Math.sin(u*Math.PI)-u*u*.89;
        for(const side of [-1,1])place(leaf,k%3?0x697d37:0x8b9347,xx,yy,zz,1.2,1, .22+.78*Math.sin(Math.PI*(u+.04)),.18+u*.6,a+side*(1.17-.42*u));
      }
    }
    owner=null;
    if(n%2)continue;
    const bx=x+4,bz=z-1,by=ground(bx,bz);
    const bench=prop('bench',bx,by,bz,6);
    for(const side of [-1,1])for(const leg of [-1,1])place(plank,0x3d493e,bx+side*.95,by+.29,bz+leg*.24,.09,.58,.09);
    for(let j=0;j<4;j++)place(plank,0xbd8f5e,bx,by+.59,bz-.25+j*.17,2.35,.08,.14);
    for(const side of [-1,1])place(plank,0x465047,bx+side*.95,by+.87,bz+.3,.09,.64,.08);
    for(let j=0;j<3;j++)place(plank,0xb38352,bx,by+.81+j*.17,bz+.33,2.35,.14,.065);
    for(const offset of [-.82,0,.82])obstacles.push({x:bx+offset,z:bz,r:.48,owner:bench,height:1.3});
    owner=null;
  }
  const rock=new T.IcosahedronGeometry(1,0);
  const shrub=new T.IcosahedronGeometry(1,1);
  // A triangle from the crown to two points on the rim makes one fabric panel.
  const panel=new T.BufferGeometry();
  panel.setAttribute('position',new T.Float32BufferAttribute(
    [0,.58,0,0,0,1.7,1.7*Math.sin(Math.PI/4),0,1.7*Math.cos(Math.PI/4)],3));
  panel.computeVertexNormals();
  const surface=new T.MeshStandardMaterial({roughness:.89,side:T.DoubleSide});
  function flush(){
    for(const [geometry,items] of batches){
      const mesh=new T.InstancedMesh(geometry,surface,items.length);
      items.forEach(([matrix,color,parent],i)=>{
        mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color);
        if(parent)parent.parts.push({mesh,i,matrix});
      });
      mesh.castShadow=mesh.receiveShadow=true;mesh.computeBoundingSphere();scene.add(mesh);
    }
    batches.clear();
  }
  flush();
  function cluster(x,z,rand,picnic){
    const y=ground(x,z);
    if(picnic){
      const parasol=prop('parasol',x,y,z,3.5);
      place(trunk,0xa1875b,x,y+1.2,z,.43,2.4,.43);
      const stripe=rand()<.5?0x527f79:0xbd6547;
      for(let i=0;i<8;i++)place(panel,i%2?0xf0dcb2:stripe,x,y+2.24,z,1,1,1,0,i*Math.PI/4,0);
      obstacles.push({x,z,r:.22,owner:parasol,height:2.8});
      owner=null;
      const tx=x+1.4,tz=z+.8;
      place(plank,stripe,tx,ground(tx,tz)+.06,tz,.9,.04,1.85,0,.26);
      return;
    }
    const stone=rand()<.36;
    const count=4+Math.floor(rand()*6);
    for(let j=0;j<count;j++){
      const a=rand()*2*Math.PI,r=rand()*4.2,px=x+Math.cos(a)*r,pz=z+Math.sin(a)*r;
      const h=.26+rand()*(stone?.86:.67),py=ground(px,pz);
      if(stone){
        place(rock,rand()<.5?0xab9674:0x8c8171,px,py+.25*h,pz,1.4*h,h,1.1*h,.15,a,.1);
        if(h>.55)obstacles.push({x:px,z:pz,r:h});
      }else{
        const tint=rand()<.5?0x817c44:0x696f3e;
        for(let k=0;k<3;k++)place(shrub,tint,px+.42*Math.cos(a+k*2.1),py+h*.36,pz+.42*Math.sin(a+k*2.1),h,h*.72,h*.9,.15,a+k,.12);
      }
    }
  }
  // Seed patches across the playable dry beach. Batch locally for camera culling.
  for(let tile=-15;tile<15;tile++){
    for(let block=0;block<5;block++){
      let seed=((tile+16)*7919+block*104729)>>>0;
      const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
      for(let row=0;row<4;row++)for(let lane=0;lane<3;lane++){
        const z=tile*120+(row+.2+.6*rand())*30;
        const inland=14+(block*3+lane)*43+(rand()-.5)*17;
        const x=coast(z)-inland;
        if(x< -644 || (z> -245 && z<50 && x> -34 && x<8))continue;
        cluster(x,z,rand,block===0 && lane<2 && rand()<.12);
      }
      flush();
    }
  }
  const grid=new Map(),cell=16;
  for(const o of obstacles){
    const key=Math.floor(o.x/cell)+','+Math.floor(o.z/cell);
    if(!grid.has(key))grid.set(key,[]);
    grid.get(key).push(o);
  }
  const rotation=new T.Matrix4(),transform=new T.Matrix4(),result=new T.Matrix4(),axis=new T.Vector3();
  function update(dt){
    for(const p of falling){
      p.age+=dt;
      const f=Math.min(1,p.age/p.duration);
      const angle=Math.PI*.49*Math.min(1,f*.28+f*f*.72);
      axis.set(p.dz,0,-p.dx);
      rotation.makeRotationAxis(axis,angle);
      transform.makeTranslation(p.x,p.y,p.z).multiply(rotation)
        .multiply(result.makeTranslation(-p.x,-p.y,-p.z));
      for(const part of p.parts){
        result.multiplyMatrices(transform,part.matrix);
        if(p.kind==='bench'){
          const j=part.i%5;
          result.elements[12]+=(j-2)*.17*f;result.elements[14]+=(2-j)*.12*f;
          result.elements[13]=Math.max(p.y+.07,result.elements[13]-.36*f);
        }
        part.mesh.setMatrixAt(part.i,result);part.mesh.instanceMatrix.needsUpdate=true;
      }
      if(f===1){
        falling.delete(p);
        // The fallen trunk still blocks the beach at ground level.
        const length=p.kind==='palm'?5.4:p.kind==='parasol'?2.1:1;
        p.debris=[];
        for(let t=.4;t<=length;t+=.55){
          const x=p.x+t*p.dx,z=p.z+t*p.dz,key=Math.floor(x/cell)+','+Math.floor(z/cell);
          if(!grid.has(key))grid.set(key,[]);
          const piece={x,z,r:.27,height:.48};
          grid.get(key).push(piece);p.debris.push([key,piece]);
        }
      }
    }
  }
  function reset(){
    for(const p of broken){
      for(const part of p.parts){part.mesh.setMatrixAt(part.i,part.matrix);part.mesh.instanceMatrix.needsUpdate=true;}
      for(const [key,piece] of p.debris||[]){const list=grid.get(key);list.splice(list.indexOf(piece),1);}
      p.debris=[];p.fallen=false;
    }
    broken.clear();falling.clear();
  }
  function collide(body,radius,onHit){

    const gx=Math.floor(body.x/cell),gz=Math.floor(body.z/cell);
    for(let i=gx-1;i<=gx+1;i++)for(let j=gz-1;j<=gz+1;j++){
      const nearby=grid.get(i+','+j);
      if(!nearby)continue;
      for(const o of nearby){
        if(o.owner?.fallen || (body.bottom!==undefined && body.bottom>ground(o.x,o.z)+(o.height??o.r*1.5)))continue;
        const dx=body.x-o.x,dz=body.z-o.z,dist=Math.hypot(dx,dz),reach=o.r+radius;
        if(dist>=reach||dist<.00001)continue;
        const nx=dx/dist,nz=dz/dist;body.x+=nx*(reach-dist);body.z+=nz*(reach-dist);
        const inward=Math.min(0,body.vx*nx+body.vz*nz);
        const speed=-inward*.1;
        const breaks=onHit && o.owner && speed>=o.owner.strength;
        const loss=breaks ? (o.owner.strength+.32*(speed-o.owner.strength))/speed : 1.15;
        if(onHit && speed>1)onHit(o.x+nx*o.r,o.z+nz*o.r,nx,nz,breaks ? speed*loss : speed,o.owner||o,!!breaks);
        if(breaks){
          const p=o.owner;
          Object.assign(p,{fallen:true,dx:-nx,dz:-nz,age:0,duration:p.kind==='palm'?.87:.45});
          broken.add(p);falling.add(p);
        }
        body.vx-=inward*nx*loss;body.vz-=inward*nz*loss;
      }
    }
  }
  return {collide,update,reset};
}
