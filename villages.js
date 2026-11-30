import * as T from './vendor/three.module.js';
import {detailedTraffic} from './detailed-traffic.js';

// Pixel lettering is projected onto the patrol car doors, following dents in the panels.
const letters=['111101101111100100100','111101101101101101111','100100100100100100111',
  '111010010010010010111','111100100100100100111','111100100110100100111'];
const word=new Uint8Array(24*7);
letters.forEach((glyph,i)=>{
  for(let y=0;y<7;y++)for(let x=0;x<3;x++)word[(6-y)*24+i*4+x]=glyph[y*3+x]==='1'?255:0;
});
const badge=new T.DataTexture(word,24,7,T.RedFormat);badge.needsUpdate=true;
function trafficFinish(condition,police){
  const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:1,side:T.DoubleSide});
  paint.customProgramCacheKey=()=>police?"patrol":"traffic";
  paint.onBeforeCompile=shader=>{
    if(police)shader.uniforms.lettering={value:badge};
    shader.uniforms.roadCondition={value:condition};
    shader.vertexShader='attribute float surfaceRoughness; varying float sourceRoughness; varying vec3 panel;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nsourceRoughness=surfaceRoughness;panel=position;');
    const livery=police?`if(diffuseColor.r>.86 && diffuseColor.g>.86 && diffuseColor.b>.78){
      vec2 uv=vec2(.5-sign(panel.x)*panel.z/1.5,(panel.y-.60)/.23);
      bool door=abs(panel.x)>.68 && abs(panel.z)<1.0;
      if(!door && panel.y<1.12)diffuseColor.rgb=vec3(.023,.036,.060);
      if(door && panel.y>.47 && panel.y<.56)diffuseColor.rgb=vec3(.055,.14,.26);
      if(door && all(greaterThanEqual(uv,vec2(0.))) && all(lessThanEqual(uv,vec2(1.))))
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.017,.043,.080),texture2D(lettering,uv).r);
    }`:'';
    shader.fragmentShader=(police?'uniform sampler2D lettering;\n':'')+'uniform vec3 roadCondition; varying float sourceRoughness; varying vec3 panel;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
        ${livery}
        float skirt=1.-smoothstep(.20,.95,panel.y);
        float grain=.58+.42*sin(panel.x*38.+panel.z*19.)*cos(panel.y*51.-panel.z*27.);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.38,.29,.17),skirt*grain*roadCondition.x*.65);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.105,.06),skirt*grain*roadCondition.y*.83);`)
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor*=sourceRoughness*(1.-.25*roadCondition.z);');
  };
  return paint;
}
// Traffic assets use metres. The playable vehicles use 1.3 world units per metre.
const trafficScale=1.3;
const trafficGeometry=new Map();
function trafficChoice(category,townIndex,alpine){
  const choices=detailedTraffic.filter(model=>model.category===category);
  const index=Math.abs(townIndex+Number(alpine))%choices.length;
  const model=choices[index];
  if(!trafficGeometry.has(model)){
    const light=globalThis.matchMedia?.('(pointer: coarse)').matches??false;
    trafficGeometry.set(model,model.geometry(light));
  }
  return {asset:model,model:{...model,length:model.length*trafficScale,width:model.width*trafficScale,height:model.height*trafficScale},ready:trafficGeometry.get(model)};
}

// Signed clearance on the separating axes of the two oriented vehicle footprints.
function patrolClearance(at,yaw,model,x,z,driver){
  const px=Math.sin(driver.heading),pz=-Math.cos(driver.heading);
  const fx=-Math.sin(yaw),fz=-Math.cos(yaw);
  const shift=(driver.front-driver.rear)*.5,half=(driver.front+driver.rear)*.5;
  const dx=at.x-x-px*shift,dz=at.z-z-pz*shift;
  let gap=-Infinity,nx=0,nz=0;
  for(const [ax,az] of [[px,pz],[-pz,px],[fx,fz],[-fz,fx]]){
    const along=dx*ax+dz*az;
    const radius=half*Math.abs(px*ax+pz*az)+driver.width*Math.abs(px*az-pz*ax)
      +model.length*.5*Math.abs(fx*ax+fz*az)+model.width*.5*Math.abs(fx*az-fz*ax);
    const separation=Math.abs(along)-radius;
    if(separation>gap){gap=separation;const sign=along<0?-1:1;nx=ax*sign;nz=az*sign;}
  }
  return {gap,nx,nz};
}

function separateTraffic(vehicles,patrol,terrain){
  function shift(s,x,z){
    const p=s.car.position,oldFloor=terrain(p.x,p.z);
    p.x+=x;p.z+=z;p.y+=terrain(p.x,p.z)-oldFloor;
    if(s!==patrol)s.offset.set(s.offset.x+x,s.offset.y+z);
  }
  for(let pass=0;pass<8;pass++){
    let corrected=false;
    for(let i=0;i<vehicles.length;i++)for(let j=i+1;j<vehicles.length;j++){
      const a=vehicles[i],b=vehicles[j],p=a.car.position,q=b.car.position;
      const reach=(a.model.length+a.model.width+b.model.length+b.model.width)*.5+.2;
      if(Math.abs(p.x-q.x)>reach || Math.abs(p.z-q.z)>reach || p.y>q.y+b.model.height || q.y>p.y+a.model.height)continue;
      const half=b.model.length*.5;
      const {gap,nx,nz}=patrolClearance(p,a.car.rotation.y,a.model,q.x,q.z,
        {heading:-b.car.rotation.y,width:b.model.width*.5,front:half,rear:half});
      if(gap>=.06)continue;
      // Keep the stopped or pursuing police car clear of the player.
      const share=a.parked || a===patrol?0:b.parked || b===patrol?1:.5;
      const move=.08-gap;
      if(share)shift(a,nx*move*share,nz*move*share);
      if(share<1)shift(b,-nx*move*(1-share),-nz*move*(1-share));
      const closing=(a.vx-b.vx)*nx+(a.vz-b.vz)*nz;
      if(closing<0){
        for(const [s,sign] of [[a,1],[b,-1]]){
          if((s.vx*nx+s.vz*nz)*sign<0){
            s.speed=0;s.vx=s.vz=0;
            const slide=(s.slide.x*nx+s.slide.y*nz)*sign;
            if(slide<0){s.slide.x-=nx*sign*slide;s.slide.y-=nz*sign*slide;}
          }
        }
      }
      corrected=true;
    }
    if(!corrected)break;
  }
}

export function createVillages(root,{region,trailCenter,terrain,waterSurface=()=>-Infinity,riverBankDistance,paddyContains,cottage}){
  const locations=new Map();
  const names={country:['Mill End','Willowbank','Stonebridge','Lower Ashby'],ridge:['Pine Crossing','Cedar Gap','High Fell','Juniper Pass']};
  const cube=new T.BoxGeometry(),trim=new T.MeshLambertMaterial({color:0xffffff});
  const roadMaterial=new T.MeshStandardMaterial({vertexColors:true,roughness:.97,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2});
  // The underlying gravel remains visible through worn patches and the verges.
  roadMaterial.transparent=true;roadMaterial.depthWrite=false;
  roadMaterial.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 streetXZ;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nstreetXZ=position.xz;');
    shader.fragmentShader=`
      varying vec2 streetXZ;
      float roadHash(vec2 p){return fract(sin(dot(p,vec2(37.17,91.63)))*43758.54);}
      float roadNoise(vec2 p){vec2 g=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(roadHash(g),roadHash(g+vec2(1.,0.)),f.x),mix(roadHash(g+vec2(0.,1.)),roadHash(g+1.),f.x),f.y);}
    `+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float chips=roadNoise(streetXZ*2.1)*.65+roadNoise(streetXZ*8.5)*.35;
      float grain=roadNoise(streetXZ*14.);
      float coverage=diffuseColor.a;
      diffuseColor.a=smoothstep(.04,.96,coverage+(chips-.5)*1.5*4.*coverage*(1.-coverage));
      diffuseColor.rgb*=.81+.22*grain+.14*chips;
    `);
  };
  const lens=new T.SphereGeometry(1,10,6);
  const headLens=new T.MeshBasicMaterial({color:0xffedce,toneMapped:false});
  const tailLens=new T.MeshBasicMaterial({color:0xff3024,toneMapped:false});
  const amberLens=new T.MeshBasicMaterial({color:0xffa625,toneMapped:false});
  function installLamps(car,model){
    const fixtures=new T.Group();fixtures.name='Running lights';car.add(fixtures);
    const hazards=new T.Group();hazards.name='Hazard lights';hazards.visible=false;car.add(hazards);
    const {length,width,height,category}=model;
    let index=0;
    for(const front of [true,false])for(const side of [-1,1]){
      const sign=front?-1:1;
      const x=side*width*.35,y=category==='lorry' && !front?1.24:Math.min(height*(front?.46:.49),category==='truck'?1.15:.99);
      const z=model.lampDepths[index++];
      const lamp=new T.Mesh(lens,front?headLens:tailLens);
      lamp.position.set(x,y,z+sign*.035);
      lamp.scale.set(width*.064,.07,.075);fixtures.add(lamp);
      const indicator=new T.Mesh(lens,amberLens);
      indicator.position.copy(lamp.position);indicator.position.x+=side*width*.048;
      indicator.position.z+=sign*.025;indicator.scale.set(.078,.075,.072);hazards.add(indicator);
    }
    return {fixtures,hazards};
  }
  // One road beam stays in the lighting program across weather changes.
  const roadBeam=new T.SpotLight(0xffe6b5,0,24,.48,.65,1.25);
  let patrol=null,nearestLamp=null,lampDistance=Infinity;
  function stopPursuit(){
    if(patrol){
      patrol.car.userData.pursuing=false;
      for(const lamp of patrol.strobes??[])lamp.emissiveIntensity=0;
    }
    patrol=null;
  }
  function pursuitDistance(x,z){
    return patrol?.car.visible?Math.hypot(x-patrol.car.position.x,z-patrol.car.position.z):Infinity;
  }
  let active=null,previousTime=null,clock=0;
  function nearest(z){
    const locale=region(),index=Math.round((z+160)/560),key=locale+index;
    if(locations.has(key))return locations.get(key);
    const nominal=index*560-160;
    let center=nominal;
    // Villages occupy dry ground between river crossings and flooded terraces.
    for(const d of [0,24,-24,48,-48,72,-72,96,-96,120,-120]){
      const candidate=nominal+d;
      let safe=true;
      for(let along=-48;along<=48 && safe;along+=6)for(const side of [-35,-12,0,15]){
        const pz=candidate+along,px=trailCenter(pz)+side;
        if(riverBankDistance(px,pz)<3 || paddyContains(px,pz,4)){safe=false;break;}
      }
      if(safe){center=candidate;break;}
    }
    // Extend each approach until the next ford or rice terrace.
    function extent(sign){
      for(let d=54;d<=110;d+=4){
        const z=center+sign*d;
        if([-4,0,4].some(offset=>riverBankDistance(trailCenter(z)+offset,z)<4 || paddyContains(trailCenter(z)+offset,z,1)))return d-2;
      }
      return 110;
    }
    const location={center,north:extent(-1),south:extent(1),key,index,name:names[locale]?.[((index%4)+4)%4]??''};
    if(locations.size>=32)locations.delete(locations.keys().next().value);
    locations.set(key,location);return location;
  }
  function reserves(x,z){
    const town=nearest(z),cross=x-trailCenter(z);
    return z>town.center-town.north-4 && z<town.center+town.south+4 && cross> -38 && cross<23;
  }
  function nameAt(z){
    const town=nearest(z);return z>town.center-town.north+5 && z<town.center+town.south-5?town.name:'';
  }
  let preparing=null,fresh=true,lastX,lastZ;
  const retired=new Set();
  function release(town){
    root.remove(town.group);town.group.userData.released=true;
    for(const item of town.disposable)item.dispose();
  }
  function clear(){
    stopPursuit();roadBeam.intensity=0;roadBeam.removeFromParent();roadBeam.target.removeFromParent();
    if(active)release(active);
    for(const town of retired)release(town);
    retired.clear();active=null;preparing=null;fresh=true;previousTime=null;
  }
  function* build(town){
    const group=new T.Group(),disposable=[],obstacles=[],details=[];group.name=town.name;
    const center=town.center,alpine=region()==='ridge';
    const point=(cross,along)=>{const z=center+along;return new T.Vector3(trailCenter(z)+cross,0,z);};
    const roadPos=[],roadCol=[],roadIndices=[],pavement=new Map();
    function registerStreet(curve,width,approach){
      const steps=Math.ceil(curve.getLength()/1.5);
      for(let i=0;i<=steps;i++){
        const p=curve.getPointAt(i/steps);
        const endDistance=Math.min(p.z-center+town.north,center+town.south-p.z);
        const radius=width*(approach?T.MathUtils.smoothstep(endDistance,6,18):1);
        if(radius<.2)continue;
        for(let z=Math.floor((p.z-radius)/6);z<=Math.floor((p.z+radius)/6);z++)
          for(let x=Math.floor((p.x-radius)/6);x<=Math.floor((p.x+radius)/6);x++){
            const key=x+','+z;
            if(!pavement.has(key))pavement.set(key,[]);
            pavement.get(key).push({x:p.x,z:p.z,r2:radius*radius});
          }
      }
    }
    function* stripe(curve,width,color,lift=.068,approach=false){
      const n=Math.ceil(curve.getLength()/.98),cols=Math.ceil(width*2),shade=new T.Color(color);
      const side=new T.Vector3(),first=roadPos.length/3;
      for(let i=0;i<=n;i++){
        if(i%16===0)yield;
        const t=i/n,p=curve.getPointAt(t),dir=curve.getTangentAt(t);
        side.set(-dir.z,0,dir.x).normalize();
        const grain=.96+.045*Math.sin(p.z*13+p.x*5.2);
        for(let j=0;j<=cols;j++){
          const lateral=2*j/cols-1;
          const endDistance=Math.min(p.z-center+town.north,center+town.south-p.z);
          const transition=approach?T.MathUtils.smoothstep(endDistance,0,16):1;
          const actualWidth=width*(approach?.72+.28*transition:1);
          const offset=actualWidth*lateral,x=p.x+side.x*offset,z=p.z+side.z*offset;
          const edge=actualWidth*(1-Math.abs(lateral));
          const shoulder=width>2?T.MathUtils.smoothstep(edge,0,.48):1;
          // The last fragments of paving follow the wheel lanes into the dirt.
          const lane=Math.exp(-((Math.abs(offset)-1.12)**2)/.38);
          const coverage=approach?T.MathUtils.smoothstep(endDistance,1.2+(1-lane)*5,14+(1-lane)*5):1;
          roadPos.push(x,terrain(x,z)+lift,z);roadCol.push(shade.r*grain,shade.g*grain,shade.b*grain,shoulder*coverage);
          if(i && j){
            const b=first+i*(cols+1)+j,a=b-cols-1;
            roadIndices.push(a-1,a,b-1,a,b,b-1);
          }
        }
      }
    }
    const curve=(pairs,loop=false)=>new T.CatmullRomCurve3(pairs.map(([x,z])=>point(x,z)),loop);
    const mainPoints=[];
    for(let z=-town.north;z<town.south;z+=6)mainPoints.push([0,z]);
    mainPoints.push([0,town.south]);
    const main=curve(mainPoints);
    const sideStreet=curve([[0,35],[-5,40],[-13,41],[-20,36],[-22,27],[-22,0],[-22,-27],[-18,-37],[-10,-41],[-4,-38],[0,-33]]);
    registerStreet(main,4.1,true);registerStreet(sideStreet,2.45,false);
    yield* stripe(main,4.55,alpine?0x827768:0x897962,.068,true);
    yield* stripe(main,4.1,alpine?0x686563:0x666565,.11,true);
    yield* stripe(sideStreet,2.85,0x958a78,.15);yield* stripe(sideStreet,2.45,0x797571,.18);
    for(let along=16-town.north;along<town.south-17;along+=9)yield* stripe(curve([[0,along],[0,along+3.0]]),.052,0xc9c4a6,.22);
    const houseRows=[[-11,-19],[-11,1],[-11,22],[11,-31],[12,-12],[10,9],[12,29],[-32,-13],[-32,12]];
    for(const sign of [-1,1]){
      for(let d=46;d<(sign<0?town.north:town.south)-3;d+=13){
        for(const side of [-1,1]){
          const along=sign*d+(side>0?3:0),across=side*(10+Math.abs(Math.round(d/13)+town.index)%3);
          const lot=point(across,along);
          if(riverBankDistance(lot.x,lot.z)>7 && !paddyContains(lot.x,lot.z,5))houseRows.push([across,along]);
        }
      }
    }
    const pose=new T.Object3D(),color=new T.Color();
    function box(x,y,z,w,h,d,yaw,tint){
      pose.position.set(x,y,z);pose.rotation.set(0,yaw,0);pose.scale.set(w,h,d);pose.updateMatrix();
      details.push([pose.matrix.clone(),color.set(tint).clone()]);
    }
    for(const [i,[across,along]] of houseRows.entries()){
      yield;
      const p=point(across,along),front=across>0 || (i<9 && across===-11)?-1:1;
      const street=i<9 && (across< -15 || across===-11)?-22:0;
      const yaw=front*Math.PI/2+(i%3-1)*.095;
      const foundation=Math.max(...[-3.7,3.7].flatMap(dz=>[-2.8,2.8].map(dx=>terrain(p.x+dx,p.z+dz))))-.13;
      const home=cottage(alpine,i%2);home.name=(i===4?'Village shop':'Village home');home.position.set(p.x,foundation,p.z);home.rotation.y=yaw;
      home.scale.setScalar(.84+(i%3)*.07);home.castShadow=home.receiveShadow=true;group.add(home);
      for(const dz of [-2.4,0,2.4])for(const dx of [-1.45,1.45])
        obstacles.push({x:p.x+dx,z:p.z+dz,r:1.46,top:foundation+4.8,kind:'house'});
      yield* stripe(curve([[across+front*3.2,along],[street+(across>street?2.7:-2.7),along]]),.86,0xb8ae98,.135);
      // Split garden boundaries at the driveway so the front doors stay accessible.
      for(const sign of [-1,1]){
        const fence=point(across+front*4.75,along+sign*3.45),base=terrain(fence.x,fence.z);
        if(i%3===0){
          for(let n=-2;n<=2;n++)box(fence.x,terrain(fence.x,fence.z+n*.55)+.44,fence.z+n*.55,.16,.90,.11,0,0xb6ad93);
          box(fence.x,base+.59,fence.z,.13,.12,2.46,0,0xb6ad93);
        }else{
          for(let n=-2;n<=2;n++)box(fence.x+.07*Math.sin(n+i),terrain(fence.x,fence.z+n*.60)+.34,fence.z+n*.60,.60,.60+.12*Math.cos(i+n),.72,.08*Math.sin(i+n),[0x677145,0x596746,0x758052][(i+n+3)%3]);
        }
      }
      const gate=point(across+front*4.9,along+3.6);
      box(gate.x,terrain(gate.x,gate.z)+.55,gate.z,.15,1.1,.15,0,0x796d58);
      box(gate.x,terrain(gate.x,gate.z)+1.04,gate.z,.34,.35,.42,0,alpine?0x626d65:0x394c54);
    }
    const shop=point(12,-12),shopFloor=terrain(shop.x,shop.z);
    for(let j=0;j<9;j++)box(shop.x-3.25,shopFloor+2.75,shop.z+(j-4)*.57,1.75,.14,.56,0,j%2?0xf1e3bd:0x9f5642);
    for(const side of [-1,1])box(shop.x-3.94,shopFloor+1.39,shop.z+side*2.36,.10,2.72,.10,0,0x544e41);
    // Timber utility poles follow one verge. Small lanterns mark the two junctions.
    for(const along of [-34,-11,12,35]){
      const p=point(5.1,along),y=terrain(p.x,p.z);
      box(p.x,y+2.3,p.z,.17,4.6,.17,0,0x786851);
      box(p.x-.38,y+4.4,p.z,.90,.12,.14,0,0x635d4e);
      box(p.x-.76,y+4.27,p.z,.32,.20,.32,0,0xe5d7ab);
    }
    const road=new T.BufferGeometry();road.setAttribute('position',new T.Float32BufferAttribute(roadPos,3));road.setAttribute('color',new T.Float32BufferAttribute(roadCol,4));road.setIndex(roadIndices);road.computeVertexNormals();
    const streets=new T.Mesh(road,roadMaterial);streets.receiveShadow=true;streets.name='Village streets';group.add(streets);disposable.push(road);
    const furniture=new T.InstancedMesh(cube,trim,details.length);
    details.forEach(([m,c],i)=>{furniture.setMatrixAt(i,m);furniture.setColorAt(i,c);});
    furniture.castShadow=true;group.add(furniture);disposable.push(furniture);
    // Each trip crosses the village boundary. The van takes the shop street.
    const routes=[0,1,2].map(slot=>{
      const reverse=slot===2,lane=reverse?2.05:-2.05,points=[];
      for(let z=-300;z<=300;z+=5){
        points.push([lane,z]);
      }
      if(slot===1){
        const entry=points.findIndex(p=>p[1]===-45),exit=points.findIndex(p=>p[1]===45);
        points.splice(entry+1,exit-entry-1,[lane,-37],[-9,-41],[-18,-37],[-22,-27],[-22,0],[-22,27],[-20,36],[-13,41],[-5,40],[lane,35]);
      }
      return curve(reverse?points.reverse():points);
    });
    const schedule=[
      ['car',0,.48,7.8],['van',1,.53,5],['truck',2,.44,6.2],['car',2,.22,7.6],
      ['lorry',0,.68,5.5],['bus',2,.61,5.2],['police',0,.37,7.3]
    ];
    const traffic=schedule.map(([category,routeIndex,progress,cruise],i)=>{
      const route=routes[routeIndex],length=route.getLength();
      const {asset,model,ready}=trafficChoice(category,town.index+Number(i===3),alpine);
      const car=new T.Group();car.name='Village traffic';car.scale.setScalar(trafficScale);group.add(car);
      car.userData={model:model.name,category:model.category,width:model.width,length:model.length,height:model.height};
      const state={car,model,route,length,distance:progress*length,cruise,offset:new T.Vector2(),slide:new T.Vector2(),yawOffset:0,spin:0,lastImpact:-Infinity,damage:0,speed:0,halt:0,vx:0,vz:0,obstacle:{kind:'vehicle',model:model.name}};
      state.condition=new T.Vector3();
      const trafficPaint=trafficFinish(state.condition,category==='police');disposable.push(trafficPaint);
      ready.then(geometry=>{
        if(group.userData.released)return;
        const body=new T.Mesh(geometry,trafficPaint);body.name=model.name;body.castShadow=body.receiveShadow=true;car.add(body);
        if(category==='police'){
          for(const [x,y,w,h,d,color] of [[0,1.459,1.05,.07,.24,0x202735],[-.32,1.532,.45,.095,.19,0xb82126],[0,1.532,.18,.095,.19,0xb3c8d0],[.32,1.532,.45,.095,.19,0x2256b8]]){
            const finish=new T.MeshStandardMaterial({color,roughness:.22});
            if(x!==0){finish.emissive.set(color);finish.emissiveIntensity=0;(state.strobes??=[]).push(finish);}
            disposable.push(finish);
            const section=new T.Mesh(cube,finish);section.scale.set(w,h,d);section.position.set(x,y,-.06);
            section.name='Patrol lightbar';car.add(section);
          }
        }
        state.body=body;state.lamps=installLamps(car,asset);
        state.lamps.fixtures.visible=false;
      });
      return state;
    });
    root.add(group);
    return {town,group,obstacles,traffic,disposable,pavement};
  }
  let caught=false;
  function update(time,x,z,lightLevel=0,weather,driver){
    caught=false;
    const town=nearest(z);
    if(lastX!==undefined && Math.hypot(x-lastX,z-lastZ)>180)clear();
    lastX=x;lastZ=z;
    const near=Math.abs(z-town.center)<230 && Math.abs(x-trailCenter(z))<230;
    if(active && (!near || active.town.key!==town.key)){retired.add(active);active=null;}
    if(preparing && (!near || preparing.key!==town.key))preparing=null;
    if(near && !active){
      for(const old of retired)if(old.town.key===town.key){active=old;retired.delete(old);break;}
      if(!active){
        preparing??={key:town.key,steps:build(town)};
        const deadline=performance.now()+1.5;
        do{
          const step=preparing.steps.next();
          if(step.done){
            active=step.value;preparing=null;
            if(!fresh)for(const s of active.traffic){
              const p=s.route.getPointAt(s.distance/s.length);
              if(Math.hypot(p.x-x,p.z-z)<100)s.distance=(s.distance+s.length*.5)%s.length;
              s.awaitArrival=true;s.car.visible=false;
            }
            break;
          }
        }while(fresh || performance.now()<deadline);
      }
    }
    const dt=previousTime===null?0:Math.max(0,Math.min(.1,time-previousTime));previousTime=time;clock=time;
    nearestLamp=null;lampDistance=65;
    fresh=false;
    if(active)advance(active,time,x,z,lightLevel,weather,dt,driver);
    for(const town of retired){
      if(!town.traffic.includes(patrol) && !town.traffic.some(s=>s.car.visible && Math.hypot(s.car.position.x-x,s.car.position.z-z)<110)){
        release(town);retired.delete(town);
      }else advance(town,time,x,z,lightLevel,weather,dt,driver);
    }
    // Include patrols and vehicles still leaving a streamed-out village.
    const nearby=[];
    for(const town of [active,...retired])if(town)
      for(const vehicle of town.traffic)if(vehicle.body && vehicle.car.visible)nearby.push(vehicle);
    separateTraffic(nearby,patrol,terrain);
    if(nearestLamp){
      const {car,model}=nearestLamp,dir=car.rotation.y;
      const dx=-Math.sin(dir),dz=-Math.cos(dir),p=car.position;
      if(!roadBeam.parent)root.add(roadBeam,roadBeam.target);
      roadBeam.position.set(p.x+dx*model.length*.48,p.y+.85*trafficScale,p.z+dz*model.length*.48);
      roadBeam.target.position.set(p.x+dx*15,p.y-.6,p.z+dz*15);
    }
    roadBeam.intensity=nearestLamp?52*lightLevel:0;
    return caught;
  }
  function advance({traffic,obstacles},time,x,z,lightLevel,weather,dt,driver){
    for(const s of traffic){
      const {route:loop,length}=s;
      if(s.lamps){
        s.lamps.fixtures.visible=lightLevel>.03;
        const d=Math.hypot(x-s.car.position.x,z-s.car.position.z);
        if(s.car.visible && d<lampDistance){nearestLamp=s;lampDistance=d;}
        s.lamps.hazards.visible=time<s.halt && (time-s.lastImpact)%1<.5;
      }
      if(s.parked){
        if(time<s.resumeAt)continue;
        // Pick the nearest point on the patrol lane. A pursuit may have taken
        // the cruiser a long way from the route distance where it started.
        const at=s.car.position;
        let best=Infinity;
        for(let distance=0;distance<=length;distance+=2){
          const lane=loop.getPointAt(distance/length);
          const error=(lane.x-at.x)**2+(lane.z-at.z)**2;
          if(error<best){best=error;s.distance=distance;}
        }
        const u=s.distance/length,lane=loop.getPointAt(u),dir=loop.getTangentAt(u);
        s.offset.set(at.x-lane.x,at.z-lane.z);
        const delta=s.car.rotation.y-Math.atan2(-dir.x,-dir.z);
        s.yawOffset=Math.atan2(Math.sin(delta),Math.cos(delta));
        s.parked=false;s.rejoining=true;
      }
      const u=Math.min(1,s.distance/length),p=loop.getPointAt(u),dir=loop.getTangentAt(u);
      if(s.distance>length){
        const offset=p.x-trailCenter(p.z);
        p.z+=Math.sign(dir.z)*(s.distance-length);p.x=trailCenter(p.z)+offset;
      }
      if(s.awaitArrival && s.body && Math.hypot(p.x-x,p.z-z)>85){s.awaitArrival=false;s.car.visible=true;}
      const dx=x-p.x,dz=z-p.z,forward=dx*dir.x+dz*dir.z,lateral=Math.abs(dx*dir.z-dz*dir.x);
      const lead=traffic.some(other=>{
        if(other===s || !other.car.visible || !other.body)return false;
        const dx=other.car.position.x-p.x,dz=other.car.position.z-p.z;
        const gap=dx*dir.x+dz*dir.z;
        return gap>0 && gap<(s.model.length+other.model.length)*.5+3+s.speed*.7 &&
          Math.abs(dx*dir.z-dz*dir.x)<(other.model.width+s.model.width)*.42;
      });
      let chasing=s===patrol;
      const position=s.car.position,range=Math.hypot(x-position.x,z-position.z);
      if(chasing && range<110)s.lastSight=time;
      if(chasing && time-s.lastSight>8){
        if(Math.hypot(x-p.x,z-p.z)<100)s.distance=(s.distance+length*.5)%length;
        stopPursuit();chasing=false;
      }
      const yieldToPlayer=forward>0 && forward<s.model.length*.5+4.0+s.speed*1.3 && lateral<s.model.width*.5+1.15;
      const groundPoint=chasing?position:p;
      const depth=Math.max(0,waterSurface(groundPoint.x,groundPoint.z,time)-terrain(groundPoint.x,groundPoint.z));
      const waterDrag=1/(1+depth*(['truck','bus','lorry'].includes(s.model.category)?1.7:2.6));
      const wetGrip=1-.14*(weather?.wet??0);
      const target=s.halt>time || yieldToPlayer || lead?0:s.cruise*(1-.40*s.damage)*waterDrag*wetGrip;
      const sameLevel=chasing && driver?.grounded && Math.abs(position.y-driver.y)<1.6;
      const room=sameLevel?patrolClearance(position,s.car.rotation.y,s.model,x,z,driver).gap:range-3.5;
      const pursuitSpeed=s.halt>time?0:T.MathUtils.clamp((room-.65)*2.4,0,17)*waterDrag*wetGrip;
      s.speed=T.MathUtils.damp(s.speed,chasing?pursuitSpeed:target,(target===0?8:2)*wetGrip,dt);
      const wet=weather?.wet??0,dirt=!isPaved(groundPoint.x,groundPoint.z) && depth<.045?s.speed*dt*.016:0;
      const rinse=Math.exp(-dt*(Math.min(1,depth*1.8)+(weather?.rain??0)*.025));
      s.condition.x=rinse*T.MathUtils.lerp(s.condition.x,1,1-Math.exp(-dirt*(1-wet)));
      s.condition.y=rinse*T.MathUtils.lerp(s.condition.y,1,1-Math.exp(-dirt*wet));
      s.condition.z=Math.min(1,wet+depth);
      if(!chasing)s.distance+=dt*s.speed;
      if(s.distance>=length && Math.hypot(x-p.x,z-p.z)>100){
        const entry=loop.getPointAt(0);
        if(Math.hypot(x-entry.x,z-entry.z)>100)s.distance=0;
      }
      const t=Math.min(1,s.distance/length),v=loop.getPointAt(t),ahead=loop.getTangentAt(t);
      if(s.distance>length){
        const offset=v.x-trailCenter(v.z),sign=Math.sign(ahead.z);
        v.z+=sign*(s.distance-length);v.x=trailCenter(v.z)+offset;
        ahead.set(trailCenter(v.z+sign)-trailCenter(v.z),0,sign).normalize();
      }
      if(chasing){
        // Follow the winding road on approach, then steer toward the driver.
        const step=T.MathUtils.clamp(z-position.z,-12,12);
        let tx=x,tz=z;
        if(range>19 && Math.abs(step)>4 && Math.abs(x-trailCenter(z))<14){
          tz=position.z+step;tx=trailCenter(tz)-1.6*Math.sign(step);
        }
        let yaw=s.car.rotation.y-s.yawOffset,heading=Math.atan2(-(tx-position.x),-(tz-position.z));
        const change=Math.atan2(Math.sin(heading-yaw),Math.cos(heading-yaw));
        yaw+=T.MathUtils.clamp(change,-1.8*dt,1.8*dt);
        ahead.set(-Math.sin(yaw),0,-Math.cos(yaw));
        v.copy(position).addScaledVector(ahead,dt*s.speed);
        for(const o of obstacles){
          const dx=v.x-o.x,dz=v.z-o.z,d=Math.hypot(dx,dz),r=o.r+s.model.width*.48;
          if(d>0 && d<r){v.x+=dx*(r-d)/d;v.z+=dz*(r-d)/d;}
        }
        const phase=time%1;
        s.strobes?.forEach((lamp,i)=>{const beat=(phase+i*.5)%1;lamp.emissiveIntensity=beat<.10 || (beat>.18 && beat<.28)?8:0;});
      }
      s.vx=ahead.x*s.speed;s.vz=ahead.z*s.speed;
      s.slide.multiplyScalar(Math.exp(-2.2*dt));s.offset.addScaledVector(s.slide,dt);
      s.spin*=Math.exp(-3.1*dt);s.yawOffset+=s.spin*dt;
      if(time>s.halt){
        const recovery=Math.min(1-Math.exp(-.84*dt),4*dt/Math.max(.01,s.offset.length()));
        s.offset.multiplyScalar(1-recovery);s.yawOffset*=Math.exp(-1.1*dt);
      }
      if(chasing){v.x+=s.slide.x*dt;v.z+=s.slide.y*dt;}else{v.x+=s.offset.x;v.z+=s.offset.y;}
      s.vx+=s.slide.x;s.vz+=s.slide.y;
      if(sameLevel || (s.rejoining && driver?.grounded && Math.abs(position.y-driver.y)<1.6)){
        const yaw=Math.atan2(-ahead.x,-ahead.z)+s.yawOffset;
        const {gap,nx,nz}=patrolClearance(v,yaw,s.model,x,z,driver);
        if(gap<.45){
          if(s.rejoining)s.offset.add(new T.Vector2(nx,nz).multiplyScalar(.45-gap));
          v.x+=nx*(.45-gap);v.z+=nz*(.45-gap);
          s.speed=0;s.slide.set(0,0);s.vx=s.vz=0;
        }
        s.stoppedFor=chasing && gap<1.6 && driver.speed<.7?s.stoppedFor+dt:0;
        if(s.stoppedFor>=2){
          s.parked=true;s.resumeAt=time+2;s.speed=s.vx=s.vz=0;s.slide.set(0,0);s.offset.set(0,0);
          caught=true;stopPursuit();
        }
      }else if(chasing)s.stoppedFor=0;
      if(s.rejoining && s.offset.length()<.1 && Math.abs(s.yawOffset)<.05 && range>8)s.rejoining=false;
      const axle=s.model.length*.34,track=s.model.width*.35;
      const height=(forward,across)=>terrain(v.x+ahead.x*forward-ahead.z*across,v.z+ahead.z*forward+ahead.x*across);
      const frontLeft=height(axle,-track),frontRight=height(axle,track),rearLeft=height(-axle,-track),rearRight=height(-axle,track);
      const pitch=Math.atan2(frontLeft+frontRight-rearLeft-rearRight,4*axle);
      const roll=Math.atan2(frontRight+rearRight-frontLeft-rearLeft,4*track);
      const y=(frontLeft+frontRight+rearLeft+rearRight)*.25;
      s.car.position.set(v.x,y+.15,v.z);s.car.rotation.set(pitch,Math.atan2(-ahead.x,-ahead.z)+s.yawOffset,roll,'YXZ');
    }
  }
  function collide(body,radius,hit){
    if(active)collideTown(active,body,radius,hit);
    for(const town of retired)collideTown(town,body,radius,hit);
  }
  function collideTown(active,body,radius,hit){
    function contact(x,z,r,top,obstacle,vx=0,vz=0){
      if(body.bottom>top)return false;
      const dx=body.x-x,dz=body.z-z,d=Math.hypot(dx,dz),overlap=radius+r-d;
      if(overlap<=0)return false;
      const nx=d?dx/d:1,nz=d?dz/d:0;
      body.x+=nx*overlap;body.z+=nz*overlap;
      const vn=(body.vx-vx*10)*nx+(body.vz-vz*10)*nz;
      if(vn<0){body.vx-=1.08*vn*nx;body.vz-=1.08*vn*nz;hit(x+nx*r,z+nz*r,nx,nz,-vn*.1,obstacle,false);}
      return true;
    }
    for(const o of active.obstacles)contact(o.x,o.z,o.r,o.top,o);
    for(const s of active.traffic){
      if(!s.car.visible || !s.car.children.length)continue;
      const p=s.car.position,halfLength=s.model.length*.5,halfWidth=s.model.width*.48;
      const dx=body.x-p.x,dz=body.z-p.z;
      if(Math.hypot(dx,dz)>radius+Math.hypot(halfLength,halfWidth))continue;
      const yaw=s.car.rotation.y,fx=-Math.sin(yaw),fz=-Math.cos(yaw);
      // A capsule follows the entire vehicle, including a long truck's rear overhang.
      const along=T.MathUtils.clamp(dx*fx+dz*fz,halfWidth-halfLength,halfLength-halfWidth);
      const cx=p.x+fx*along,cz=p.z+fz*along;
      const separation=Math.hypot(body.x-cx,body.z-cz)||1;
      const nx=(body.x-cx)/separation,nz=(body.z-cz)/separation;
      const impact=-((body.vx*.1-s.vx)*nx+(body.vz*.1-s.vz)*nz);
      const playerApproaching=body.vx*nx+body.vz*nz<-1;
      if(contact(p.x+fx*along,p.z+fz*along,halfWidth,p.y+s.model.height+along*Math.sin(s.car.rotation.x),s.obstacle,s.vx,s.vz)){
        if(impact<.75 || clock-s.lastImpact<.25)continue;
        if(playerApproaching && s.model.category!=='police' && !patrol){
          patrol=active.traffic.find(other=>other.model.category==='police')??null;
          if(patrol){
            if(patrol.awaitArrival){
              const at=patrol.car.position;
              if(Math.hypot(at.x-body.x,at.z-body.z)<100){
                patrol.distance=(patrol.distance+patrol.length*.5)%patrol.length;
                const entry=patrol.route.getPointAt(patrol.distance/patrol.length);
                at.set(entry.x,terrain(entry.x,entry.z)+.15,entry.z);
              }
              patrol.awaitArrival=false;patrol.car.visible=true;
            }
            patrol.parked=false;patrol.rejoining=false;patrol.stoppedFor=0;patrol.lastSight=clock;patrol.car.userData.pursuing=true;
          }
        }
        s.lastImpact=clock;
        const push=Math.min(12,impact*(['truck','bus','lorry'].includes(s.model.category)?.32:.68));
        s.slide.add(new T.Vector2(-nx*push,-nz*push));
        const lever=(fx*nz-fz*nx)*along/halfLength;
        s.spin=T.MathUtils.clamp(s.spin+lever*push*.42,-3,3);
        s.halt=clock+Math.min(10,.8+impact*.45);s.speed*=.22;
        if(impact>3 && s.body){
          if(!s.damage){
            s.body.geometry=s.body.geometry.clone();active.disposable.push(s.body.geometry);
          }
          s.damage=Math.min(1,s.damage+.024*impact);
          s.car.updateWorldMatrix(true,false);
          const local=s.car.worldToLocal(new T.Vector3(cx+nx*halfWidth,p.y+s.model.height*.45,cz+nz*halfWidth));
          const attr=s.body.geometry.attributes.position;
          // Push the struck panel inward along the contact normal. Preserve the
          // authored shading everywhere outside the contact patch.
          const inward=new T.Vector3(-nx,0,-nz).applyQuaternion(s.car.getWorldQuaternion(new T.Quaternion()).invert());
          const normals=s.body.geometry.attributes.normal,normal=new T.Vector3();
          const reach=halfWidth/trafficScale+.55+Math.min(.85,impact*.055);
          const crush=Math.min(.7,(impact-2)*.055);
          for(let i=0;i<attr.count;i++){
            const x=attr.getX(i),y=attr.getY(i),z=attr.getZ(i);
            const dx=x-local.x,dy=y-local.y,dz=z-local.z;
            const r2=(dx*dx+dy*dy+dz*dz)/(reach*reach);
            if(r2>=1 || y<.23)continue;
            const w=1-r2;
            const depth=crush*w*w;
            attr.setXYZ(i,x+inward.x*depth,y+inward.y*depth,z+inward.z*depth);
            // Transform the imported normal with the local slope of the dent.
            normal.fromBufferAttribute(normals,i);
            const gradient=-4*crush*w/(reach*reach);
            const scale=normal.dot(inward)*gradient/Math.max(.25,1+gradient*(inward.x*dx+inward.y*dy+inward.z*dz));
            normal.set(normal.x-scale*dx,normal.y-scale*dy,normal.z-scale*dz).normalize();
            normals.setXYZ(i,normal.x,normal.y,normal.z);
          }
          attr.needsUpdate=true;normals.needsUpdate=true;
        }
      }
    }
  }
  function isPaved(x,z){
    const nearby=active?.pavement.get(Math.floor(x/6)+','+Math.floor(z/6));
    return nearby?.some(p=>(p.x-x)**2+(p.z-z)**2<p.r2)??false;
  }
  function visitTrafficWheels(x,z,visit){
    if(active)visitTown(active,x,z,visit);
    for(const town of retired)visitTown(town,x,z,visit);
  }
  function visitTown(active,x,z,visit){
    for(const s of active.traffic){
      const p=s.car.position;
      if(!s.car.visible || !s.body || Math.hypot(x-p.x,z-p.z)>65 || Math.hypot(s.vx,s.vz)<.65)continue;
      const c=Math.cos(s.car.rotation.y),a=Math.sin(s.car.rotation.y);
      for(let i=0;i<4;i++){
        const side=i%2?1:-1,across=side*s.model.width*.39,along=(i<2?-1:1)*s.model.length*.32;
        visit(p.x+c*across+a*along,p.z-a*across+c*along,side*c,-side*a,s.vx,s.vz,s.car,i);
      }
    }
  }
  return {reserves,nameAt,update,collide,clear,isPaved,visitTrafficWheels,pursuitDistance,stopPursuit};
}
