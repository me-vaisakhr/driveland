import * as T from './vendor/three.module.js';

const rubber = new T.MeshStandardMaterial({roughness:.42,vertexColors:true});
function ballMesh(){
  const geo=new T.SphereGeometry(.66,36,20), uv=geo.attributes.uv, colors=[];
  const palette=[0xf15d38,0xffedbf,0x378b9c,0xffcf55,0xfff6dd,0xcb4938].map(c=>new T.Color(c));
  for(let i=0;i<uv.count;i++){
    const c=palette[(Math.floor(uv.getX(i)*6)+6)%6];colors.push(c.r,c.g,c.b);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const mesh=new T.Mesh(geo,rubber);mesh.castShadow=true;return mesh;
}
function dolphin(){
  const group=new T.Group(), body=new T.MeshStandardMaterial({color:0x486773,roughness:.25});
  const belly=new T.MeshStandardMaterial({color:0xadc2be,roughness:.38});
  function oval(x,y,z,w,h,d,mat=body){
    const m=new T.Mesh(new T.SphereGeometry(1,18,12),mat);
    m.position.set(x,y,z);m.scale.set(w,h,d);group.add(m);return m;
  }
  oval(0,0,0,.42,.43,1.35);oval(0,-.15,-.17,.37,.28,1.02,belly);
  oval(0,.045,-1.32,.15,.115,.43);oval(0,-.02,1.23,.19,.18,.68);
  function fin(vertices){
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geo.computeVertexNormals();
    const mat=body.clone();mat.side=T.DoubleSide;group.add(new T.Mesh(geo,mat));
  }
  fin([0,.33,-.16,0,.91,.33,0,.29,.48]);
  for(const s of [-1,1]){
    fin([s*.25,-.08,-.52,s*.82,-.32,.12,s*.31,-.12,.03]);
    fin([0,.03,1.39,s*.64,.07,1.91,0,.04,1.81]);
    oval(s*.25,.11,-.93,.033,.032,.047,new T.MeshStandardMaterial({color:0x152024}));
  }
  return group;
}
export function beachObjects(scene,coast,ground,water,collide=()=>{},onBallHit=()=>{}){
  const starts=[[2.5,-6],[-8,6],[12,-18]],balls=starts.map(([x,z])=>{
    const mesh=ballMesh();scene.add(mesh);mesh.position.set(x,ground(x,z)+.66,z);
    return {mesh,v:new T.Vector3()};
  });
  const pod=Array.from({length:3},(_,i)=>{
    const mesh=dolphin();scene.add(mesh);return {mesh,z:-18+i*6,lane:36+i*3.4,phase:i*.68};
  });
  function update(dt,time,car){
    const x=car.x/10,z=car.y/10,cos=Math.cos(car.a),sin=Math.sin(car.a);
    for(const {mesh,v} of balls){
      const p=mesh.position,dx=p.x-x,dz=p.z-z;
      const lx=dx*cos+dz*sin,lz=-dx*sin+dz*cos;
      const nx=lx-T.MathUtils.clamp(lx,-1.28,1.28),nz=lz-T.MathUtils.clamp(lz,-2.7,2.7);
      const dist=Math.hypot(nx,nz);
      if(dist<.66 && p.y<2.9 && dist>.0001){
        const wx=(nx*cos-nz*sin)/dist,wz=(nx*sin+nz*cos)/dist;
        p.x+=wx*(.66-dist);p.z+=wz*(.66-dist);
        const hit=Math.max(0,(car.vx*.1-v.x)*wx+(car.vy*.1-v.z)*wz);
        if(hit>1)onBallHit(hit/9,Math.hypot(dx,dz));
        v.x+=wx*hit*1.33;v.z+=wz*hit*1.33;v.y+=Math.min(4,hit*.21);
      }
      const bottom=ground(p.x,p.z)+.66, surface=water(p.x,p.z,time);
      const immersed=Math.max(0,surface+.66-p.y);
      v.y+=dt*(-9.81+Math.min(24,immersed*36)-immersed*v.y*4);
      v.x*=Math.exp(-dt*(immersed*.72+(p.y<bottom+.03?.92:.02)));
      v.z*=Math.exp(-dt*(immersed*.72+(p.y<bottom+.03?.92:.02)));
      p.addScaledVector(v,dt);if(p.y<bottom){if(v.y< -1.6 && immersed<.07)onBallHit(-v.y/10,Math.hypot(dx,dz));p.y=bottom;v.y=Math.abs(v.y)*.52;if(v.y<.27)v.y=0}
      const contact=p.y<=bottom+.015;
      if(contact){
        mesh.rotation.x+=v.z*dt/.66;mesh.rotation.z-=v.x*dt/.66;
      }
      if(Number.isFinite(surface) && immersed>0){
        // The swash carries even a grounded ball. Near shore, use the local
        // speed of the advancing wave front, then blend into orbital motion.
        const phase=time*.83+p.z*.076+.65*Math.sin(p.z*.21);
        const pulse=.5+.5*Math.sin(phase);
        const frontVelocity=-5.312*pulse*Math.cos(phase)+.2016*Math.cos(p.z*1.7+time*.72);
        const offshore=Math.min(1,Math.max(0,(p.x-coast(p.z))/14));
        const orbit=Math.cos(time*1.15-p.x*.28+p.z*.09);
        const front=coast(p.z)+1.1-6.4*pulse*pulse+.28*Math.sin(p.z*1.7+time*.72);
        // Backwash is strongest in the thin sheet just behind the foam.
        // Attenuate shoreward transport as the water runs out of depth.
        const sheet=Math.max(0,p.x-front);
        const runup=frontVelocity<0 ? frontVelocity*Math.min(1,sheet/3) : frontVelocity*1.3;
        const flowX=(1-offshore)*(runup+.28*orbit)+offshore*(2.35*orbit-.12);
        const flowZ=.38+.65*Math.sin(phase*.9+p.x*.18);
        const coupling=1-Math.exp(-dt*(contact?6.4:7.2)*Math.min(1,immersed/.07));
        v.x+=(flowX-v.x)*coupling;v.z+=(flowZ-v.z)*coupling;
        if(!contact){
          const bob=surface+.39+.19*Math.sin(time*1.15-p.x*.28+p.z*.09);
          v.y+=dt*9*(bob-p.y);
          mesh.rotation.x=T.MathUtils.damp(mesh.rotation.x,.13*orbit,3,dt);
          mesh.rotation.z=T.MathUtils.damp(mesh.rotation.z,.11*Math.sin(phase),3,dt);
        }
      }
      const body={x:p.x,z:p.z,vx:v.x,vz:v.z};collide(body,.66);
      p.x=body.x;p.z=body.z;v.x=body.vx;v.z=body.vz;
    }
    for(const [i,d] of pod.entries()){
      const near=Math.hypot(d.mesh.position.x-x,d.z-z)<11;
      d.z-=dt*(near?4.8:1.6);if(Math.abs(d.z-z)>52)d.z=z+36+i*4;
      d.phase+=dt*(near?1.7:.92);
      const px=coast(d.z)+d.lane+2*Math.sin(d.phase*.4);
      d.mesh.position.set(px,water(px,d.z,time)-.47+.9*Math.sin(d.phase)-(near?.8:0),d.z);
      d.mesh.rotation.set(.34*Math.cos(d.phase),-.2*Math.cos(d.phase*.4),.06*Math.sin(d.phase*.6));
    }
  }
  function reset(){balls.forEach(({mesh,v},i)=>{const [x,z]=starts[i];mesh.position.set(x,ground(x,z)+.66,z);v.set(0,0,0)})}
  return {update,reset,balls,pod};
}
