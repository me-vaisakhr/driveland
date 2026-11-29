import * as T from './vendor/three.module.js';

// Traffic meshes store millimetre positions, packed normals and one finish per vertex.
async function decodeTraffic(url,finishes){
  const response=await fetch(url);
  if(!response.ok)throw new Error('Could not load '+url);
  const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
  const bytes=await new Response(stream).arrayBuffer(),view=new DataView(bytes);
  const count=view.getUint32(0,true),indices=view.getUint32(4,true);
  const positions=new Float32Array(count*3),normals=new Int8Array(count*3);
  const colors=new Float32Array(count*3),roughness=new Float32Array(count);
  for(let i=0;i<count;i++){
    const offset=8+i*10,finish=finishes[view.getUint8(offset+9)];
    for(let axis=0;axis<3;axis++){
      positions[i*3+axis]=view.getInt16(offset+axis*2,true)*.001;
      normals[i*3+axis]=view.getInt8(offset+6+axis);
      colors[i*3+axis]=finish[axis];
    }
    roughness[i]=finish[3];
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(positions,3));
  geometry.setAttribute('normal',new T.BufferAttribute(normals,3,true));
  geometry.setAttribute('color',new T.BufferAttribute(colors,3));
  geometry.setAttribute('surfaceRoughness',new T.BufferAttribute(roughness,1));
  geometry.setIndex(new T.BufferAttribute(new Uint16Array(bytes,8+count*10,indices),1));
  geometry.computeBoundingBox();
  geometry.translate(0,-geometry.boundingBox.min.y,0);
  return geometry;
}
const finishes=[0xd6dcdf,0x345b78,0xf0ece0,0x1d242b,0x172e3e,0xa8b1b4,0x80352d,0xd9e4e5,0xc24426,0x4b5051].map((hex,i)=>{
  const c=new T.Color(hex);
  return [c.r,c.g,c.b,[.64,.32,.38,.91,.18,.29,.25,.21,.28,.78][i]];
});

const truckFinishes=[0xe9e8d9,0x323837,0xffffff,0x242827,0x202324,0x707371,0xbc6940,0x8d9191,
  0xbfc4c5,0x334753,0x434342,0x363b3c,0x292c2d,0x3e4444,0x9bb6ba,0xfaaa2d,0x383c3d,
  0xac1b18,0x9ba0a1,0x242525,0xe9e9e3,0x263c43,0xfffcf3].map((hex,i)=>{
    const c=new T.Color(hex);
    return [c.r,c.g,c.b,[6,7,8,9,14,15,17,21,22].includes(i)?.25:.65];
  });
const jeepFinishes=truckFinishes.slice();
jeepFinishes[6]=[...new T.Color(0x28665c).toArray(),.25];
const commercialFinishes=[...finishes,...[0x20847d,0xe5b169].map(hex=>[...new T.Color(hex).toArray(),.39])];
const patrolFinishes=finishes.slice();
patrolFinishes[1]=[...new T.Color(0xf4f5ef).toArray(),.32];
export const detailedTraffic=[
  {name:'2020 Toyota Corolla',lampDepths:[-1.933,-1.932,2.004,2.004],category:'car',length:4.612,width:2.054,height:1.421,geometry:(light=false)=>decodeTraffic(light?corollaLight:corolla,finishes)},
  {name:'2020 Ford Transit',lampDepths:[-2.827,-2.827,3.156,3.156],category:'van',length:6.629,width:2.522,height:2.7,geometry:(light=false)=>decodeTraffic(light?transitLight:transit,finishes)},
  {name:'Toyota Hilux MK8',lampDepths:[-2.412,-2.408,2.577,2.577],category:'truck',length:5.33,width:2.117,height:1.91,geometry:(light=false)=>decodeTraffic(light?pickupLight:pickup,truckFinishes)},
  {name:'1987 Jeep Wrangler YJ',lampDepths:[-1.82,-1.82,1.779,1.779],category:'car',length:3.89,width:2.147,height:1.888,geometry:(light=false)=>decodeTraffic(light?cabrioLight:cabrio,jeepFinishes)},
  {name:'Village coach',lampDepths:[-5.581,-5.581,5.693,5.693],category:'bus',length:11.4,width:2.529,height:2.806,geometry:()=>decodeTraffic('bus-traffic.gz',commercialFinishes)},
  {name:'Moving truck',lampDepths:[-4.117,-4.117,4.258,4.258],category:'lorry',length:8.607,width:2.812,height:2.919,geometry:()=>decodeTraffic('lorry-traffic.gz',commercialFinishes)},
  {name:'Corolla Police',lampDepths:[-1.926,-1.924,2,2],category:'police',length:4.618,width:2.056,height:1.437,geometry:(light=false)=>decodeTraffic(light?corollaLight:corolla,patrolFinishes)},
];
const corolla='corolla-traffic.gz';
const transit='transit-traffic.gz';
const pickup='pickup-traffic.gz';
const cabrio='cabrio-traffic.gz';
const corollaLight='corollaLight-traffic.gz';
const transitLight='transitLight-traffic.gz';
const pickupLight='pickupLight-traffic.gz';
const cabrioLight='cabrioLight-traffic.gz';
