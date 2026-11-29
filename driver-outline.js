import * as T from './vendor/three.module.js';

// Fit a small set of support points to each vehicle once, including its wheels.
export function createDriverOutline(scene){
  const fits=new WeakMap(),projected=[],hull=[],matrix=new T.Matrix4();
  const geometry=new T.BufferGeometry(),positions=new Float32Array(256*3);
  geometry.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));
  const material=new T.ShaderMaterial({transparent:true,depthFunc:T.GreaterDepth,depthWrite:false,
    uniforms:{size:{value:2}},
    vertexShader:'uniform float size;void main(){gl_Position=vec4(position,1.);gl_PointSize=size;}',
    fragmentShader:`void main(){float r=length(gl_PointCoord-.5)*2.;if(r>=1.)discard;
      gl_FragColor=vec4(mix(vec3(1.,.92,.71),vec3(.18,.17,.12),smoothstep(.44,.88,r)),.84*(1.-smoothstep(.78,1.,r)));}`});
  const dots=new T.Points(geometry,material);dots.name='Occluded driver outline';dots.renderOrder=20;
  dots.frustumCulled=false;dots.visible=false;scene.add(dots);
  function fit(group){
    group.updateWorldMatrix(true,true);
    const inverse=group.matrixWorld.clone().invert(),p=new T.Vector3(),dirs=[];
    for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){
      if(x||y||z)dirs.push({n:new T.Vector3(x,y,z),best:-Infinity,p:new T.Vector3()});
    }
    group.traverse(part=>{
      if(!part.isMesh || !part.visible || part.material.transparent)return;
      matrix.multiplyMatrices(inverse,part.matrixWorld);
      const a=part.geometry.attributes.position;
      for(let i=0;i<a.count;i+=Math.max(1,Math.floor(a.count/1800))){
        p.fromBufferAttribute(a,i).applyMatrix4(matrix);
        for(const d of dirs){const score=p.dot(d.n);if(score>d.best){d.best=score;d.p.copy(p);}}
      }
    });
    const points=dirs.filter(d=>Number.isFinite(d.best)).map(d=>d.p);
    fits.set(group,points);return points;
  }
  const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  return function update(group,camera,enabled,width,height,pixelRatio){
    dots.visible=enabled;if(!enabled)return;
    const sources=fits.get(group)??fit(group);
    camera.updateMatrixWorld();group.updateWorldMatrix(true,false);
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(group.matrixWorld);
    let near=1;
    for(let i=0;i<sources.length;i++){
      const p=projected[i]??=new T.Vector3();p.copy(sources[i]).applyMatrix4(matrix);
      near=Math.min(near,p.z);
    }
    projected.length=sources.length;projected.sort((a,b)=>a.x-b.x||a.y-b.y);hull.length=0;
    function append(p,min){while(hull.length>=min && cross(hull.at(-2),hull.at(-1),p)<=0)hull.pop();hull.push(p);}
    for(const p of projected)append(p,2);
    const min=hull.length+1;for(let i=projected.length-2;i>=0;i--)append(projected[i],min);
    let count=0,offset=0;
    for(let i=1;i<hull.length;i++){
      const a=hull[i-1],b=hull[i],length=Math.hypot((b.x-a.x)*width/2,(b.y-a.y)*height/2);
      if(length<.001)continue;
      for(;offset<length && count<256;offset+=4.2){
        const t=offset/length,k=count++*3;
        positions[k]=a.x+(b.x-a.x)*t;positions[k+1]=a.y+(b.y-a.y)*t;
        // Test just ahead of the nearest bodywork so the car cannot outline itself.
        positions[k+2]=near-.001;
      }
      offset-=length;
    }
    geometry.setDrawRange(0,count);geometry.attributes.position.needsUpdate=true;
    material.uniforms.size.value=2.5*pixelRatio;
  };
}
