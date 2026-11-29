import * as T from './vendor/three.module.js';

export function bonnetSmoke(scene,ground,water){
  const capacity=160,puffs=[],origin=new T.Vector3();
  const geometry=new T.BufferGeometry();
  const positions=new T.Float32BufferAttribute(new Float32Array(capacity*3),3);
  const shape=new T.Float32BufferAttribute(new Float32Array(capacity*3),3);
  geometry.setAttribute('position',positions);geometry.setAttribute('shape',shape);
  geometry.setDrawRange(0,0);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{pixels:{value:1}},
    vertexShader:`attribute vec3 shape;uniform float pixels;varying vec2 puff;
      void main(){puff=shape.yz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=max(1.,shape.x*pixels);}`,
    fragmentShader:`varying vec2 puff;
      void main(){vec2 p=2.*gl_PointCoord-1.;float a=atan(p.y,p.x);
        float r=length(p)+.055*sin(3.*a+puff.y)+.035*sin(5.*a-puff.y);
        float density=1.-smoothstep(.18,1.,r);
        vec3 soot=mix(vec3(.19,.20,.20),vec3(.52,.53,.51),smoothstep(-.65,.85,p.y));
        gl_FragColor=vec4(soot,puff.x*density*density);}`
  });
  const cloud=new T.Points(geometry,material);cloud.frustumCulled=false;cloud.visible=false;scene.add(cloud);
  let remainder=0;
  function update(dt,time,damage,body,car,pixels){
    if(!damage && !puffs.length){remainder=0;cloud.visible=false;return;}
    origin.set(.24,1.52,-1.63);body.localToWorld(origin);
    if(damage && origin.y>water(origin.x,origin.z,time)){
      remainder+=dt*24*damage;
      while(remainder>=1){
        remainder--;
        puffs.push({x:origin.x+(Math.random()-.5)*.28,y:Math.max(origin.y,ground(origin.x,origin.z)+.14),z:origin.z,
          vx:car.vx*.1,vy:1.1+.7*damage,vz:car.vy*.1,age:0,life:3+Math.random()*2,
          seed:Math.random()*6.28,heat:.9+damage*.6});
      }
    }else remainder=0;
    for(let i=puffs.length-1;i>=0;i--){
      const p=puffs[i];p.age+=dt;
      if(p.age>=p.life){puffs.splice(i,1);continue;}
      const drag=1-Math.exp(-1.45*dt),eddy=p.seed+p.age*1.7;
      p.vx+=(-.82+.36*Math.sin(time*.65+p.z*.15)+.25*Math.sin(eddy)-p.vx)*drag;
      p.vz+=(.27+.32*Math.cos(eddy)-p.vz)*drag;
      p.vy+=(1.7*p.heat*Math.exp(-.85*p.age)-.56*p.vy)*dt;
      p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;
      p.y=Math.max(p.y,ground(p.x,p.z)+.12);
    }
    for(let i=0;i<puffs.length;i++){
      const p=puffs[i],f=p.age/p.life;
      positions.setXYZ(i,p.x,p.y,p.z);
      shape.setXYZ(i,.32+p.age*.85,Math.min(1,p.age*7)*(1-f)**1.5*.58,p.seed+p.age*.34);
    }
    cloud.visible=puffs.length>0;geometry.setDrawRange(0,puffs.length);
    material.uniforms.pixels.value=pixels;positions.needsUpdate=shape.needsUpdate=true;
  }
  return {update,clear(){puffs.length=0;remainder=0;geometry.setDrawRange(0,0);cloud.visible=false;}};
}
