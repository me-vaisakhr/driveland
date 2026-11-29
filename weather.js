import * as T from './vendor/three.module.js';

const conditions={
  sunny:{rain:0,wind:.12,cloud:.04,label:'Sunny'},
  breezy:{rain:0,wind:.45,cloud:.27,label:'Breezy'},
  windy:{rain:0,wind:.91,cloud:.55,label:'Windy'},
  rain:{rain:.53,wind:.55,cloud:.8,label:'Rain'},
  storm:{rain:1,wind:1,cloud:1,label:'Thunderstorm'}
};
const fronts={sunny:['breezy','windy'],breezy:['rain','windy','sunny'],windy:['rain','storm'],rain:['storm','breezy'],storm:['rain','windy']};
const hours={morning:8,afternoon:14,evening:18.35,night:23};

export function createWeather(scene,sun,hemi,renderer,mobile=false){
  const count=mobile?760:2200,geometry=new T.BufferGeometry(),positions=new Float32Array(count*6);
  const tips=new Float32Array(count*2);
  for(let i=0;i<count;i++){
    const start=i*6;
    positions[start]=positions[start+3]=Math.random()*100;
    positions[start+1]=positions[start+4]=Math.random()*30;
    positions[start+2]=positions[start+5]=Math.random()*100;
    tips[i*2+1]=.35+Math.random()*.48;
  }
  geometry.setAttribute('position',new T.BufferAttribute(positions,3));
  geometry.setAttribute('tip',new T.BufferAttribute(tips,1));
  const rainMotion={value:new T.Vector4()},rainCenter={value:new T.Vector3()};
  const dropMaterial=new T.LineBasicMaterial({color:0xd0e4ef,transparent:true,opacity:0,depthWrite:false});
  dropMaterial.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{rainMotion,rainCenter});
    shader.vertexShader='attribute float tip; uniform vec4 rainMotion; uniform vec3 rainCenter;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      float h=mod(position.y-rainMotion.x,30.);
      vec2 drift=vec2(rainMotion.y-h*rainMotion.z*.43,rainMotion.y*.23-h*rainMotion.z*.1);
      vec2 ground=rainCenter.xz+mod(position.xz-rainCenter.xz+drift,100.)-50.;
      float len=tip*(1.+rainMotion.w);
      vec3 transformed=vec3(ground.x-len*rainMotion.z*.43,rainCenter.y-5.+h+len,ground.y-len*rainMotion.z*.1);`);
  };
  const drops=new T.LineSegments(geometry,dropMaterial);
  drops.frustumCulled=false;drops.renderOrder=5;scene.add(drops);
  const boltGeom=new T.BufferGeometry(),boltPositions=new Float32Array(12*3);
  boltGeom.setAttribute('position',new T.BufferAttribute(boltPositions,3));
  const bolt=new T.Line(boltGeom,new T.LineBasicMaterial({color:0xf4f7ff,transparent:true,depthWrite:false,toneMapped:false}));
  bolt.frustumCulled=false;bolt.visible=false;scene.add(bolt);
  const lamps=[];
  for(const side of [-1,1]){
    const lamp=new T.SpotLight(0xffefcb,0,32,.39,.52,1.3);
    lamp.position.set(side*.72,.87,-1.9);lamp.target.position.set(side*1.08,-.35,-17);
    lamps.push(lamp);
  }
  const clearSky=new T.Color(0xc3dcd4),nightSky=new T.Color(0x28364d),stormSky=new T.Color(0x687b87);
  const sunDay=new T.Color(0xffe3b5),sunLow=new T.Color(0xffae70),moon=new T.Color(0xadc8ff);
  const scratch=new T.Color();
  const state={daylight:1,wind:.12,rain:0,cloud:.04,wet:0,label:'Morning · Sunny',hour:9};
  let clock=9,front='sunny',nextFront=26,nextStrike=0,flash=0,thunderAt=-1;
  let weatherMode='auto',timeMode='auto',lastVehicle=null,drift=0,fall=0,elapsed=0;

  function update(dt,x,y,z,vehicle,terrain,audio){
    elapsed+=dt;const time=elapsed;
    clock=(clock+dt/16)%24;
    if(weatherMode==='auto' && time>=nextFront){
      const choices=fronts[front];front=choices[Math.floor(Math.random()*choices.length)];
      nextFront=time+28+Math.random()*28;
    }
    const active=weatherMode==='auto'?front:weatherMode,target=conditions[active];
    const hour=timeMode==='auto'?clock:hours[timeMode];
    const day=T.MathUtils.smoothstep(Math.sin((hour-6)*Math.PI/12),-.16,.28);
    const lowSun=1-T.MathUtils.smoothstep(Math.sin((hour-6)*Math.PI/12),.02,.65);
    const blend=1-Math.exp(-dt*.48);
    state.daylight=day;state.hour=hour;state.cloud+=(target.cloud-state.cloud)*blend;
    state.rain+=(target.rain-state.rain)*blend;
    state.trafficLights=Math.max(1-day,T.MathUtils.smoothstep(state.rain,.12,.5)*.85);
    const gust=target.wind*(.84+.16*Math.sin(time*1.6+Math.sin(time*.34)));
    state.wind+=(gust-state.wind)*blend;
    state.wet=T.MathUtils.damp(state.wet,state.rain,state.rain>state.wet?.14:.024,dt);
    const period=hour<5.5||hour>=19.6?'Night':hour<11.5?'Morning':hour<17?'Afternoon':'Evening';
    state.label=period+' · '+target.label;
    drift+=state.wind*dt*9;
    if(active==='storm' && state.rain>.55 && time>=nextStrike){
      flash=1;nextStrike=time+8+Math.random()*14;
      const angle=Math.random()*Math.PI*2,distance=14+Math.random()*26;
      const bx=x+distance*Math.sin(angle),bz=z+distance*Math.cos(angle),by=terrain(bx,bz);
      for(let i=0;i<12;i++){
        const h=i/11;
        boltPositions.set([bx+h*5+(i?Math.random()-.5:0)*2.8,by+h*49,bz+h*3+(i?Math.random()-.5:0)*2],i*3);
      }
      boltGeom.attributes.position.needsUpdate=true;thunderAt=time+.4+distance/85;
    }
    if(thunderAt>=0 && time>=thunderAt){audio?.updateWeather(state.rain,state.wind,true);thunderAt=-1;}
    flash=Math.max(0,flash-dt*3.5);
    bolt.visible=flash>.34;bolt.material.opacity=flash*.84;
    const light=flash*flash*.43;
    scene.background.copy(nightSky).lerp(clearSky,day).lerp(stormSky,state.cloud*(.35+.48*day));
    scene.fog.color.copy(scene.background);
    scene.fog.density=.0009+.0046*state.rain+.0014*(1-day);
    sun.color.copy(sunDay).lerp(sunLow,lowSun).lerp(moon,1-day);
    sun.intensity=(.47+2.23*day)*(1-.7*state.cloud)+light;
    hemi.intensity=(.52+.53*day)*(1-.21*state.cloud)+light;
    hemi.color.copy(scratch.setHex(0x97b1e0)).lerp(clearSky,day);
    renderer.toneMappingExposure=.64+.29*day-.11*state.cloud+light;
    const heading=(hour-9)*Math.PI/12;
    sun.position.set(x-60*Math.cos(heading)+45*Math.sin(heading),y+30+33*(1-lowSun),z-45*Math.cos(heading)-60*Math.sin(heading));
    sun.target.position.set(x,y,z);
    if(lastVehicle!==vehicle){
      for(const lamp of lamps)vehicle.group.add(lamp,lamp.target);
      lastVehicle=vehicle;
    }
    lamps.forEach((lamp,i)=>{lamp.intensity=vehicle.headlightBroken(i)?0:(1-day)*52+state.rain*7;});
    drops.visible=state.rain>.009;
    if(drops.visible){
      fall=(fall+dt*(13+9*state.rain))%30;
      rainMotion.value.set(fall,drift,state.wind,state.rain);
      rainCenter.value.set(x,y,z);
      geometry.setDrawRange(0,Math.ceil(count*state.rain)*2);
      drops.material.opacity=.2+.26*state.rain;
    }
    audio?.updateWeather(state.rain,state.wind,false);
    return state;
  }
  return {state,update,setWeather(value){if(value==='auto'||conditions[value])weatherMode=value;},
    setTime(value){if(value==='auto'||Object.hasOwn(hours,value))timeMode=value;}};
}
