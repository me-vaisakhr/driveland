import * as T from './vendor/three.module.js';

// Static basin footprints have the same boundary in the renderer and at the tires.
export function createPuddles(scene,terrain,water,trail,coast,isPaved){
  const uniforms={fill:{value:0},clock:{value:0},rain:{value:0},sky:{value:new T.Color()}};
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms,
    vertexShader:`attribute float seed;varying vec2 local;varying float phase;
      void main(){local=uv;phase=seed;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float fill,clock,rain;uniform vec3 sky;varying vec2 local;varying float phase;
      void main(){
        float angle=atan(local.y,local.x);
        float rim=1.+.09*sin(3.*angle+phase)+.06*cos(5.*angle-phase);
        float edge=fill*rim-length(local);
        if(edge<=0.)discard;
        vec2 cell=local*4.3+phase;
        float seed=fract(sin(dot(floor(cell),vec2(37.1,79.3)))*4358.5);
        float age=fract(clock*(.65+.42*seed)+seed*19.);
        vec2 centre=.35+.3*vec2(seed,fract(seed*47.));
        float radius=length((fract(cell)-centre)*vec2(1.,1.3));
        float ripple=(1.-smoothstep(.01,.07,abs(radius-age*.32)))*(1.-age)*smoothstep(0.,.18,age);
        vec3 surface=mix(vec3(.055,.058,.044),sky,.38+.14*sin(local.y*3.+phase));
        surface+=vec3(.023)*ripple*rain;
        gl_FragColor=vec4(surface,smoothstep(0.,.065,edge)*(.56+.18*fill));
        #include <colorspace_fragment>
      }`});
  const mesh=new T.Mesh(new T.BufferGeometry(),material);mesh.name='Rain puddles';mesh.renderOrder=2;scene.add(mesh);
  let basins=[],key='',fill=0,job=null,regionKey='',cache=new Map();
  const random=n=>{const v=Math.sin(n*12.9898)*43758.5453;return v-Math.floor(v);};
  function* rebuild(x,z,region){
    const row=Math.floor(z/16),col=Math.floor(x/24);
    const positions=[],uv=[],seeds=[],indices=[],nextBasins=[],nextCache=new Map();
    function basin(cx,cz,rx,rz,seed){
      const id=cx+","+cz;
      if(region==='coast' && cx+rx>coast(cz)-10)return;
      if(Number.isFinite(water(cx,cz,0)))return;
      const slope=Math.hypot(terrain(cx+1,cz)-terrain(cx-1,cz),terrain(cx,cz+1)-terrain(cx,cz-1))*.5;
      if(slope>.25)return;
      const phase=random(seed+94)*6.28,paved=region!=='coast'&&isPaved(cx,cz);
      const lift=paved?.22:.065;
      nextBasins.push({x:cx,z:cz,rx,rz,phase,lift});
      const base=positions.length/3,steps=6;
      let heights=cache.get(id);
      if(!heights){
        heights=[];
        for(let j=0;j<=steps;j++)for(let i=0;i<=steps;i++)heights.push(terrain(cx+rx*(2.4*i/steps-1.2),cz+rz*(2.4*j/steps-1.2)));
      }
      nextCache.set(id,heights);
      for(let j=0;j<=steps;j++)for(let i=0;i<=steps;i++){
        const u=2.4*i/steps-1.2,v=2.4*j/steps-1.2,px=cx+rx*u,pz=cz+rz*v;
        positions.push(px,heights[j*(steps+1)+i]+lift,pz);uv.push(u,v);seeds.push(phase);
        if(i&&j){const b=base+j*(steps+1)+i,a=b-steps-1;indices.push(a-1,b-1,a,a,b-1,b);}
      }
    }
    for(let r=row-6;r<=row+6;r++){
      const seed=r*41+(region==='ridge'?17:4),cz=r*16+random(seed+1)*7;
      const road=region==='coast'?coast(cz)-21:trail(cz);
      basin(road+(random(seed+2)-.5)*3.8,cz,1.45+random(seed+3)*1.5,1.7+2.1*random(seed+4),seed);
      yield;
      for(let c=col-4;c<=col+4;c++){
        const n=seed+c*113,px=(c+random(n+11))*24;
        if(random(n+16)<.52||Math.abs(px-road)<5)continue;
        basin(px,cz+random(n+9)*6,1.1+random(n+21)*1.5,1.6+random(n+32)*2,n);yield;
      }
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('seed',new T.Float32BufferAttribute(seeds,1));
    g.setIndex(indices);mesh.geometry.dispose();mesh.geometry=g;basins=nextBasins;cache=nextCache;
  }
  function update(dt,time,x,z,region,weather){
    const target=T.MathUtils.smoothstep(weather.rain,.025,.82);
    fill=T.MathUtils.damp(fill,target,target>fill?.15:.04+.025*weather.daylight,dt);
    mesh.visible=fill>.13;uniforms.fill.value=fill;uniforms.clock.value=time;
    uniforms.sky.value.copy(scene.background);uniforms.rain.value=weather.rain;
    if(region!==regionKey){regionKey=region;key='';job=null;cache.clear();basins=[];mesh.geometry.dispose();mesh.geometry=new T.BufferGeometry();}
    if(fill<=.02 && target<=.02)return;
    const next=region+'/'+Math.floor(z/16)+'/'+Math.floor(x/24);
    if(next!==key){job=rebuild(x,z,region);key=next;}
    if(job){
      const until=performance.now()+.8;
      for(let i=0;i<5 && performance.now()<until;i++)if(job.next().done){job=null;break;}
    }
  }
  function at(x,z){
    if(!mesh.visible)return null;
    for(const b of basins){
      const u=(x-b.x)/b.rx,v=(z-b.z)/b.rz;
      if(Math.abs(u)>1.16*fill || Math.abs(v)>1.16*fill)continue;
      const a=Math.atan2(v,u),rim=1+.09*Math.sin(3*a+b.phase)+.06*Math.cos(5*a-b.phase);
      const depth=(fill*rim-Math.hypot(u,v))*.085;
      if(depth>.002)return {depth,y:terrain(x,z)+b.lift};
    }
    return null;
  }
  mesh.visible=false;return {update,at};
}
