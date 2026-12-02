// All layers share one output so pause and mute fade the whole soundscape.
export function createBeachAudio(){
  const ctx=new (window.AudioContext||window.webkitAudioContext)();
  const master=ctx.createGain(),limit=ctx.createDynamicsCompressor();
  master.gain.value=0;master.connect(limit);limit.connect(ctx.destination);
  const gain=(parent,volume)=>{
    const node=ctx.createGain();node.gain.value=volume;node.connect(parent);return node;
  };
  const filter=(parent,type,hz)=>{
    const node=ctx.createBiquadFilter();node.type=type;node.frequency.value=hz;node.connect(parent);return node;
  };
  function buffer(seconds,generate){
    const b=ctx.createBuffer(1,Math.round(ctx.sampleRate*seconds),ctx.sampleRate);
    const data=b.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=generate(i/ctx.sampleRate);
    return b;
  }
  function source(data,parent,loop){
    const node=ctx.createBufferSource();node.buffer=data;node.loop=loop;node.connect(parent);return node;
  }
  const sirenGain=gain(master,0),siren=ctx.createOscillator();
  siren.type='triangle';siren.connect(sirenGain);siren.start();
  siren.frequency.value=860;
  const sweep=ctx.createOscillator(),excursion=gain(siren.frequency,310);
  sweep.frequency.value=.59;sweep.connect(excursion);sweep.start();
  let lastSirenLevel=0;
  function updateSiren(distance){
    const level=Math.max(0,1-distance/115)**2*.19;
    if(level===lastSirenLevel)return;
    lastSirenLevel=level;sirenGain.gain.setTargetAtTime(level,ctx.currentTime,.07);
  }
  let pink=0;
  const surfBuffer=buffer(4,()=>pink=pink*.92+(Math.random()-.5)*.24);
  const surfGain=gain(master,0),surfFilter=filter(surfGain,'lowpass',1100);
  source(surfBuffer,surfFilter,true).start();
  const ruralBus=gain(master,0),insectGain=gain(ruralBus,0),cricketGain=gain(ruralBus,0);
  let insects=null,ambienceRegion=null,nextSong=0;
  const rainGain=gain(master,0),windGain=gain(master,0),windFilter=filter(windGain,'lowpass',400);
  const rainSample=buffer(2,()=>Math.random()*2-1);
  source(rainSample,filter(rainGain,'highpass',1000),true).start();
  source(surfBuffer,windFilter,true).start();
  function updateWeather(rain,wind,thunder){
    const now=ctx.currentTime;
    rainGain.gain.setTargetAtTime(rain*.12,now,.25);
    windGain.gain.setTargetAtTime(.05+wind*.45,now,.3);
    windFilter.frequency.setTargetAtTime(170+900*wind,now,.5);
    if(!enabled||!thunder)return;
    const surge=gain(master,.0001),low=filter(surge,'lowpass',230),rumble=source(surfBuffer,low,false);
    rumble.playbackRate.value=.5;
    surge.gain.exponentialRampToValueAtTime(1.6,now+.11);
    surge.gain.exponentialRampToValueAtTime(.45,now+.7);
    surge.gain.exponentialRampToValueAtTime(.0001,now+3.1);
    tone('sine',now,now+2.3,82,48,29,.38);
    rumble.onended=()=>{rumble.disconnect();low.disconnect();surge.disconnect();};
    rumble.start();rumble.stop(now+3.2);
  }
  function meadowInsects(){
    // A pair of asynchronous cricket pulses in one inexpensive mono loop.
    const rate=16000,seconds=4,b=ctx.createBuffer(1,rate*seconds,rate),data=b.getChannelData(0);
    const chorus=(phase,frequency,pulses,phrases,offset)=>
      Math.sin(phase*frequency+offset)*(.5+.5*Math.cos(phase*pulses+offset))**4
      *Math.max(0,Math.cos(phase*phrases+offset))**2;
    for(let i=0;i<data.length;i++){
      const phase=2*Math.PI*i/rate;
      data[i]=.58*chorus(phase,3350,34,1.5,0)+.38*chorus(phase,4030,41,1.75,2.1);
    }
    return b;
  }
  function nightCrickets(){
    const rate=16000,seconds=6,b=ctx.createBuffer(1,rate*seconds,rate),data=b.getChannelData(0);
    // Each caller has its own carrier, chirp period and four-pulse phrase.
    for(const [hz,calls,offset,level] of [[3650,10,.13,.42],[4210,8,.61,.30],[3130,7,.34,.22]]){
      for(let i=0;i<data.length;i++){
        const t=i/rate,phase=(t*calls/seconds+offset)%1;
        const pulse=phase*16;
        if(pulse>=4)continue;
        const envelope=Math.sin(Math.PI*(pulse%1))**2;
        data[i]+=level*envelope*Math.sin(2*Math.PI*hz*t);
      }
    }
    return b;
  }
  function selectAmbience(region,now,time){
    if(ambienceRegion===region)return;
    ambienceRegion=region;
    const rural=region!=='coast';
    ruralBus.gain.setTargetAtTime(rural?1:0,now,.075);
    if(rural){
      if(!insects){insects=source(meadowInsects(),insectGain,true);insects.start();source(nightCrickets(),cricketGain,true).start();}
      insects.playbackRate.setTargetAtTime(region==='ridge'?.85:1,now,.24);
      nextSong=time+.35+Math.random()*.7;
    }
  }
  function trailSong(region,now){
    const ridge=region==='ridge',base=(ridge?1650:2200)+Math.random()*460;
    const notes=ridge?[1,.82]:[1,1.18,.94,1.24];
    for(let i=0;i<notes.length;i++){
      const start=now+i*(ridge?.28:.135),hz=base*notes[i];
      tone('sine',start,start+(ridge?.21:.105),hz,hz*(ridge?1.14:1.35),hz*.89,ridge?.067:.077,ruralBus);
    }
  }
  // The firing frequency of a four-stroke V6 is RPM / 20. Keep phase
  // continuous when the transmission changes the crankshaft speed.
  const idle=750,ratios=[3.52,2.04,1.4,1,.72];
  const engineGain=gain(master,.32),engineFilter=filter(engineGain,'lowpass',900);
  function engineVoice(harmonics,level){
    const osc=ctx.createOscillator(),real=new Float32Array(harmonics.length);
    osc.setPeriodicWave(ctx.createPeriodicWave(real,Float32Array.from(harmonics)));
    osc.connect(gain(engineFilter,level));osc.start();
    return osc.frequency;
  }
  const exhaust=engineVoice([0,.86,.59,.33,.41,.25,.15,.16,.1,.07,.05],.84);
  const bank=engineVoice([0,.85,.16,.46,.18,.11,.09],.29);
  exhaust.value=idle/20;bank.value=idle/40;
  let gear=0,nextCall=0,enabled=false,shiftStart=-10,shiftFrom=idle,engineRpm=idle;
  const cooldown={};
  function tone(type,start,end,hz,peakHz,tailHz,volume,parent=master){
    const osc=ctx.createOscillator(),env=gain(parent,.0001);
    osc.type=type;osc.frequency.setValueAtTime(hz,start);
    osc.frequency.exponentialRampToValueAtTime(peakHz,start+(end-start)*.25);
    osc.frequency.exponentialRampToValueAtTime(tailHz,end);
    env.gain.setValueAtTime(.0001,start);
    env.gain.exponentialRampToValueAtTime(volume,start+Math.min(.035,(end-start)*.12));
    env.gain.exponentialRampToValueAtTime(.0001,end);
    osc.connect(env);osc.onended=()=>{osc.disconnect();env.disconnect();};osc.start(start);osc.stop(end);
  }
  function event(kind,power=1,distance=0){
    const now=ctx.currentTime;
    if(!enabled || power<=0 || distance>65 || now<(cooldown[kind]||0))return;
    cooldown[kind]=now+(kind==='cheer'?1.8:kind==='gull'?1.1:.12);
    const level=Math.min(1,power)/(1+(distance/16)**2);
    if(kind==='cheer'){
      for(let i=0;i<4;i++){
        const at=now+i*.095,base=245+i*46;
        tone('triangle',at,at+.52,base,base*1.65,base*1.18,.09*level);
        tone('sine',at,at+.49,base*2,base*3.3,base*2.36,.033*level);
      }
      return;
    }
    if(kind==='shutter'){
      tone('square',now,now+.019,840,1320,350,.046*level);
      tone('triangle',now+.052,now+.083,630,910,220,.045*level);return;
    }
    if(kind==='gull'){
      const base=770+Math.random()*160;
      for(const delay of [0,.31])tone('triangle',now+delay,now+delay+.27,base,base*1.58,base*.76,.095*level);
    }else if(kind==='ball'){
      tone('sine',now,now+.16,205,142,64,.47*level);
    }else if(kind==='animal'){
      tone('sine',now,now+.23,132,79,38,.90*level);
      tone('triangle',now+.008,now+.095,248,152,68,.23*level);
    }else if(kind==='crash'){
      tone('sine',now,now+.23,115,72,34,.66*level);
      const env=gain(master,.0001),knock=filter(env,'bandpass',1050);
      const burst=source(surfBuffer,knock,false);
      env.gain.setValueAtTime(2*level,now);env.gain.exponentialRampToValueAtTime(.0001,now+.21);
      burst.onended=()=>{burst.disconnect();knock.disconnect();env.disconnect();};
      burst.start(now,Math.random());burst.stop(now+.22);
    }
  }
  function update(speed,load,shoreDistance,wash,time,birdDistance,stalled,forwardSpeed=speed,region='coast',positionZ=0,weather){
    if(!enabled)return;
    const now=ctx.currentTime,kmh=speed*.36;
    const shifts=load?[26,46,67,83]:[18,35,56,74];
    const previous=gear,reverse=forwardSpeed< -3;
    if(reverse || kmh<3)gear=0;
    else if(!stalled && now-shiftStart>.6){
      if(gear<4 && kmh>shifts[gear])gear++;
      else if(gear>0 && kmh<shifts[gear-1]-8)gear--;
    }
    const rpmFor=ratio=>Math.max(idle,Math.min(5100,kmh*26*ratio+(load?640:90)));
    const rpm=rpmFor(reverse?3.22:ratios[gear]);
    if(gear!==previous && !reverse && !stalled && kmh>4){
      shiftStart=now;
      shiftFrom=engineRpm;
    }
    const progress=Math.min(1,(now-shiftStart)/.28);
    const blend=progress*progress*(3-2*progress);
    engineRpm=shiftFrom+(rpm-shiftFrom)*blend;
    const transfer=1-.24*Math.sin(Math.PI*progress)**2;
    exhaust.setTargetAtTime(engineRpm/20,now,.035);
    bank.setTargetAtTime(engineRpm/40,now,.035);
    engineGain.gain.setTargetAtTime(stalled?0:(load?.58:.30)*transfer,now,.045);
    engineFilter.frequency.setTargetAtTime((load?580:330)+engineRpm*(load?.38:.20),now,.065);
    selectAmbience(region,now,time);
    const rural=region!=='coast';
    const proximity=rural?0:1/(1+Math.abs(shoreDistance)/30);
    surfGain.gain.setTargetAtTime((.3+wash*1.5)*proximity*(.66+.34*transfer),now,.22);
    surfFilter.frequency.setTargetAtTime(500+wash*2200,now,.28);
    const daylight=weather?.daylight??1,rain=weather?.rain??0;
    if(rural){
      const meadow=.7+.20*Math.sin(positionZ*.047)+.1*Math.sin(time*.58);
      insectGain.gain.setTargetAtTime((region==='ridge'?.045:.105)*meadow*daylight*(1-.94*rain),now,.3);
      cricketGain.gain.setTargetAtTime((1-daylight)*(region==='ridge'?.18:.28)*(1-.96*rain)*meadow,now,.4);
      if(time>=nextSong && daylight>.32 && rain<.48){
        trailSong(region,now);
        nextSong=time+(region==='ridge'?4.2:2.6)+Math.random()*3.5;
      }
    }else if(time>=nextCall && daylight>.25 && rain<.55){event('gull',.8,birdDistance);nextCall=time+3+Math.random()*4;}
  }
  let calls=null,loadingCalls=false,spoken=null,retryCallsAt=0;
  const voiceBus=gain(master,1.05);
  function prepareCalls(){
    if(calls || loadingCalls || ctx.currentTime<retryCallsAt)return;
    loadingCalls=true;
    fetch('rally-calls.wav?v=2').then(r=>{
      if(!r.ok)throw Error('Co-driver recording unavailable');
      return r.arrayBuffer();
    }).then(data=>ctx.decodeAudioData(data)).then(buffer=>{calls=buffer;})
      .catch(()=>{retryCallsAt=ctx.currentTime+5;}).finally(()=>{loadingCalls=false;});
  }
  function stopCall(){
    if(spoken){spoken.stop();spoken=null;}
  }
  function announce(index){
    if(!calls){prepareCalls();return false;}
    if(!enabled || spoken)return false;
    const voice=source(calls,voiceBus,false);
    spoken=voice;voice.onended=()=>{voice.disconnect();if(spoken===voice)spoken=null;};
    voice.start(0,index*2,1.65);return true;
  }
  return {ctx,event,prepareCalls,announce,stopCall,update,updateWeather,updateSiren,setEnabled(value){
    if(!value)stopCall();
    enabled=value;master.gain.setTargetAtTime(value?.65:0,ctx.currentTime,.035);
  }};
}
