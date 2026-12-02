import * as T from './vendor/three.module.js';

export function createRallyPhotos(renderer,scene,pause,resume){
  const button=document.querySelector('#view-photos'),dialog=document.querySelector('#rally-album');
  const picture=dialog.querySelector('img'),caption=dialog.querySelector('figcaption');
  const prev=dialog.querySelector('[data-prev]'),next=dialog.querySelector('[data-next]');
  const width=800,height=500,cam=new T.PerspectiveCamera(38,width/height,.09,350);
  let target=null,roll=[],selected=0,sequence=0,finished=false,version=0;
  function refresh(){
    const ready=roll.filter(photo=>photo.url);
    button.hidden=!finished || !ready.length;
    if(!dialog.open || !ready.length)return;
    selected=Math.min(selected,ready.length-1);
    const photo=ready[selected];picture.src=photo.url;picture.alt=photo.car+' passing spectator area '+photo.site;
    caption.textContent=photo.car+' · Spectator area '+photo.site+' · '+(selected+1)+' of '+ready.length;
    prev.disabled=selected===0;next.disabled=selected===ready.length-1;
  }
  button.onclick=()=>{pause();selected=0;dialog.showModal();refresh();};
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  dialog.onclose=resume;
  prev.onclick=()=>{selected--;refresh();};next.onclick=()=>{selected++;refresh();};
  dialog.onkeydown=e=>{
    if(e.key==='Escape')e.stopPropagation();
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();e.stopPropagation();(e.key==='ArrowLeft'?prev:next).click();
    }
  };
  function clear(){
    version++;for(const photo of roll)if(photo.url)URL.revokeObjectURL(photo.url);
    roll=[];sequence=0;finished=false;picture.removeAttribute('src');button.hidden=true;
  }
  async function capture(shot,car){
    if(finished)return;
    const run=version,photo={car,site:shot.site,number:++sequence,url:null};roll.push(photo);
    if(roll.length>96){const old=roll.shift();if(old.url)URL.revokeObjectURL(old.url);}
    target??=new T.WebGLRenderTarget(width,height,{colorSpace:T.SRGBColorSpace});
    const previous=renderer.getRenderTarget();
    const overlays=[scene.getObjectByName('Occluded driver outline'),scene.getObjectByName('Camera flashes')].filter(Boolean);
    const visible=overlays.map(o=>o.visible);
    const pixels=new Uint8Array(width*height*4);
    try{
      let read;
      try{
        cam.position.set(shot.x,shot.y,shot.z);
        cam.rotation.set(-shot.tilt,shot.yaw+Math.PI,0,'YXZ');
        const distance=cam.position.distanceTo(new T.Vector3(shot.carX,shot.carY,shot.carZ));
        cam.fov=T.MathUtils.clamp(2*Math.atan(4.2/distance)*180/Math.PI,18,60);cam.updateProjectionMatrix();
        overlays.forEach(o=>o.visible=false);
        renderer.setRenderTarget(target);renderer.render(scene,cam);
        read=renderer.readRenderTargetPixelsAsync(target,0,0,width,height,pixels);
      }finally{
        renderer.setRenderTarget(previous);overlays.forEach((o,i)=>o.visible=visible[i]);
      }
      await read;
      if(run!==version || !roll.includes(photo))return;
      const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
      const ctx=canvas.getContext('2d'),data=ctx.createImageData(width,height),stride=width*4;
      for(let y=0;y<height;y++)data.data.set(pixels.subarray((height-y-1)*stride,(height-y)*stride),y*stride);
      ctx.putImageData(data,0,0);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.88));
      if(blob && run===version && roll.includes(photo)){photo.url=URL.createObjectURL(blob);refresh();}
    }catch(error){console.warn('Stage photo could not be captured',error);}
  }
  return {capture,clear,finish(){if(!finished){finished=true;refresh();}}};
}
