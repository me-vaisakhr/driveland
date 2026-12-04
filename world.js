import {stageHeight,createRallyStage} from './rally-stage.js';
export {createRallyStage};
import * as T from './vendor/three.module.js';
const gustClock={value:0},gustPower={value:.1},groundWet={value:0};
export function setTerrainWeather(time,wind,wet){
  gustClock.value=time;gustPower.value=.17+.83*wind;groundWet.value=wet;
}
function windInLeaves(shader){
  shader.uniforms.gustClock=gustClock;shader.uniforms.gustPower=gustPower;
  shader.vertexShader='uniform float gustClock,gustPower;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    #ifdef USE_INSTANCING
      vec2 stem=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xz;
      float swing=sin(dot(stem,vec2(.18,.11))-gustClock*1.7)+.32*sin(stem.x*.47-gustClock*2.8);
      transformed.x+=gustPower*max(0.,position.y)*(.05+.125*swing);
      transformed.z+=gustPower*max(0.,position.y)*(.018+.046*swing);
    #endif
  `);
}
function wetGround(shader){
  shader.uniforms.groundWet=groundWet;
  shader.fragmentShader='uniform float groundWet;\n'+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    roughnessFactor=mix(roughnessFactor,.34,groundWet*.8);
    diffuseColor.rgb*=1.-groundWet*.22;
  `);
}
export const coast=z=>21+7*Math.sin(z*.015)+3.5*Math.sin(z*.04);
// Local run-up distance from mean shoreline, in metres.
export function washOffset(z, time) {
  const pulse = .5 + .5 * Math.sin(time*.83 + z*.076 + .65*Math.sin(z*.21));
  return 1.1 - 6.4*pulse*pulse + .28*Math.sin(z*1.7 + time*.72);
}
export const washDistance = (x,z,time) => x-coast(z)-washOffset(z,time);
const beachHeight=(x,z)=>{const inland=coast(z)-x;return inland<0?-.035+inland*.07:.025+Math.min(1,inland/10)*.1+Math.pow(Math.max(0,inland-14)/38,1.25)*(.5+.5*Math.sin(z*.018+x*.035))*.6};
// Each ridge has a long approach and a steep lee face for a clean takeoff.
export const dunes=[[-8,-18,3],[-17,-54,4.2],[-22,32,3.4]];
function ridge(x,z,cx,cz,h){
  const width=Math.max(0,1-((x-cx)/8)**2);
  const t=(cz+12-z)/16;
  const profile=t<1?Math.max(0,t)**1.5:Math.max(0,1-(t-1)*3.3);
  return h*width*width*profile;
}
// Centre along the shore, half-width, approach, flat crest, exit and relief (metres).
const sandFeatures=[
  [-82,8,6,0,6,1.05],[-96,8,7,0,6,1.45],
  [-117,9,10,0,10,-1.65],[-143,9,14,5,12,3.2],
  [-176,10,12,1,12,-2.1],[-205,10,13,1,15,2.7]
];
function courseRelief(x,z){
  const lateral=Math.abs(x+8);
  if(lateral>=10 || z> -76 || z< -221)return 0;
  for(const [crest,width,approach,flat,exit,height] of sandFeatures){
    const distance=crest-z;
    if(lateral>=width || distance< -approach || distance>flat+exit)continue;
    const t=distance<0?1+distance/approach:distance<=flat?1:1-(distance-flat)/exit;
    return height*(.5-.5*Math.cos(Math.PI*t))*(.5+.5*Math.cos(Math.PI*lateral/width));
  }
  return 0;
}
export function terrainHeight(x,z){
  if(region==="stage")return stageHeight(x,z);
  if(region==="circuit")return 0;
  if(region!=='coast')return ruralHeight(x,z);
  return beachHeight(x,z)+courseRelief(x,z)+dunes.reduce((v,[cx,cz,h])=>v+ridge(x,z,cx,cz,h),0);
}
export function waterSurface(x,z,t){
  if(region==="stage" || region==="circuit")return -Infinity;
  if(region!=='coast'){
    const anchor=riverAnchor(z),distance=Math.abs(z-riverAxis(x,anchor));
    if(distance<=riverRadius(x,anchor))return riverLevel(x,anchor);
    const upstream=riverAxis(x,anchor)-riverRadius(x,anchor)-z;
    if(upstream>0 && upstream<36 && Math.abs(x-feederX(anchor,upstream))<feederWidth(upstream)){
      return feederSurface(x,anchor,upstream);
    }
    const field=paddyPlot(x,z);
    return field && field.edge>1.1?field.level+.14:-Infinity;
  }
  if(washDistance(x,z,t)<0)return -Infinity;
  const blend=(a,b)=>{const u=Math.max(0,Math.min(1,(x-coast(z)-a)/(b-a)));return u*u*(3-2*u)};
  return .19+.06*Math.sin(x*.7+z*.3-t*1.1)*blend(1,20)+.07*Math.sin(x*.21-t*.7)*blend(10,70);
}
const random=n=>{let x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x)};
// Photogrammetry from Poly Haven, Aerial Beach 01 (CC0).
function loadSand(file, colorSpace) {
  const texture = new T.TextureLoader().load(file);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(1300 / 17, 3600 / 17);
  texture.anisotropy = 4;
  texture.colorSpace = colorSpace;
  return texture;
}
export function createWorld(scene){const texture=loadSand('sand_diff.jpg', T.SRGBColorSpace),groundGeo=new T.PlaneGeometry(1300,3600,160,420);groundGeo.rotateX(-Math.PI/2);const pos=groundGeo.attributes.position;for(let i=0;i<pos.count;i++)pos.setY(i,beachHeight(pos.getX(i),pos.getZ(i)));groundGeo.computeVertexNormals();const material=new T.MeshStandardMaterial({map:texture,normalMap:loadSand('sand_nor_gl.jpg', T.NoColorSpace),normalScale:new T.Vector2(.7,.7),roughness:1,color:0xfff3d3});
material.onBeforeCompile=s=>{wetGround(s);s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vBeach;').replace('#include <begin_vertex>','#include <begin_vertex>\nvBeach=position;');s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vBeach;').replace('#include <color_fragment>',`#include <color_fragment>
float coastX=21.+7.*sin(vBeach.z*.015)+3.5*sin(vBeach.z*.04);
float wetness=1.-smoothstep(-1.,7.,coastX-vBeach.x);
diffuseColor.rgb*=mix(vec3(1.04,1.015,.97),vec3(.66,.69,.65),wetness*.72);`)};
// Replace the coarse beach cells under the course so the bowls are open.
const cellX=1300/160,cellZ=3600/420;
const minX=-3*cellX,maxX=cellX,minZ=-27*cellZ,maxZ=-8*cellZ;
const outside=[],indices=groundGeo.index.array;
for(let i=0;i<indices.length;i+=3){
  const a=indices[i],b=indices[i+1],c=indices[i+2];
  const x=(pos.getX(a)+pos.getX(b)+pos.getX(c))/3;
  const z=(pos.getZ(a)+pos.getZ(b)+pos.getZ(c))/3;
  if(x<minX || x>maxX || z<minZ || z>maxZ)outside.push(a,b,c);
}
groundGeo.setIndex(outside);
const course=new T.PlaneGeometry(maxX-minX,maxZ-minZ,48,228);
course.rotateX(-Math.PI/2);course.translate((minX+maxX)/2,0,(minZ+maxZ)/2);
const points=course.attributes.position;
for(let i=0;i<points.count;i++){
  const x=points.getX(i),z=points.getZ(i);
  let y=terrainHeight(x,z);
  // Match the adjacent coarse triangles exactly along the four seams.
  if(i%49===0 || i%49===48){
    const lo=Math.floor(z/cellZ)*cellZ;
    y=T.MathUtils.lerp(beachHeight(x,lo),beachHeight(x,lo+cellZ),(z-lo)/cellZ);
  }else if(i<49 || i>=points.count-49){
    const lo=Math.floor(x/cellX)*cellX;
    y=T.MathUtils.lerp(beachHeight(lo,z),beachHeight(lo+cellX,z),(x-lo)/cellX);
  }
  points.setY(i,y);course.attributes.uv.setXY(i,(x+650)/1300,(1800-z)/3600);
}
course.computeVertexNormals();
const run=new T.Mesh(course,material);run.receiveShadow=run.castShadow=true;scene.add(run);
const ground=new T.Mesh(groundGeo,material);ground.receiveShadow=true;scene.add(ground);
for(const [cx,cz,h] of dunes){
  const geo=new T.PlaneGeometry(16,23,48,72);geo.rotateX(-Math.PI/2);
  const vertices=geo.attributes.position,uv=geo.attributes.uv;
  for(let n=0;n<vertices.count;n++){
    const x=cx+vertices.getX(n),z=cz+1+vertices.getZ(n);
    vertices.setXYZ(n,x,terrainHeight(x,z)+.024,z);
    uv.setXY(n,(x+650)/1300,(1800-z)/3600);
  }
  geo.computeVertexNormals();const mound=new T.Mesh(geo,material);mound.castShadow=mound.receiveShadow=true;scene.add(mound);
}
const uniforms={uTime:{value:0},uCar:{value:new T.Vector2()},uSpeed:{value:0}};
const ocean=new T.Mesh(new T.PlaneGeometry(1900,3600,90,180),new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,vertexShader:`varying vec3 vWorld;uniform float uTime;
void main(){vec3 p=position;float z=-p.y;float c=21.+7.*sin(z*.015)+3.5*sin(z*.04);float d=max(0.,p.x-c);p.z=.19+sin(p.x*.7+z*.3-uTime*1.1)*.06*smoothstep(1.,20.,d)+sin(p.x*.21-uTime*.7)*.07*smoothstep(10.,70.,d);vWorld=vec3(p.x,p.z,z);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,fragmentShader:`precision highp float;varying vec3 vWorld;uniform float uTime;uniform vec2 uCar;uniform float uSpeed;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return noise(p)*.55+noise(p*2.03)*.25+noise(p*4.01)*.13+noise(p*8.01)*.07;}
void main(){vec2 p=vWorld.xz;float c=21.+7.*sin(p.y*.015)+3.5*sin(p.y*.04);float dist=p.x-c;float pulse=.5+.5*sin(uTime*.83+p.y*.076+.65*sin(p.y*.21));
float offset=1.1-6.4*pulse*pulse+.28*sin(p.y*1.7+uTime*.72);
float edge=dist-offset;if(edge<0.)discard;
vec3 shallow=vec3(.13,.43,.29),deep=vec3(.008,.072,.095);float depth=smoothstep(0.,43.,dist);vec3 col=mix(shallow,deep,depth);
float n=fbm(p*.23+vec2(uTime*.055,-uTime*.04));col+=vec3(.06,.12,.09)*(n-.5);
float caustic=pow(1.-abs(sin(p.x*1.9+sin(p.y*1.5)+uTime*.45)*sin(p.y*1.8+sin(p.x*1.3)-uTime*.35)),12.);col+=vec3(.025,.045,.025)*caustic*(1.-smoothstep(0.,18.,dist));
float phase=mod(dist*1.1+uTime*1.5+noise(vec2(p.y*.6,uTime*.08))*1.8+sin(p.y*.52)*.35,7.);float crest=(1.-smoothstep(.0,.8,phase))*(1.-smoothstep(10.,32.,dist));float broken=smoothstep(.26,.73,noise(p*3.+uTime*.1));float foam=crest*smoothstep(.31,.72,fbm(p*1.4+vec2(uTime*.18,0.)))*(.25+.75*broken)+smoothstep(.8,1.2,phase)*(1.-smoothstep(1.2,2.7,phase))*(1.-smoothstep(4.,15.,dist))*pow(noise(p*4.+uTime*.12),3.)*.5;float froth=fbm(p*2.2+vec2(uTime*.23,-uTime*.12));
float lip=(1.-smoothstep(.08,.6,edge))*smoothstep(.24,.66,froth);
float lace=1.-smoothstep(.018,.085,abs(froth-.51));
float film=(1.-smoothstep(.25,3.3,edge))*lace;
foam=max(foam*smoothstep(0.,3.,dist),max(lip,film*.84));
// Vary the surface slope with swell and crossing wind ripples.
float bend=noise(p*.19+vec2(uTime*.045,0.))*2.;
vec2 slope=vec2(.16,.045)*cos(dot(p,vec2(.91,.24))+uTime*1.25+bend)
          +vec2(.062,-.15)*cos(dot(p,vec2(2.3,-4.1))-uTime*1.85+bend)
          +vec2(.09,.035)*cos(dot(p,vec2(5.1,1.8))+uTime*2.2+bend);
vec3 normal=normalize(vec3(slope.x,1.,slope.y));
vec3 eye=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
float fresnel=.035+.65*pow(1.-max(0.,dot(normal,eye)),3.);
col=mix(col,vec3(.48,.66,.71),fresnel);
vec3 halfway=normalize(eye+normalize(vec3(-.7,.52,-.53)));
float glint=pow(max(0.,dot(normal,halfway)),96.);
col+=vec3(1.,.89,.66)*glint*(.11+.16*depth);
float wake=length(p-uCar);float wakeFoam=(1.-smoothstep(1.3,3.8,wake))*smoothstep(.6,1.6,wake)*min(uSpeed/90.,.5)*noise(p*5.+uTime*3.);foam=max(foam,wakeFoam);col=mix(col,vec3(.94,.97,.84),clamp(foam*.85,0.,.95));
gl_FragColor=vec4(col,smoothstep(0.,.13,edge)*max(foam*.96,mix(.18,.96,smoothstep(0.,5.,edge))));
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` }));ocean.rotation.x=-Math.PI/2;scene.add(ocean);
// Seeded tufts: tapered blades with sunlit faces and real cast shadows.
const bladeVertices=[],bladeColors=[];
for(let blade=0;blade<60;blade++){
  const angle=random(blade+70)*Math.PI*2, radius=random(blade+62)*.67;
  const dx=Math.cos(angle),dz=Math.sin(angle),x=dx*radius,z=dz*radius;
  const h=.45+random(blade+220)*1.05,lean=.22+radius*.8,w=.026+random(blade+88)*.055;
  const left=[x-w*dz,0,z+w*dx],right=[x+w*dz,0,z-w*dx];
  const mid=[x+dx*lean*.32,h*.64,z+dz*lean*.32];
  const ml=[mid[0]-dz*w*.65,mid[1],mid[2]+dx*w*.65],mr=[mid[0]+dz*w*.65,mid[1],mid[2]-dx*w*.65];
  for(const pt of [left,right,ml,right,mr,ml,ml,mr,[x+dx*lean+.18,h,z+dz*lean]]){
    bladeVertices.push(...pt);const t=pt[1]/h;
    bladeColors.push(.14+.45*t,.12+.32*t,.038+.13*t);
  }
}
const grassGeo=new T.BufferGeometry();
grassGeo.setAttribute('position',new T.Float32BufferAttribute(bladeVertices,3));
grassGeo.setAttribute('color',new T.Float32BufferAttribute(bladeColors,3));grassGeo.computeVertexNormals();
const grass=new T.Group(),grassMaterial=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:1});
// Bend only the blades beneath the vehicle. Use the same shape for their shadows.
const vehicleInverse={value:new T.Matrix4()}, footprint={value:new T.Vector2()};
function bendGrass(shader){
  windInLeaves(shader);
  shader.uniforms.vehicleInverse=vehicleInverse;
  shader.uniforms.footprint=footprint;
  shader.vertexShader='uniform mat4 vehicleInverse; uniform vec2 footprint;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    vec3 root=(vehicleInverse*modelMatrix*instanceMatrix*vec4(position.x,0.,position.z,1.)).xyz;
    vec2 outside=abs(root.xz)-footprint;
    float contact=(1.-smoothstep(-.08,.22,max(outside.x,outside.y)))*
                  smoothstep(-.95,-.1,root.y)*(1.-smoothstep(.45,1.,root.y));
    transformed.y*=1.-.97*contact;
  `);
}
grassMaterial.onBeforeCompile=bendGrass;
const grassDepth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide});
grassDepth.onBeforeCompile=bendGrass;
function updateGrass(vehicle){
  vehicle.group.updateWorldMatrix(true,false);
  vehicleInverse.value.copy(vehicle.group.matrixWorld).invert();
  footprint.value.set(vehicle.halfTrack+.12,vehicle.bodyHalfLength);
}
for(let tile=-28;tile<28;tile++){
  const patch=new T.InstancedMesh(grassGeo,grassMaterial,180),pose=new T.Object3D();
  for(let j=0;j<180;j++){
    const seed=tile*913+j,z=(tile+random(seed))*64;
    const band=10+Math.sin(z*.09)*2.5+Math.sin(z*.035)*4+(j%4===0?16:0);
    pose.position.set(coast(z)-band+(random(seed+400)-.5)*7,0,z);
    pose.position.y=terrainHeight(pose.position.x,z);
    pose.rotation.y=random(seed+820)*6.28;pose.scale.setScalar(.58+random(seed+170)*.9);
    pose.updateMatrix();patch.setMatrixAt(j,pose.matrix);
  }
  patch.customDepthMaterial=grassDepth;patch.castShadow=patch.receiveShadow=true;patch.computeBoundingSphere();grass.add(patch);
}
scene.add(grass);
// Small stones and shells.
const pebbleGeo=new T.IcosahedronGeometry(.14,0),pebbles=new T.InstancedMesh(pebbleGeo,new T.MeshStandardMaterial({color:0xc2b599,roughness:1}),600),matrix=new T.Matrix4();for(let i=0;i<600;i++){const z=(random(i+3)-.5)*900,x=coast(z)-3-random(i+5)*180;matrix.compose(new T.Vector3(x,terrainHeight(x,z)+.02,z),new T.Quaternion().setFromEuler(new T.Euler(i,i*.1,0)),new T.Vector3(1+random(i),.3+random(i+1),.8+random(i+2)));pebbles.setMatrixAt(i,matrix)}pebbles.receiveShadow=true;scene.add(pebbles);
return {uniforms,ground,ocean,grass,updateGrass};}

let region='coast';
// The radius varies around the lap to form a sweeper and a tightening hairpin.
const circuitRadius=a=>56+9*Math.sin(2*a)**2-12*Math.sin(a)**3;
function circuitPoint(a,offset=0){
  const r=circuitRadius(a)+offset;
  return [56-r*Math.cos(a),-1.38*r*Math.sin(a)];
}
// Arc length around the actual lap, including its tightening radius.
const lapDistances=[0];
for(let i=1;i<=240;i++){
  const [x,z]=circuitPoint(i*Math.PI/120),[px,pz]=circuitPoint((i-1)*Math.PI/120);
  lapDistances.push(lapDistances[i-1]+Math.hypot(x-px,z-pz));
}
export function circuitRemaining(angle){
  const sample=Math.max(0,Math.min(240,angle/(2*Math.PI)*240)),i=Math.floor(sample);
  return lapDistances[240]-T.MathUtils.lerp(lapDistances[i],lapDistances[Math.min(240,i+1)],sample-i);
}
export function circuitPosition(x,z){
  const angle=Math.atan2(-z/1.38,56-x);
  return {angle,offset:Math.hypot(56-x,z/1.38)-circuitRadius(angle)};
}
export function createDirtCircuit(){
  const group=new T.Group();
  const map=loadSand('trail_gravel.jpg',T.SRGBColorSpace);map.repeat.set(1,1);
  const turf=loadSand('trail_pasture.jpg',T.SRGBColorSpace);turf.repeat.set(400,400);
  const grass=new T.Mesh(new T.PlaneGeometry(4000,4000),new T.MeshStandardMaterial({map:turf,color:0x9aab76}));
  grass.rotation.x=-Math.PI/2;grass.position.y=-.025;grass.receiveShadow=true;group.add(grass);
  const p=[],uv=[],colors=[],indices=[];
  const verges=[-6.3,-5,-3,-1.3,1.3,3,5,6.3],tints=[0x766a47,0xaf8053,0xc79262,0xad7750,0xaf7952,0xc79262,0xaf8053,0x766a47];
  for(let i=0;i<=240;i++)for(let j=0;j<verges.length;j++){
    const a=i/240*Math.PI*2,[x,z]=circuitPoint(a,verges[j]);
    p.push(x,0,z);uv.push(x/7,z/7);colors.push(...new T.Color(tints[j]).toArray());
    const k=i*verges.length+j;
    if(i && j)indices.push(k-9,k-8,k,k-9,k,k-1);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(p,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));geometry.setIndex(indices);geometry.computeVertexNormals();
  const road=new T.Mesh(geometry,new T.MeshStandardMaterial({map,vertexColors:true,side:T.DoubleSide}));road.receiveShadow=true;group.add(road);
  const marker=new T.Object3D(),color=new T.Color();
  const posts=new T.InstancedMesh(new T.CylinderGeometry(.12,.14,.85,6),new T.MeshStandardMaterial(),72);
  for(let i=0;i<72;i++){
    const a=Math.floor(i/2)*Math.PI/18,[x,z]=circuitPoint(a,i%2?6.65:-6.65);
    marker.position.set(x,.42,z);marker.updateMatrix();posts.setMatrixAt(i,marker.matrix);
    posts.setColorAt(i,color.setHex(i%4<2?0xd85b2d:0xffe6ba));
  }
  group.add(posts);
  const line=new T.InstancedMesh(new T.BoxGeometry(.75,.025,.6),new T.MeshStandardMaterial(),32);
  for(let i=0;i<32;i++){
    const col=i%16,row=Math.floor(i/16);marker.position.set((col-7.5)*.75,.022,row*.6);marker.updateMatrix();
    line.setMatrixAt(i,marker.matrix);line.setColorAt(i,color.setHex((row+col)%2?0xeee0c1:0x302d28));
  }
  group.add(line);return group;
}

export function setRegion(key){region=key;}
// Choose a different adjacent landscape on every leg. The route stays
// deterministic in both directions without looping a fixed stretch of hills.
const sectionNames={
  country:['Hay meadows','Chalk downs','Red-earth lanes','Woodland hollow'],
  ridge:['Alpine meadow','Limestone pass','Red-rock bluff','Pine hollow']
};
function landscape(z){
  const t=(36-z)/88,leg=Math.floor(t),fraction=t-leg;
  const district=i=>{
    if(i===0)return 0;if(i===1)return 1;if(i===2)return 3;
    const pair=Math.floor(i/2);
    return (i%2===0?0:1)+2*Math.floor(random(pair*37+(i%2===0?2:11)+(region==='ridge'?5:0))*2);
  };
  const current=district(leg),before=district(leg-1);
  const blend=Math.min(1,fraction*4);return {current,before,blend:blend*blend*(3-2*blend)};
}
let villageRoute=null;
export function inVillage(x,z){
  return Math.abs(x-trailCenter(z))<42 && !!villageRoute?.nameAt(z);
}
export function trailSection(z){
  const village=villageRoute?.nameAt(z);if(village)return village;
  if(region==='country' && Math.abs(z-paddyCentre(z))<17 && landscape(paddyCentre(z)).current!==3)return 'Rice terraces';
  return sectionNames[region]?.[landscape(z).current]||'';
}
function rollingNoise(z,span,salt){
  const t=z/span,i=Math.floor(t),u=t-i,s=u*u*(3-2*u);
  return (1-s)*random(i+salt)+s*random(i+1+salt);
}
export function trailCenter(z){
  const ridge=region==='ridge',salt=ridge?379:571;
  return (rollingNoise(z,103,salt)-random(salt))*(ridge?49:35)+
    (rollingNoise(z,43,salt+90)-random(salt+90))*(ridge?18:10)+7*Math.sin(z*.021);
}
function ruralBaseHeight(x,z){
  const offset=x-trailCenter(z),ridge=region==='ridge';
  const hills=(ridge?8:3.8)*Math.sin(z*.023)+2.6*Math.sin(x*.032+z*.012)+1.5*Math.sin(z*.074+x*.011);
  const bank=Math.min(1,Math.abs(offset)/26);
  const land=landscape(z),rise=[1.0,4.5,3.2,-1.6];
  const relief=rise[land.before]+(rise[land.current]-rise[land.before])*land.blend;
  // Keep the driving corridor level with its original profile. Beyond it,
  // overlapping spurs join into a continuous range behind the road.
  const crest=(ridge?58:77)+13*Math.sin(z*.021)+8*Math.sin(z*.049+.6);
  const reach=Math.abs(offset-crest)/(ridge?48:58);
  const summit=Math.max(0,1-reach*reach);
  const peaks= Math.pow(.5+.5*Math.cos((z+28)*.056+.58*Math.sin(z*.031)),1.4);
  const range=summit*summit*(ridge?20+34*peaks:8+10*peaks)*
    T.MathUtils.smoothstep(offset,ridge?14:24,ridge?34:47);
  return range+hills+relief*(.45+bank)+3*(rollingNoise(z,90,170)-.5)+bank*bank*(ridge?10:3)*(1+Math.sin(x*.05-z*.014))+
    (ridge?.26:.09)*Math.sin(z*.39)*Math.cos(x*.21);
}
function riverAnchor(z){
  const first=region==='ridge'?-82:-61,spacing=region==='ridge'?326:282;
  return first+spacing*Math.round((z-first)/spacing);
}
function riverAxis(x,anchor){
  return anchor+7*Math.sin(x*.034+anchor*.023)+3*Math.sin(x*.072-anchor*.017);
}
function riverRadius(x,anchor){
  return (region==='ridge'?5.2:6.1)+.85*Math.sin(x*.031+anchor*.02);
}
export function riverBankDistance(x,z){
  const anchor=riverAnchor(z);
  return Math.abs(z-riverAxis(x,anchor))-riverRadius(x,anchor);
}
export function riverFordZ(z){
  const anchor=riverAnchor(z);
  let lo=anchor-10,hi=anchor+10;
  for(let i=0;i<14;i++){
    const mid=(lo+hi)*.5;
    if(mid<riverAxis(trailCenter(mid),anchor))lo=mid;else hi=mid;
  }
  return (lo+hi)*.5;
}
const riverLevels=new Map();
function riverLevel(x,anchor){
  const key=region+anchor;
  let height=riverLevels.get(key);
  if(height===undefined){
    const crossing=riverFordZ(anchor);
    height=ruralBaseHeight(trailCenter(crossing),crossing)-.35;
    if(riverLevels.size>=32)riverLevels.delete(riverLevels.keys().next().value);
    riverLevels.set(key,height);
  }
  return height-1.4*Math.tanh(x/160);
}
function ruralHeight(x,z){
  const natural=ruralBaseHeight(x,z),field=paddyPlot(x,z,32);
  let base=natural;
  if(field){
    const berm=.32*(1-T.MathUtils.smoothstep(Math.abs(field.edge),.22,1.65));
    // Blend the level terraces into the hillside over a broad approach.
    base=T.MathUtils.lerp(natural,field.level+berm,T.MathUtils.smoothstep(field.edge,-32,-.8));
  }
  const anchor=riverAnchor(z);
  if(Math.abs(z-anchor)>66)return base;
  const radius=riverRadius(x,anchor),bank=Math.abs(z-riverAxis(x,anchor))-radius;
  const apron=region==='ridge'?30:20;
  if(bank>=apron && (bank>42 || z>riverAxis(x,anchor) || Math.abs(x-feederX(anchor,bank))>11))return base;
  const level=riverLevel(x,anchor);
  if(bank<0){
    const offRoad=T.MathUtils.smoothstep(Math.abs(x-trailCenter(z)),4.5,18);
    const depth=(.32+2.38*offRoad)*T.MathUtils.smoothstep(-bank/radius,0,1);
    let plunge=0;
    if(bank>-5 && z<riverAxis(x,anchor)){
      const margin=Math.abs(x-feederX(anchor,0))-feederWidth(0);
      plunge=Math.min(0,T.MathUtils.lerp(-.36,.46,T.MathUtils.smoothstep(margin,-.88,1.05)))*
        T.MathUtils.smoothstep(bank,-5,0)*T.MathUtils.smoothstep(Math.abs(x-trailCenter(z)),8,14);
    }
    return level-depth+plunge;
  }
  const bed=level+Math.min(bank*.135,.76);
  const height=T.MathUtils.lerp(bed,base,T.MathUtils.smoothstep(bank,0,apron));
  if(z>riverAxis(x,anchor))return height;
  const across=Math.abs(x-feederX(anchor,bank));
  if(across>=11 || bank>=42)return height;
  const shelf=(1-T.MathUtils.smoothstep(across,4,11))*(1-T.MathUtils.smoothstep(bank,36,42))*
    T.MathUtils.smoothstep(Math.abs(x-trailCenter(z)),8,14);
  const width=feederWidth(bank),shore=across-width;
  const bottom=T.MathUtils.lerp(-.36,.46,T.MathUtils.smoothstep(shore,-.88,1.05));
  const bankRise=T.MathUtils.lerp(Math.min(0,bottom),bottom,T.MathUtils.smoothstep(bank,0,2));
  return T.MathUtils.lerp(height,feederSurface(x,anchor,bank)+bankRise,shelf);
}
function waterfallX(anchor){return trailCenter(anchor)+(region==='ridge'?22:19);}
function feederX(anchor,b){
  return waterfallX(anchor)+.21*Math.max(0,b)+1.9*Math.sin(b*.23)*T.MathUtils.smoothstep(b,0,8)+.42*Math.sin(b*.67);
}
function feederWidth(b){
  const head=Math.sqrt(Math.max(0,1-((b-29)/7)**2));
  const thread=(1.14+.27*Math.sin(b*.88)+.21*Math.cos(b*.41))*(region==='ridge'?1.26:1);
  return Math.max(thread*(1-T.MathUtils.smoothstep(b,31,36)),3.15*head);
}
function feederSurface(x,anchor,b){
  const drop=region==='ridge'?7.9:4.8;
  const lip=b+(.38*Math.sin(x*1.28)+.24*Math.cos(x*.74))*T.MathUtils.smoothstep(b,0,1)*(1-T.MathUtils.smoothstep(b,6,8));
  return riverLevel(x,anchor)+.054*Math.max(0,b)+drop*(.67*T.MathUtils.smoothstep(lip,.25,2.25)+.33*T.MathUtils.smoothstep(lip,4.3,5.7));
}
function riverMaterial(){
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{clock:{value:0},ridge:{value:0}},
    vertexShader:`
      attribute vec2 inlet;varying vec2 toInlet;
      varying vec3 streamPos;varying float bankDepth,waterColumn;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        streamPos=world.xyz;bankDepth=uv.y;waterColumn=uv.x;toInlet=world.xz-inlet;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`
      varying vec3 streamPos;varying vec2 toInlet;varying float bankDepth,waterColumn;
      uniform float clock,ridge;
      float waterHash(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));q+=dot(q,q.yzx+19.19);return fract((q.x+q.y)*q.z);}
      float softNoise(vec2 p){
        vec2 cell=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(waterHash(cell),waterHash(cell+vec2(1.,0.)),f.x),
          mix(waterHash(cell+vec2(0.,1.)),waterHash(cell+1.),f.x),f.y);
      }
      void main(){
        vec2 p=streamPos.xz;
        vec2 flow=p-vec2(clock*.47,0.);
        vec2 swirls=vec2(softNoise(flow*.19),softNoise(flow*.24+31.));
        vec2 surface=mat2(.81,.58,-.58,.81)*flow*1.1+2.3*swirls;
        float sweep=softNoise(surface*.39),detail=softNoise(surface);
        float nx=softNoise(surface+vec2(.23,0.))-detail,nz=softNoise(surface+vec2(0.,.23))-detail;
        vec2 impact=toInlet;float radius=length(impact*vec2(.84,1.));
        float eddy=softNoise(p*1.27+vec2(-clock*.32,clock*.14));
        float rings=sin(radius*5.-clock*3.9+1.8*eddy)*exp(-radius*.56)*smoothstep(.32,.81,radius);
        vec3 normal=normalize(vec3(.69*nx+impact.x*rings*.054,1.,.75*nz+impact.y*rings*.057));
        vec3 view=normalize(cameraPosition-streamPos);
        vec3 reflection=reflect(-view,normal);
        float fresnel=.16+.84*pow(1.-max(dot(view,normal),0.),3.);
        vec3 sky=mix(vec3(.22,.33,.31),vec3(.47,.66,.76),smoothstep(.10,.76,reflection.y));
        vec3 body=mix(vec3(.14,.27,.21),mix(vec3(.026,.16,.135),vec3(.027,.20,.23),ridge),smoothstep(.1,1.2,waterColumn));
        vec3 c=mix(body,sky,fresnel+.16*sweep);
        float glint=pow(max(dot(reflection,normalize(vec3(-.45,.56,-.69))),0.),50.);
        vec2 plume=impact-vec2(1.0,.20);
        float mixing=exp(-abs(plume.y)*.83-max(0.,plume.x)*.31-max(0.,-plume.x)*1.38);
        float air=(1.-smoothstep(.15,2.20,radius))*(.53+.55*eddy)
          +mixing*(1.-smoothstep(.025,.16,abs(detail-.53)))*.8;
        c=mix(c,vec3(.69,.76,.68),clamp(air,0.,.9));
        c+=glint*vec3(.25,.22,.14)+max(0.,rings)*.13;
        gl_FragColor=vec4(c,.46+.36*smoothstep(.08,1.45,waterColumn)+.15*clamp(air,0.,1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
}
function riverTile(ox,oz,size,material){
  const anchor=riverAnchor(oz),half=size/2;
  if(Math.abs(oz-anchor)>half+18)return;
  const points=[],coords=[],inlets=[],faces=[],across=6,columns=32;
  const impactX=feederX(anchor,-.5),impactZ=riverAxis(impactX,anchor)-riverRadius(impactX,anchor)+.95;
  for(let i=0;i<=columns;i++){
    const lx=-half+size*i/columns,x=ox+lx,axis=riverAxis(x,anchor),width=riverRadius(x,anchor);
    const y=riverLevel(x,anchor)+.018;
    for(let j=0;j<=across;j++){
      const z=T.MathUtils.clamp(axis+width*(2*j/across-1),oz-half,oz+half);
      points.push(lx,y,z-oz);coords.push(Math.max(0,y-ruralHeight(x,z)),Math.max(0,1-Math.abs(z-axis)/width));inlets.push(impactX,impactZ);
      if(i>0 && j>0){
        const d=i*(across+1)+j,c=d-1,b=d-(across+1),a=b-1;
        faces.push(a,b,c,c,b,d);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geo.setAttribute('inlet',new T.Float32BufferAttribute(inlets,2));
  geo.setAttribute('uv',new T.Float32BufferAttribute(coords,2));geo.setIndex(faces);
  const mesh=new T.Mesh(geo,material);mesh.name='River current';mesh.renderOrder=2;
  return mesh;
}
export function createTrails(scene,makeVillages){
  const root=new T.Group();scene.add(root);root.visible=false;
  const size=80,tiles=new Map(),seed=(x,z,i)=>random(x*5279+z*1357+i*17);
  // Forest Floor, Poly Haven (CC0). Tile UVs span exactly one terrain chunk.
  const soil=loadSand('trail_Diffuse.jpg',T.SRGBColorSpace);
  const relief=loadSand('trail_nor_gl.jpg',T.NoColorSpace);
  for(const tex of [soil,relief])tex.repeat.set(12,12);
  const earth=new T.MeshStandardMaterial({roughness:1,map:soil,normalMap:relief,normalScale:new T.Vector2(.48,.48)});
  const mountain={value:0};
  const stream=riverMaterial(),addPaddies=createPaddies(stream.uniforms.clock),addFerns=createForestFloor();
  // CC0 surface scans from Poly Haven: Gravel Road and Aerial Grass Rock.
  const gravel=loadSand('trail_gravel.jpg',T.SRGBColorSpace);
  const pasture=loadSand('trail_pasture.jpg',T.SRGBColorSpace);
  earth.onBeforeCompile=s=>{
    wetGround(s);
    s.uniforms.mountain=mountain;
    s.uniforms.roadScan={value:gravel};s.uniforms.grassScan={value:pasture};
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute vec4 routeProfile;attribute float riverShore;attribute vec2 feederBed;varying vec2 tributary;varying float bankOffset;varying vec4 routeData;varying vec3 land;').replace('#include <begin_vertex>','#include <begin_vertex>\nland=(modelMatrix*vec4(position,1.)).xyz;routeData=routeProfile;bankOffset=riverShore;tributary=feederBed;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
    varying vec3 land;varying vec4 routeData;varying vec2 tributary;varying float bankOffset;uniform float mountain;uniform sampler2D roadScan,grassScan;
    float hashLand(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.54);}
    float noiseLand(vec2 p){vec2 a=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hashLand(a),hashLand(a+vec2(1,0)),f.x),mix(hashLand(a+vec2(0,1)),hashLand(a+1.),f.x),f.y);}`)
    .replace('#include <color_fragment>',`#include <color_fragment>
    vec2 p=land.xz;float z=p.y;
    float center=routeData.x;float chalk=routeData.y,clay=routeData.z,woods=routeData.w;
    float d=abs(p.x-center);float fine=noiseLand(p*12.);float grain=noiseLand(p*2.5);
    float verge=noiseLand(p*.36);
    float wandering=.24*sin(z*.19)+.18*sin(z*.37);
    float lateral=p.x-center-wandering;
    float width=mix(3.25,2.35,mountain)+.68*sin(z*.055)+.42*sin(z*.113);
    width+=chalk*.8-woods*.45;
    float worn=1.-smoothstep(width-.68,width+.5,abs(lateral)+verge*.65);
    float rut=1.-smoothstep(.16,.65,abs(abs(lateral)-1.08)+.12*grain);
    float median=(1.-smoothstep(.12,.88,abs(lateral)))*smoothstep(.28,.70,noiseLand(vec2(z*.055,1.)));
    vec2 grassUV=p/14.;
    vec3 turf=texture2D(grassScan,grassUV).rgb;
    vec3 turf2=texture2D(grassScan,vec2(-grassUV.y,grassUV.x)*.61).rgb;
    turf=mix(turf,turf2,.25+.28*noiseLand(p*.054))*vec3(.88,1.08,.72);
    vec2 roadUV=vec2(lateral,z)*.42;
    vec3 aggregate=texture2D(roadScan,roadUV).rgb;
    float grit=dot(aggregate,vec3(.21,.72,.07));
    float litter=clamp(dot(diffuseColor.rgb,vec3(.21,.72,.07))*2.8,.42,1.65);
    float erosion=smoothstep(.59,.83,noiseLand(vec2(z*.38+lateral*.65,z*.14)));
    vec3 road=mix(vec3(.23,.135,.067)*litter,aggregate,mix(.33,.72,mountain)+.15*erosion);
    road=mix(road*(1.-.36*rut),turf,median*.67);
    vec3 outer=mix(turf,turf*.52+aggregate*.40,mountain*smoothstep(.35,.75,noiseLand(p*.13)));
    vec3 bedrock=vec3(.44,.455,.42)*(.48+1.35*grit+.16*noiseLand(vec2(lateral*1.8+z*.4,z*.1)));
    road=mix(road,bedrock*(.78-.31*rut)+vec3(.06,.042,.017)*rut,chalk*.94);
    road=mix(road,vec3(.44,.155,.065)*(.60+.75*litter)*(1.-rut*.27),clay*.9);
    road=mix(road,vec3(.12,.09,.055)*litter,woods*.75);
    float fieldRows=.5+.5*sin(p.x*1.3+p.y*.53+.45*verge);
    vec3 meadow=outer*vec3(1.26,1.34,.87)*(.85+.15*fieldRows);
    outer=mix(meadow,mix(outer,bedrock,.23+.30*verge),chalk);
    outer=mix(outer,vec3(.32,.17,.095)*(.65+.6*litter),clay*(.38+.48*erosion));
    outer=mix(outer,outer*vec3(.65,.77,.62),woods);
    diffuseColor.rgb=mix(outer,road,worn)*(.83+.24*grain+.09*fine);
    vec3 riverbed=aggregate*vec3(.72,.68,.56)+vec3(.038,.043,.035)*grain;
    diffuseColor.rgb=mix(diffuseColor.rgb,riverbed,1.-smoothstep(-.2,2.0,bankOffset+verge*.65));
    vec3 slope=normalize(cross(dFdx(land),dFdy(land)));
    float crag=mountain*smoothstep(15.,35.,p.x-center)*smoothstep(.18,.60,1.-abs(slope.y));
    vec3 slate=mix(vec3(.16,.19,.19),vec3(.43,.44,.40),grain)*(.72+.30*noiseLand(vec2(p.x*.35,land.y*1.9)));
    if(crag>.02){
      vec2 faceUV=mix(vec2(p.y,land.y),vec2(p.x,land.y),abs(slope.z))*.24;
      slate=mix(slate,texture2D(roadScan,faceUV).rgb*vec3(.94,1.02,1.04),.46);
    }
    diffuseColor.rgb=mix(diffuseColor.rgb,slate,crag*.9);
    float snow=mountain*smoothstep(44.,60.,land.y+6.*verge)*smoothstep(.37,.75,abs(slope.y));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.80,.79)*(.8+.2*grain),snow*.9);
    float ledge=1.-smoothstep(4.,11.,tributary.y);
    float gully=(1.-smoothstep(.0,1.45+4.*ledge,tributary.x+verge*.76))*
      smoothstep(-1.3,.10,tributary.y)*(1.-smoothstep(35.,38.,tributary.y));
    if(gully>.001){
      vec3 face=texture2D(roadScan,vec2(p.x*.35,land.y*.47+p.y*.12)).rgb;
      vec3 wetRock=vec3(.13,.137,.119)*(.60+1.7*dot(face,vec3(.26,.53,.21)));
      diffuseColor.rgb=mix(diffuseColor.rgb,mix(wetRock,riverbed,smoothstep(4.,14.,tributary.y)),gully*.94);
    }
    `);
  };
  // Each textured card depicts one leafy spray. Shared tree meshes keep the
  // draw count independent of the number of branches or trees in a chunk.
  function branchTexture(pine){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
    const ctx=canvas.getContext('2d');let n=pine?370:580;
    const rand=()=>random(++n);
    function twig(x,y,ex,ey,width,color){
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(ex,ey);ctx.stroke();
    }
    twig(127,255,130,19,4,pine?'#59563b':'#675841');
    for(let j=0;j<19;j++){
      const t=j/19,y=245-222*t,sign=j%2?1:-1;
      const spread=(pine?1-t*.8:Math.sin(.35+t*2.55))*(77+29*rand());
      const x=128+sign*spread,ey=y-25-rand()*32;
      twig(128,y,x,ey,2.8,'#5c583b');
      const count=pine?38:18;
      for(let k=0;k<count;k++){
        const f=rand(),lx=128+(x-128)*f,ly=y+(ey-y)*f;
        const side=k%2?1:-1,shade=Math.floor(24*rand());
        if(pine){
          const endX=lx+sign*(7+rand()*13),endY=ly+side*(7+rand()*15);
          twig(lx,ly,endX,endY,2.6,'rgb('+[69+shade,93+shade,58+shade]+')');
        }else{
          ctx.fillStyle='rgb('+[80+shade,103+shade,47+shade]+')';
          ctx.beginPath();ctx.ellipse(lx+side*(3+7*rand()),ly-3,4+rand()*3,7+rand()*4,sign*.65+side*.75,0,2*Math.PI);ctx.fill();
        }
      }
    }
    const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=2;return tex;
  }
  function forestTree(pine){
    const barkPos=[],barkIndex=[],leafPos=[],uv=[],leafIndex=[],colors=[];
    let n=pine?17:90;const rand=()=>random(++n);
    const origin=new T.Vector3(0,-.36,0),peak=new T.Vector3(.16,pine?8.2:6.2,-.11);
    function limb(base,tip,r0,r1){
      const axis=tip.clone().sub(base).normalize(),u=axis.clone().cross(new T.Vector3(0,0,1)).normalize(),v=axis.clone().cross(u);
      const start=barkPos.length/3;
      for(const [point,r] of [[base,r0],[tip,r1]])for(let k=0;k<6;k++){
        const angle=k*Math.PI/3;
        barkPos.push(...point.clone().addScaledVector(u,r*Math.cos(angle)).addScaledVector(v,r*Math.sin(angle)).toArray());
      }
      for(let k=0;k<6;k++){
        const a=start+k,b=start+(k+1)%6;barkIndex.push(a,b,a+6,b,b+6,a+6);
      }
    }
    function spray(base,tip,width,roll){
      const start=leafPos.length/3,delta=tip.clone().sub(base);
      const across=new T.Vector3(-delta.z,0,delta.x).normalize().multiplyScalar(width);
      across.y=roll*width;
      for(let row=0;row<3;row++){
        const t=row*.5,mid=base.clone().lerp(tip,t);
        mid.y+=row===1?(pine?.28:.38):0;
        const brightness=.68+.27*t+.09*rand();
        for(const side of [-1,1]){
          leafPos.push(...mid.clone().addScaledVector(across,side).toArray());
          uv.push((side+1)/2,t);colors.push(brightness,brightness,brightness);
        }
      }
      for(let k=0;k<4;k+=2)leafIndex.push(start+k,start+k+1,start+k+2,start+k+1,start+k+3,start+k+2);
    }
    limb(origin,peak,pine?.30:.36,.045);
    let owlBranch;
    const count=pine?43:16;
    for(let j=0;j<count;j++){
      const t=(j+.3)/count,theta=j*2.4+.48*rand();
      const base=origin.clone().lerp(peak,pine?.22+.76*t:.31+.55*t);
      const reach=(pine?2.55*(1-.9*t):2.55*(1-.48*t))*(.81+.35*rand());
      const end=base.clone().add(new T.Vector3(Math.cos(theta)*reach,pine?-.22+.48*t:1.0+1.1*rand(),Math.sin(theta)*reach));
      const fork=base.clone().lerp(end,.64);fork.y+=pine?.15:-.17;
      if(j===2)owlBranch=base.clone().lerp(fork,.88);
      limb(base,fork,pine?.065:.14*(1-.47*t),pine?.024:.063);
      for(let k=-1;k<=1;k++){
        const a=theta+k*.82,r=pine?.58*(1-.68*t):.94;
        const tip=end.clone().add(new T.Vector3(Math.cos(a)*r-Math.sin(theta)*k*r,pine?-.12:.55+.48*rand(),Math.sin(a)*r+Math.cos(theta)*k*r));
        spray(pine?base.clone().lerp(fork,.24):fork,tip,(pine?.62*(1-.65*t):1.06)*(.88+.2*rand()),k*.55+(rand()-.5)*.55);
      }
    }
    const bark=new T.BufferGeometry(),leaves=new T.BufferGeometry();
    bark.setAttribute('position',new T.Float32BufferAttribute(barkPos,3));bark.setIndex(barkIndex);bark.computeVertexNormals();
    leaves.setAttribute('position',new T.Float32BufferAttribute(leafPos,3));leaves.setIndex(leafIndex);
    leaves.setAttribute('uv',new T.Float32BufferAttribute(uv,2));leaves.setAttribute('color',new T.Float32BufferAttribute(colors,3));leaves.computeVertexNormals();
    const foliage=new T.MeshLambertMaterial({map:branchTexture(pine),side:T.DoubleSide,alphaTest:.32,vertexColors:true});
    foliage.onBeforeCompile=windInLeaves;
    return {bark,leaves,foliage,owlBranch};
  }
  const trees={country:forestTree(false),ridge:forestTree(true)};
  const wood=new T.MeshLambertMaterial({color:0x6a5948});
  const stone=new T.DodecahedronGeometry(1,0),rockMat=new T.MeshStandardMaterial({color:0x878375,roughness:1});
  const pose=new T.Object3D(),tint=new T.Color();
  const landmarks=createRouteLandmarks(),addVerge=createTrailVerge(),life=createRuralLife(),birds=createRuralBirds(root);
  const villages=makeVillages?.(root,{region:()=>region,trailCenter,terrain:ruralHeight,waterSurface,riverBankDistance,paddyContains,cottage:life.cottageMesh});
  villageRoute=villages;
  const addScenery=createScenicLandmarks(gravel);
  function* populate(ix,iz){
    const group=new T.Group(),ox=ix*size,oz=iz*size;
    const nearbyAnchor=riverAnchor(oz);
    const fineGrid=Math.abs(ox-waterfallX(nearbyAnchor)-4)<size/2+14 && Math.abs(oz-nearbyAnchor+20)<size/2+30;
    group.position.set(ox,0,oz);const geo=new T.PlaneGeometry(size,size,fineGrid?80:40,fineGrid?80:40);geo.rotateX(-Math.PI/2);
    const pos=geo.attributes.position,norm=geo.attributes.normal;
    const profiles=new Float32Array(pos.count*4),shores=new Float32Array(pos.count),feeder=new Float32Array(pos.count*2);
    for(let i=0;i<pos.count;i++){
      if(i%96===0)yield;
      const x=ox+pos.getX(i),z=oz+pos.getZ(i),field=paddyPlot(x,z,2);
      // Finer terrace geometry supplies the visible ground over these cells.
      const inset=field?.edge===undefined?0:.58*T.MathUtils.smoothstep(field.edge,-2,-.3);
      let elevation=ruralHeight(x,z)-inset;
      // Keep refined edge vertices on the neighbouring two-metre boundary.
      if(fineGrid && Math.abs(x-ox)===size/2 && Math.abs(z%2)===1)elevation=(ruralHeight(x,z-1)+ruralHeight(x,z+1))*.5-inset;
      if(fineGrid && Math.abs(z-oz)===size/2 && Math.abs(x%2)===1)elevation=(ruralHeight(x-1,z)+ruralHeight(x+1,z))*.5-inset;
      pos.setY(i,elevation);
      const land=landscape(z);profiles[i*4]=trailCenter(z);shores[i]=riverBankDistance(x,z);
      const bank=riverAxis(x,nearbyAnchor)-riverRadius(x,nearbyAnchor)-z;
      feeder[i*2]=Math.abs(x-feederX(nearbyAnchor,bank))-feederWidth(bank);feeder[i*2+1]=bank;
      for(let k=1;k<4;k++)profiles[i*4+k]=(land.current===k?land.blend:0)+(land.before===k?1-land.blend:0);
      const dx=ruralHeight(x-.25,z)-ruralHeight(x+.25,z),dz=ruralHeight(x,z-.25)-ruralHeight(x,z+.25);
      const n=Math.hypot(dx,.5,dz);norm.setXYZ(i,dx/n,.5/n,dz/n);
    }
    geo.setAttribute('routeProfile',new T.BufferAttribute(profiles,4));
    geo.setAttribute('riverShore',new T.BufferAttribute(shores,1));
    geo.setAttribute('feederBed',new T.BufferAttribute(feeder,2));
    const ground=new T.Mesh(geo,earth);ground.receiveShadow=true;group.add(ground);
    yield;
    const river=riverTile(ox,oz,size,stream);
    if(river)group.add(river);
    const tree=trees[region];
    const trunks=new T.InstancedMesh(tree.bark,wood,116),leaves=new T.InstancedMesh(tree.leaves,tree.foliage,116),rocks=new T.InstancedMesh(stone,rockMat,34);
    let owlPerch=null,perchScore=Infinity;
    const obstacles=[];let nt=0,nr=0;
    const townTile=[oz-size/2,oz,oz+size/2].some(z=>Math.abs(ox-trailCenter(z))<size/2+40 && villages?.reserves(trailCenter(z),z));
    yield;
    const holding=townTile?null:life.populate(group,ix,iz,size,obstacles);
    yield;
    const deer=townTile?null:life.woodland(group,ix,iz,size,obstacles);
    yield;
    const scenic=addScenery(group,ix,iz,size,obstacles,holding,deer);
    function place(mesh,id,x,y,z,sx,sy,sz,angle){
      pose.position.set(x,y,z);pose.scale.set(sx,sy,sz);pose.rotation.set(0,angle,0);pose.updateMatrix();mesh.setMatrixAt(id,pose.matrix);
    }
    for(let i=0;i<150;i++){
      if(i%32===0)yield;
      const r=k=>seed(ix,iz,i*19+k),x=(r(0)-.5)*size,z=(r(1)-.5)*size,wx=ox+x,wz=oz+z;
      const woods=landscape(wz).current===3,isTree=i<28 || i>=62;
      const feederBank=riverAxis(wx,nearbyAnchor)-riverRadius(wx,nearbyAnchor)-wz;
      if(feederBank>-1 && feederBank<36 && Math.abs(wx-feederX(nearbyAnchor,feederBank))<feederWidth(feederBank)+.8)continue;
      if(scenic?.excludes(wx,wz))continue;
      if((i>=62 && !woods) || paddyContains(wx,wz,1) || villages?.reserves(wx,wz))continue;
      if(woods && isTree && Math.abs(wx-trailCenter(wz))<(wx<trailCenter(wz)?10:7.5))continue;
      if(deer?.excludes(wx,wz))continue;
      if(Math.abs(wx-trailCenter(wz))<5 || holding?.excludes(wx,wz))continue;
      if(isTree && riverBankDistance(wx,wz)<1)continue;
      const h=ruralHeight(wx,wz),s=.65+r(2)*.8,angle=r(3)*6.28;
      if(isTree){
        if(region==='ridge' && h>39+8*r(10))continue;
        if(!woods && region==='country' && Math.sin(wx*.036+wz*.017)>.48)continue;
        const sapling=woods && i%5===0;
        const stature=s*(woods?(sapling?.53:1.42+.34*r(8)):1);
        const width=stature*(.87+.32*r(9))*(woods && !sapling && region==='country'?1.2:1);
        place(trunks,nt,x,h,z,width,stature,width,angle);
        place(leaves,nt,x,h,z,width,stature,width,angle);
        const score=Math.abs(wx-trailCenter(wz))+r(13)*8;
        if(!sapling && score<perchScore){
          const perch=tree.owlBranch.clone().applyMatrix4(pose.matrix);
          owlPerch={x:ox+perch.x,y:perch.y+.035*stature,z:oz+perch.z,phase:r(14)*6.28};
          perchScore=score;
        }
        leaves.setColorAt(nt++,tint.setRGB((sapling?1:.8)+.25*r(5),.83+.18*r(6),.71+.26*r(7)));
        obstacles.push({x:wx,z:wz,r:.25*width,top:h+4*stature,kind:'tree'});
      }else{
        const b=s*(region==='ridge'?1.15:.55);
        place(rocks,nr++,x,h+.12*b,z,1.5*b,.85*b,b,angle);
        obstacles.push({x:wx,z:wz,r:b,top:h+.85*b,kind:'rock'});
      }
    }
    const fieldGeometries=yield* addPaddies(group,ix,iz,size);
    if(!townTile){
      yield;
      addFerns(group,ix,iz,size,holding,deer);
      yield;
      landmarks(group,ix,iz,size,obstacles,holding);
      yield;
      addVerge(group,ox,oz,size);
    }
    trunks.count=nt;leaves.count=nt;rocks.count=nr;
    for(const mesh of [trunks,leaves,rocks]){mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);}
    return {group,geo,obstacles,ix,iz,holding,deer,river,fieldGeometries,scenic,owlPerch};
  }
  function remove(tile){tile.holding?.dispose();tile.deer?.dispose();tile.scenic?.dispose();root.remove(tile.group);tile.geo.dispose();tile.river?.geometry.dispose();for(const field of tile.fieldGeometries)field.dispose();for(const mesh of tile.group.children)if(mesh.isInstancedMesh)mesh.dispose();}
  let last='',pending=[],building=null;
  function publish(tile,time,x,z,weather){
    tile.holding?.update(time,x,z,null,weather);
    tile.deer?.update(time,x,z,null,weather);
    tiles.set(tile.ix+','+tile.iz,tile);
    root.add(tile.group);
  }
  function finish(iterator){
    let step;
    do{step=iterator.next();}while(!step.done);
    return step.value;
  }
  function update(x,z,time=0,vehicle=null,windStrength=.35,trafficLights=0,weather,driver){
    stream.uniforms.clock.value=time;
    stream.uniforms.ridge.value=Number(region==='ridge');
    birds.update(time,x,z,vehicle,weather,tiles.values());const caught=villages?.update(time,x,z,trafficLights,weather,driver);
    for(const tile of tiles.values()){tile.holding?.update(time,x,z,vehicle,weather);tile.deer?.update(time,x,z,vehicle,weather);tile.scenic?.update(time,windStrength);}
    const ix=Math.floor(x/size+.5),iz=Math.floor(z/size+.5),key=ix+','+iz;
    if(last!==key){
      last=key;pending=[];
      for(const [k,t] of tiles)if(Math.abs(ix-t.ix)>2||Math.abs(iz-t.iz)>2){remove(t);tiles.delete(k);}
      for(let j=iz-2;j<=iz+2;j++)for(let i=ix-2;i<=ix+2;i++){
        const key=i+','+j;
        if(!tiles.has(key) && key!==building?.key)pending.push({i,j,key});
      }
      pending.sort((a,b)=>Math.hypot(a.i*size-x,a.j*size-z)-Math.hypot(b.i*size-x,b.j*size-z));
    }
    const deadline=performance.now()+2;
    while(building||pending.length){
      if(!building){building=pending.shift();building.steps=populate(building.i,building.j);}
      const step=building.steps.next();
      if(step.done){
        if(Math.abs(ix-building.i)<=2 && Math.abs(iz-building.j)<=2)publish(step.value,time,x,z,weather);
        else remove(step.value);
        building=null;
        break;
      }
      if(performance.now()>=deadline)break;
    }
    return caught;
  }
  function select(active){
    villages?.clear();birds.select(active);
    if(building){remove(finish(building.steps));building=null;}
    for(const t of tiles.values())remove(t);
    tiles.clear();pending=[];last='';root.visible=active;mountain.value=Number(region==='ridge');
    if(active){
      for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)publish(finish(populate(i,j)),0,0,0);
      update(0,0);
    }
  }
  function collide(body,radius,hit){
    villages?.collide(body,radius,hit);
    const ix=Math.floor(body.x/size+.5),iz=Math.floor(body.z/size+.5);
    for(let j=iz-1;j<=iz+1;j++)for(let i=ix-1;i<=ix+1;i++)for(const o of tiles.get(i+','+j)?.obstacles||[]){
      const dx=body.x-o.x,dz=body.z-o.z,d=Math.hypot(dx,dz);
      if(d>=radius+o.r||body.bottom>o.top)continue;
      const nx=d?dx/d:1,nz=d?dz/d:0;body.x+=nx*(radius+o.r-d);body.z+=nz*(radius+o.r-d);
      const vn=body.vx*nx+body.vz*nz;if(vn>=0)continue;
      body.vx-=1.15*vn*nx;body.vz-=1.15*vn*nz;hit(o.x+nx*o.r,o.z+nz*o.r,nx,nz,-vn*.1,o,false);
    }
  }
  return {forest:{trees,wood,stone,rockMat,wetGround,verge:addVerge},select,update,collide,pursuitDistance:(x,z)=>villages?.pursuitDistance(x,z)??Infinity,stopPursuit:()=>villages?.stopPursuit(),visitTrafficWheels:(x,z,visit)=>villages?.visitTrafficWheels(x,z,visit),isPaved:(x,z)=>villages?.isPaved(x,z)??false};
}
// Tufts follow the outside of the tire lanes and break up the verge silhouette.
function createTrailVerge(){
  const verts=[],colors=[];
  for(let i=0;i<15;i++){
    const a=i*2.4,r=.24*random(i+45),x=Math.cos(a)*r,z=Math.sin(a)*r;
    const h=.16+.43*random(i+52),w=.018+.016*random(i+58);
    const dx=Math.cos(a),dz=Math.sin(a),lean=.26*random(i+81);
    verts.push(x-w*dz,0,z+w*dx,x+w*dz,0,z-w*dx,x+lean*dx,h,z+lean*dz);
    colors.push(.13,.16,.042,.18,.20,.052,.44,.45,.19);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const pose=new T.Object3D();
  function add(group,ox,oz,size){
    const grass=new T.InstancedMesh(geometry,material,180);let n=0;
    for(let i=0;i<180;i++){
      const salt=oz*17.31+i*3.14,z=oz+(random(salt)-.5)*size;
      const shoulder=(region==='ridge'?2.5:3.45)+.68*Math.sin(z*.055)+.42*Math.sin(z*.113);
      const x=trailCenter(z)+(i%2?1:-1)*(shoulder+random(salt+3)**2*4);
      if(Math.abs(x-ox)>=size/2 || riverBankDistance(x,z)<.25)continue;
      pose.position.set(x-ox,ruralHeight(x,z)-.03,z-oz);pose.rotation.y=random(salt+5)*6.28;
      pose.scale.setScalar(.8+1.15*random(salt+8));pose.updateMatrix();grass.setMatrixAt(n++,pose.matrix);
    }
    if(n){grass.count=n;grass.receiveShadow=true;group.add(grass);}else grass.dispose();
  }
  return Object.assign(add,{geometry,material});
}

function createRuralLife(){
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.94});
  const cube=new T.BoxGeometry(),sphere=new T.SphereGeometry(1,12,8),cone=new T.ConeGeometry(1,1,9);
  const pose=new T.Object3D(),vector=new T.Vector3(),normal=new T.Vector3(),nm=new T.Matrix3();
  const tint=new T.Color(),buildings=[],animalModels={};
  // Bake the architectural details into one shared mesh per building style.
  function builder(){
    const vertices=[],normals=[],colors=[];
    function part(shape,x,y,z,sx,sy,sz,color,rx=0,ry=0,rz=0){
      pose.position.set(x,y,z);pose.rotation.set(rx,ry,rz,'XYZ');pose.scale.set(sx,sy,sz);
      pose.updateMatrix();nm.getNormalMatrix(pose.matrix);tint.set(color);
      const p=shape.attributes.position,n=shape.attributes.normal;
      for(let j=0;j<(shape.index?.count??p.count);j++){
        const i=shape.index?shape.index.getX(j):j;
        vector.fromBufferAttribute(p,i).applyMatrix4(pose.matrix);
        normal.fromBufferAttribute(n,i).applyNormalMatrix(nm);
        vertices.push(vector.x,vector.y,vector.z);normals.push(normal.x,normal.y,normal.z);colors.push(tint.r,tint.g,tint.b);
      }
    }
    function finish(){
      const geometry=new T.BufferGeometry();
      for(const [key,data] of [['position',vertices],['normal',normals],['color',colors]])
        geometry.setAttribute(key,new T.Float32BufferAttribute(data,3));
      geometry.computeBoundingSphere();return geometry;
    }
    return {box:(...args)=>part(cube,...args),oval:(...args)=>part(sphere,...args),tip:(...args)=>part(cone,...args),finish};
  }
  function cottage(alpine,variant){
    const b=builder(),box=b.box;
    const plaster=alpine?[0x72513a,0x876044][variant]:[0xd9c6a2,0xd2d3bc][variant];
    const timber=alpine?0x44342c:0x6f6151,white=alpine?0xb59b78:0xece2ca;
    const tiles=alpine?0x515960:variant?0x626469:0x974f37;
    box(0,-1.85,0,8.1,4.7,5.9,0x787469);
    box(0,1.95,0,8,3.3,5.8,plaster);
    if(alpine)for(let i=0;i<13;i++)box(0,.49+i*.245,0,8.05,.048,5.85,0x58402e);
    for(const sign of [-1,1]){
      // Gable boards follow the end wall all the way up to the ridge.
      for(let i=0;i<23;i++){
        const z=(i-11)*.25,h=(2.95-Math.abs(z))*.61;
        box(sign*3.97,3.58+h/2,z,.11,h,.254,plaster);
      }
      box(0,4.42,sign*1.57,8.85,.16,3.79,tiles,sign*.545);
      box(0,3.48,sign*3.18,8.85,.22,.15,timber);
      for(let i=1;i<=8;i++){
        const z=i*.38;
        box(0,5.48-z*.606,sign*z,8.85,.055,.12,tiles,sign*.545);
      }
      for(const x of [-2.65,2.65]){
        box(x,2.1,sign*2.935,1.52,1.48,.13,timber);
        box(x,2.11,sign*3.01,1.31,1.28,.05,0x49656b);
        box(x,2.1,sign*3.045,.071,1.3,.06,white);
        box(x,2.1,sign*3.045,1.33,.07,.06,white);
        box(x,1.38,sign*3.01,1.68,.12,.28,white);
        for(const shutter of [-1,1])box(x+shutter*.92,2.1,sign*2.99,.32,1.41,.09,alpine?0x6a392b:0x586954);
      }
      box(sign*4.025,2.15,0,.11,1.46,1.1,timber);
      box(sign*4.095,2.15,0,.05,1.27,.91,0x587278);
      box(sign*4.14,2.15,0,.045,.065,.95,white);
    }
    box(0,5.47,0,8.95,.16,.22,tiles);
    box(2.08,5.22,-.68,.65,1.75,.68,0x8b6856);
    box(2.08,6.12,-.68,.82,.16,.84,0x6d5850);
    box(0,1.58,2.95,1.34,2.52,.14,timber);
    box(0,1.55,3.04,1.13,2.35,.07,alpine?0x553e2e:0x465d56);
    box(0,2.16,3.085,.72,.68,.04,0x728589);
    box(.39,1.45,3.11,.08,.09,.06,0xb99f60);
    box(0,2.9,3.62,2.4,.15,1.7,tiles,.16);
    for(const s of [-1,1])box(s*.99,1.48,4.24,.11,2.85,.11,timber);
    box(0,.17,3.54,2.45,.4,1.6,0x938a78);
    box(0,-.09,4.47,2.57,.34,.59,0x837b6f);
    return b.finish();
  }
  // The pivot of each head sits at the shoulder, allowing the muzzle to reach the grass.
  function sheep(part){
    const b=builder(),fur=0xdfd7bd,limb=0x695b4d;
    if(part==='head'){
      b.oval(.15,-.02,0,.24,.18,.16,limb);
      b.oval(.33,-.065,0,.23,.16,.14,limb);
      b.oval(.48,-.11,0,.12,.105,.105,0x50473e);
      b.oval(.21,.065,0,.19,.13,.16,fur);
      for(const s of [-1,1]){
        b.oval(.18,.035,s*.185,.118,.056,.122,0x8a7566,0,s*.4);
        b.oval(.37,-.013,s*.126,.024,.027,.018,0x25241e);
      }
    }else if(part==='leg'){
      b.oval(0,-.15,0,.074,.225,.074,limb);
      b.oval(.02,-.39,0,.054,.14,.055,limb);
      b.oval(.045,-.495,0,.08,.045,.06,0x443d34);
    }else{
      b.oval(0,.73,0,.61,.36,.32,fur);
      for(let i=0;i<14;i++){
        const a=i*2.4,x=(i%5-2)*.16;
        b.oval(x,.78+.17*Math.cos(a),.18*Math.sin(a),.29,.23,.19,i%3?fur:0xd8cfb5);
      }
      b.oval(-.54,.64,0,.095,.18,.09,fur,0,0,-.24);
    }
    return b.finish();
  }
  function deer(part){
    const b=builder(),coat=0x966746,flank=0xad7b50,belly=0xd5b991;
    const dark=0x553d31,cream=0xe1cead;
    if(part==='body'){
      b.oval(-.03,.96,0,.63,.285,.237,coat);
      b.oval(.28,.945,0,.292,.306,.235,flank);
      b.oval(-.38,.96,0,.305,.29,.243,flank);
      b.oval(-.02,.79,0,.44,.135,.183,belly);
      b.oval(-.544,1.008,0,.15,.183,.201,cream);
      b.oval(-.61,.97,0,.173,.071,.068,dark,0,0,.63);
      for(const side of [-1,1]){
        b.oval(-.37,.801,side*.151,.185,.209,.106,coat,0,0,-.21);
        b.oval(.33,.804,side*.15,.132,.201,.094,flank);
      }
    }else if(part==='head'){
      // The moving assembly includes the neck from the shoulder to the poll.
      b.oval(.101,.192,0,.306,.133,.139,flank,0,0,1.05);
      b.oval(.184,.268,0,.22,.094,.106,belly,0,0,1.01);
      b.oval(.248,.434,0,.196,.135,.12,coat,0,0,-.15);
      b.oval(.409,.398,0,.135,.084,.089,flank,0,0,-.23);
      b.oval(.429,.352,0,.114,.053,.073,cream,0,0,-.16);
      b.oval(.524,.382,0,.045,.05,.061,0x342d28);
      for(const s of [-1,1]){
        b.oval(.16,.564,s*.11,.061,.134,.044,coat,s*.69,0,.31);
        b.oval(.194,.574,s*.121,.031,.098,.029,0x594439,s*.69,0,.31);
        b.oval(.299,.457,s*.11,.029,.025,.016,0x251d18);
        b.oval(.302,.464,s*.122,.008,.008,.004,0xc6ba9e);
        b.oval(.105,.725,s*.178,.046,.30,.044,0xa1845d,s*.48,0,.33);
        b.oval(.028,.987,s*.315,.036,.18,.033,0xc7ae80,s*.34,0,.30);
        b.tip(.028,1.17,s*.375,.031,.14,.028,0xd9c393,s*.29);
        b.oval(.116,.995,s*.303,.031,.14,.031,0xc7ae80,s*.31,0,-.54);
        b.oval(.185,.843,s*.231,.033,.16,.030,0xc7ae80,s*.22,0,-.64);

      }
    }else{
      // A slight bend at the pastern breaks up the straight lower-leg silhouette.
      b.oval(-.027,-.113,0,.074,.173,.066,coat,0,0,-.16);
      b.oval(-.047,-.297,0,.044,.142,.043,flank,0,0,.08);
      b.oval(-.047,-.419,0,.052,.058,.046,dark);
      b.oval(-.037,-.522,0,.032,.123,.032,belly,0,0,.09);
      b.oval(-.009,-.621,0,.039,.055,.034,dark,0,0,.34);
      b.oval(.008,-.661,0,.060,.031,.043,0x3c332b);
    }
    return b.finish();
  }
  const profiles={
    sheep:{mass:62,head:[.39,.78],hip:[.34,.53,.17],run:4.5,reach:1.02},
    deer:{mass:92,head:[.42,1.04],hip:[.34,.69,.17],run:6.7,reach:1.65},
    cow:{mass:510,head:[.62,1.16],hip:[.53,.72,.25],run:4,reach:1.55},
    fox:{mass:6,head:[.38,.56],hip:[.29,.39,.12],run:6.5,reach:.78},
    bear:{mass:220,head:[.52,1.05],hip:[.44,.64,.23],run:6.9,reach:1.36},
    tiger:{mass:150,head:[.53,.88],hip:[.45,.54,.20],run:8,reach:1.13},
    monkey:{mass:8,head:[.22,.76],hip:[.21,.44,.12],run:5.2,reach:1.05}
  };
  function mammal(species,part){
    const b=builder(),o=b.oval;
    // Slim tapered pieces join the bent tail, horns and pointed ears.
    function segment(a,c,r,color){
      const v=new T.Vector3(c[0]-a[0],c[1]-a[1],c[2]-a[2]),len=v.length();
      const q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),v.normalize()),e=new T.Euler().setFromQuaternion(q);
      o((a[0]+c[0])/2,(a[1]+c[1])/2,(a[2]+c[2])/2,r,len*.53,r,color,e.x,e.y,e.z);
    }
    const black=0x2b2927,ivory=0xf0e9d6;
    if(species==='cow'){
      if(part==='body'){
        o(0,1,0,.84,.49,.39,ivory);o(-.32,.77,0,.27,.18,.18,0xdba799);
        for(const s of [-1,1]){
          o(-.38,1.04,s*.25,.38,.38,.17,black);o(.27,1.17,s*.25,.27,.29,.15,black);
          o(.56,.99,s*.18,.2,.25,.19,black);
        }
        segment([-.75,1.17,0],[-.9,.43,.07],.032,ivory);o(-.90,.43,.07,.066,.12,.063,black);
      }else if(part==='head'){
        o(.19,.05,0,.31,.25,.24,black);o(.35,.025,0,.17,.22,.18,ivory);
        o(.45,-.11,0,.15,.11,.20,0xc99587);
        for(const s of [-1,1]){
          o(.12,.14,s*.24,.13,.064,.13,black,0,s*.4);
          o(.32,.105,s*.166,.034,.034,.023,black);
          segment([.13,.21,s*.13],[.13,.29,s*.28],.047,0xc4ac83);
          segment([.13,.28,s*.27],[.16,.37,s*.31],.025,0xd9c8a3);
        }
      }else{
        o(0,-.15,0,.113,.22,.097,ivory);o(-.015,-.46,0,.063,.2,.056,black);
        o(.016,-.66,0,.095,.063,.071,black);
      }
    }else if(species==='fox'){
      const red=0xc65d2c;
      if(part==='body'){
        o(0,.55,0,.47,.22,.155,red);o(.07,.475,0,.28,.14,.143,ivory);
        o(-.65,.45,.02,.37,.126,.126,red,0,0,.26);o(-.956,.375,.02,.14,.095,.094,ivory,0,0,.26);
      }else if(part==='head'){
        o(.14,.074,0,.202,.156,.144,red);o(.29,.03,0,.177,.08,.088,ivory);
        o(.425,.046,0,.044,.044,.052,black);
        for(const s of [-1,1]){
          b.tip(.09,.23,s*.088,.085,.20,.08,red,s*.24);
          o(.234,.112,s*.11,.031,.023,.021,black);
        }
      }else{
        o(0,-.11,0,.055,.156,.048,red);o(.01,-.269,0,.043,.108,.039,black);o(.032,-.362,0,.058,.029,.042,black);
      }
    }else if(species==='bear'){
      const coat=0x654530,shoulder=0x765039;
      if(part==='body'){
        o(-.08,.9,0,.77,.46,.38,coat);o(.31,1.07,0,.40,.46,.35,shoulder);
        o(-.52,.92,0,.31,.41,.33,coat);o(-.76,.95,0,.10,.10,.09,coat);
      }else if(part==='head'){
        o(.22,.05,0,.29,.244,.215,coat);o(.46,-.01,0,.18,.128,.13,0xa78465);o(.602,.037,0,.07,.062,.087,black);
        for(const s of [-1,1]){
          o(.13,.246,s*.147,.09,.086,.056,coat);o(.151,.256,s*.177,.051,.046,.033,0x443025);
          o(.365,.104,s*.158,.028,.027,.025,black);
        }
      }else{
        o(-.012,-.19,0,.15,.275,.135,coat);o(.025,-.45,0,.108,.18,.105,coat);o(.09,-.586,0,.165,.073,.107,0x453122);
      }
    }else if(species==='tiger'){
      const orange=0xca792b;
      if(part==='body'){
        o(-.012,.82,0,.66,.307,.249,orange);o(0,.68,0,.51,.174,.22,ivory);
        for(const s of [-1,1])for(let i=0;i<7;i++){
          const x=-.49+i*.155,edge=.24*Math.sqrt(1-(x/.68)**2);
          o(x,.865,s*edge,.037,.177,.028,black,0,0,(i%2?.22:-.22));
        }
        const tail=[[-.59,.86,0],[-.79,.78,.03],[-1.01,.71,.07],[-1.2,.74,.12],[-1.35,.86,.14]];
        for(let i=1;i<tail.length;i++){segment(tail[i-1],tail[i],.066,orange);o(...tail[i],.05,.067,.063,black);}
      }else if(part==='head'){
        o(.17,.06,0,.247,.20,.2,orange);o(.34,-.02,0,.139,.091,.158,ivory);o(.424,.035,0,.052,.042,.069,black);
        for(const s of [-1,1]){
          o(.07,.215,s*.119,.073,.073,.048,black);o(.092,.223,s*.149,.041,.039,.025,ivory);
          o(.273,.102,s*.153,.035,.026,.021,black);
          o(.17,.012,s*.179,.026,.078,.023,black,0,0,-.4);
        }
      }else{
        o(0,-.13,0,.10,.198,.087,orange);o(.008,-.34,0,.066,.15,.061,orange);
        o(.012,-.33,0,.069,.030,.066,black);o(.047,-.491,0,.101,.059,.076,ivory);
      }
    }else{
      const coat=0x816142,skin=0xb78e68;
      if(part==='body'){
        o(0,.64,0,.32,.25,.176,coat,0,0,.23);o(.09,.58,0,.191,.161,.146,0xb39a73);
        const tail=[[-.28,.68,0],[-.45,.69,.02],[-.57,.84,.05],[-.66,1.02,.09],[-.62,1.12,.13]];
        for(let i=1;i<tail.length;i++)segment(tail[i-1],tail[i],.046-i*.004,coat);
      }else if(part==='head'){
        o(.095,.128,0,.16,.177,.143,coat);o(.185,.104,0,.102,.121,.123,skin);
        o(.252,.072,0,.065,.051,.085,0xa77a59);
        for(const s of [-1,1]){
          o(.058,.15,s*.138,.062,.067,.031,skin);o(.22,.151,s*.087,.026,.026,.021,black);
        }
      }else{
        segment([0,.017,0],[-.065,-.23,0],.067,coat);segment([-.067,-.208,0],[.028,-.395,0],.041,coat);
        o(.068,-.416,0,.073,.028,.047,skin);
      }
    }
    return b.finish();
  }
  const residents=new Set(),fallen=new Map();
  const predators=new Set(['fox','tiger','bear']);
  function nearestPrey(hunter){
    let target=null,best=24;
    for(const s of residents){
      if(s.mode==='dead' || (s.species!=='sheep' && !(hunter.species!=='fox' && s.species==='deer')))continue;
      const d=Math.hypot(hunter.x-s.x,hunter.z-s.z);
      if(d<best){best=d;target=s;}
    }
    return target;
  }
  function impact(s,t,nx,nz,speed,sourceMass,fatal){
    const profile=profiles[s.species],mass=profile.mass*s.scale**3;
    const share=sourceMass/(sourceMass+mass),push=Math.min(17,speed*share*(fatal?.57:.30));
    const len=Math.hypot(nx,nz);
    nx=len?nx/len:Math.cos(s.heading);nz=len?nz/len:-Math.sin(s.heading);
    const side=nx*Math.sin(s.heading)+nz*Math.cos(s.heading);
    s.impact={vx:nx*push,vz:nz*push,vy:fatal?Math.min(2.5,push*.19):0,y:ruralHeight(s.x,s.z),
      strength:Math.min(1,push/9),fore:nx*Math.cos(s.heading)-nz*Math.sin(s.heading),
      headAtHit:s.head,gazeAtHit:s.glance,strideAtHit:s.gait,landedAt:null,
      rollSide:side===0?(Math.sin(s.phase)>0?1:-1):Math.sign(side),
      spin:T.MathUtils.clamp(side*push*.23,-3.6,3.6),age:0,grounded:!fatal,settled:false};
    if(!fatal){s.staggerAt=t;s.staggerSide=s.impact.rollSide;s.staggerStrength=Math.min(.32,push*.12);return;}
    // Preserve the animal's travel before the strike as part of its momentum.
    s.impact.vx+=Math.cos(s.heading)*s.speed*.6;s.impact.vz-=Math.sin(s.heading)*s.speed*.6;
    s.mode='dead';s.speed=0;
    fallen.set(s.key,{x:s.x,z:s.z,heading:s.heading,impact:s.impact});
  }
  function advanceImpact(s,dt,obstacles){
    const m=s.impact;
    if(!m || m.settled || !dt)return;
    const steps=Math.ceil(dt/.018),h=dt/steps,dead=s.mode==='dead';
    for(let j=0;j<steps;j++){
      if(m.grounded){
        const gx=(ruralHeight(s.x+.25,s.z)-ruralHeight(s.x-.25,s.z))*2;
        const gz=(ruralHeight(s.x,s.z+.25)-ruralHeight(s.x,s.z-.25))*2;
        const den=1+gx*gx+gz*gz;
        m.vx-=9.81*gx/den*h;m.vz-=9.81*gz/den*h;
        const v=Math.hypot(m.vx,m.vz),friction=(dead?.73:1.1)*9.81/Math.sqrt(den);
        const drag=v?Math.max(0,1-friction*h/v):0;m.vx*=drag;m.vz*=drag;
      }
      let x=s.x+m.vx*h,z=s.z+m.vz*h;
      for(const o of obstacles){
        const dx=x-o.x,dz=z-o.z,r=o.r+profiles[s.species].hip[2]*s.scale,d=Math.hypot(dx,dz);
        if(d>=r||d===0||m.y>o.top)continue;
        const nx=dx/d,nz=dz/d,vn=m.vx*nx+m.vz*nz;
        if(vn<0){m.vx-=1.12*vn*nx;m.vz-=1.12*vn*nz;x=s.x+m.vx*h;z=s.z+m.vz*h;}
      }
      s.x=x;s.z=z;const floor=ruralHeight(x,z);
      if(m.grounded)m.y=floor;
      else{
        m.vy-=9.81*h;m.y+=m.vy*h;
        if(m.y<=floor){m.landedAt=m.age;m.y=floor;m.grounded=true;m.vy=0;m.vx*=.80;m.vz*=.80;}
      }
      if(dead){s.heading+=m.spin*h;m.spin*=Math.exp(-(m.grounded?5:.8)*h);}
      m.age+=h;
      if(m.grounded && Math.hypot(m.vx,m.vz)<.045 && (!dead||m.age>(m.landedAt??0)+1.15)){
        m.settled=true;m.vx=m.vz=m.spin=0;break;
      }
    }
    if(dead){const record=fallen.get(s.key);Object.assign(record,{x:s.x,z:s.z,heading:s.heading});}
    else if(m.settled)s.impact=null;
  }
  // Closest points on a vehicle rectangle and the animal's oriented torso
  // capsule. Coordinates here are local to the vehicle at one sweep instant.
  function footprintContact(s,v,f){
    const x=v.x0+(v.x1-v.x0)*f,z=v.z0+(v.z1-v.z0)*f;
    const a=(v.a0??0)+(v.turn??0)*f,c=Math.cos(a),sin=Math.sin(a);
    const w=v.width??v.radius,front=v.front??v.radius,rear=v.rear??v.radius;
    const cx=(s.x-x)*c+(s.z-z)*sin,cz=-(s.x-x)*sin+(s.z-z)*c;
    const lying=s.mode==='dead'&&s.impact?.settled;
    const r=(lying?.32:profiles[s.species].hip[2]*1.42)*s.scale;
    const extent=profiles[s.species].hip[0]*1.15*s.scale;
    if(Math.abs(cx)>w+extent+r || cz < -front-extent-r || cz>rear+extent+r)return;
    const angle=s.heading+a,ex=extent*Math.cos(angle),ez=-extent*Math.sin(angle);
    const ax=cx-ex,az=cz-ez,hx=2*ex,hz=2*ez,den=hx*hx+hz*hz;
    let best=Infinity,px=0,pz=0,qx=0,qz=0;
    function candidate(u){
      const tx=ax+hx*u,tz=az+hz*u;
      const rx=T.MathUtils.clamp(tx,-w,w),rz=T.MathUtils.clamp(tz,-front,rear);
      const d=(tx-rx)**2+(tz-rz)**2;
      if(d<best){best=d;px=tx;pz=tz;qx=rx;qz=rz;}
    }
    candidate(0);candidate(1);
    for(const edge of [-w,w]){
      if(Math.abs(hx)>.00001)candidate(T.MathUtils.clamp((edge-ax)/hx,0,1));
      for(const tip of [-front,rear])candidate(T.MathUtils.clamp(((edge-ax)*hx+(tip-az)*hz)/(den||1),0,1));
    }
    if(Math.abs(hz)>.00001)for(const tip of [-front,rear])candidate(T.MathUtils.clamp((tip-az)/hz,0,1));
    if(best>r*r)return;
    const floor=ruralHeight(s.x,s.z),base=(v.bottom0??v.bottom)+f*(v.bottom-(v.bottom0??v.bottom));
    const under=base+qx*Math.sin(v.roll??0)-qz*Math.sin(v.pitch??0);
    const top=(s.impact?.y??floor)+(lying?.46:profiles[s.species].reach)*s.scale;
    if(under>top || base+2.3<floor)return;
    const dist=Math.sqrt(best);let nx,nz,depth=r-dist;
    if(dist>.00001){nx=(px-qx)/dist;nz=(pz-qz)/dist;}
    else{
      const gap=[px+w,w-px,pz+front,rear-pz],side=gap.indexOf(Math.min(...gap));
      nx=side===0?-1:side===1?1:0;nz=side===2?-1:side===3?1:0;
      depth=r+gap[side];qx=px+nx*gap[side];qz=pz+nz*gap[side];
    }
    return {nx:nx*c-nz*sin,nz:nx*sin+nz*c,x:x+qx*c-qz*sin,z:z+qx*sin+qz*c,
      localX:qx,localZ:qz,localNX:nx,localNZ:nz,depth};
  }
  function vehicleContact(s,v,t){
    if(!v || v.speed<.12)return;
    const vx=v.x1-v.x0,vz=v.z1-v.z0,travel=Math.hypot(vx,vz);
    const bodyRadius=Math.hypot(v.width??v.radius,Math.max(v.front??v.radius,v.rear??v.radius));
    if(Math.hypot(s.x-v.x1,s.z-v.z1)>travel+bodyRadius+2.3*s.scale)return;
    const reach=travel+bodyRadius*Math.abs(v.turn??0),steps=Math.max(1,Math.ceil(reach/.21));
    let first=null,end=null;
    for(let i=0;i<=steps;i++){
      const contact=footprintContact(s,v,i/steps);
      if(contact&&!first)first=contact;
      if(i===steps)end=contact;
    }
    if(!first)return;
    const previous=s.lastTouch??-Infinity;s.lastTouch=t;
    const dx=travel?vx/travel:first.nx,dz=travel?vz/travel:first.nz;
    const normalShare=Math.max(0,dx*first.nx+dz*first.nz);
    const speed=v.speed*(.42+.58*normalShare),fatal=speed>=10;
    const fresh=t-previous>.18,dead=s.mode==='dead';
    if(end && !fresh){
      // Keep a body at the moving bumper while the two footprints still overlap.
      const separate=Math.min(end.depth,Math.max(.25,reach+.12));
      s.x+=end.nx*separate;s.z+=end.nz*separate;
      if(dead){const record=fallen.get(s.key);record.x=s.x;record.z=s.z;
        if(s.impact.grounded)s.impact.y=ruralHeight(s.x,s.z);}
    }
    if(!fresh && (dead||!fatal))return;
    const mass=profiles[s.species].mass*s.scale**3;
    v.onContact?.({...first,species:s.species,mass,speed,drive:speed/v.speed,dead});
    if(dead){
      const old=s.impact;
      impact(s,t,dx+first.nx*.32,dz+first.nz*.32,speed,v.mass??1450,true);
      s.impact.rollSide=old.rollSide;s.impact.wasDown=true;
      return;
    }
    impact(s,t,dx+first.nx*.32,dz+first.nz*.32,speed,v.mass??1450,fatal);
    if(!fatal){s.mode='flee';s.since=t;s.safe=0;s.avoidCarUntil=t+2.4;}
  }
  function predatorCourse(s,t,px,pz){
    const atHome=Math.hypot(s.x-s.homeX,s.z-s.homeZ),carRange=Math.hypot(px-s.x,pz-s.z);
    if(t<s.cooldown || atHome>40 || t-s.huntSince>6.5){
      if(s.mode==='hunt'||s.mode==='chase'){s.cooldown=t+9;s.mode='return';}
      s.huntSince=t;
      return null;
    }
    let prey=null,goalX,goalZ,mode;
    if(s.species==='bear' && carRange<19 && atHome<32){
      goalX=px;goalZ=pz;mode='chase';
    }else{
      prey=nearestPrey(s);
      if(!prey)return null;
      goalX=prey.x;goalZ=prey.z;mode='hunt';
    }
    if(s.mode!==mode){s.huntSince=t;s.mode=mode;}
    const dx=goalX-s.x,dz=goalZ-s.z,d=Math.hypot(dx,dz);
    if(prey){
      prey.threat=s;prey.threatUntil=t+1.1;
      if(d<.72*s.scale && t-s.huntSince>.65){impact(prey,t,dx,dz,Math.max(2.8,s.speed),profiles[s.species].mass*s.scale**3,true);s.cooldown=t+14;s.mode='return';return null;}
    }
    return {heading:Math.atan2(-dz,dx),speed:mode==='chase'?Math.min(7,Math.max(0,(d-2.5)*1.5)):profiles[s.species].run};
  }
  const walkFeet=[0,.50,.75,.25],trotFeet=[0,.50,.50,0],boundFeet=[0,.12,.53,.66];
  const turns=[0,.38,-.38,.78,-.78,1.28,-1.28,1.92,-1.92,2.58,-2.58,Math.PI];
  function clearStep(s,x,z,nearby){
    if(riverBankDistance(x,z)<1.4 || paddyContains(x,z,.45))return false;
    const dx=x-s.x,dz=z-s.z,span=dx*dx+dz*dz;
    for(const o of nearby){
      const rx=o.x-s.x,rz=o.z-s.z,u=span?Math.min(1,(rx*dx+rz*dz)/span):0;
      if(u<=0)continue;
      const r=o.r+profiles[s.species].hip[2]*s.scale+.12;
      if((rx-dx*u)**2+(rz-dz*u)**2<r*r)return false;
    }
    return true;
  }
  function createHerd(species,group,animals,ox,oz,obstacles){
    const isDeer=species==='deer',profile=profiles[species],predator=predators.has(species);
    const geometries=animalModels[species]??=['body','head','leg'].map(part=>isDeer?deer(part):species==='sheep'?sheep(part):mammal(species,part));
    const meshes=geometries.map((geometry,k)=>{
      const mesh=new T.InstancedMesh(geometry,material,animals.length*(k===2?4:1));
      mesh.name=species+' '+['bodies','heads','legs'][k];
      mesh.castShadow=mesh.receiveShadow=true;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);group.add(mesh);return mesh;
    });
    for(const s of animals){
      const key=[region,species,s.x,s.z].join('/');
      Object.assign(s,{key,species,homeX:s.x,homeZ:s.z,mode:'graze',since:0,safe:0,speed:0,
        cooldown:0,huntSince:0,threatUntil:0,avoidCarUntil:0,glance:0,alarmUntil:0,scanAt:-1,nearby:[],r:profile.hip[2]*s.scale+.10,gait:s.phase,head:isDeer?-.15:-.8});
      const old=fallen.get(key);
      if(old)Object.assign(s,old,{mode:'dead',head:-.2});
      residents.add(s);
    }
    const limb=new T.Object3D(),matrix=new T.Matrix4(),up=new T.Vector3(0,1,0),terrainTilt=new T.Quaternion();
    const foot=new T.Vector3(),legDir=new T.Vector3(),down=new T.Vector3(0,-1,0),inverseBody=new T.Matrix4();
    let last,lastBounds=-Infinity;
    function update(t,px,pz,vehicle,weather){
      for(const s of animals)vehicleContact(s,vehicle,t);
      const close=animals.some(s=>(px-s.x)**2+(pz-s.z)**2<55**2);
      if(last!==undefined && t>=last && (t===last || (!close && t-last<.065)))return;
      if(last!==undefined && animals.every(s=>Math.hypot(px-s.x,pz-s.z)>95 && (s.mode==='graze'||s.mode==='dead'&&s.impact?.settled)))return;
      const dt=Math.min(.12,Math.max(0,t-(last??t)));last=t;
      animals.forEach((s,i)=>{
        const oldMode=s.mode;
        const threat=s.threatUntil>t && s.threat && s.threat.mode!=='dead'?s.threat:null;
        const sharedAlarm=!threat && t<s.alarmUntil && t>=s.alarmAt;
        const dangerX=threat?.x??(sharedAlarm?s.dangerX:px),dangerZ=threat?.z??(sharedAlarm?s.dangerZ:pz);
        const dx=s.x-dangerX,dz=s.z-dangerZ,d=Math.hypot(dx,dz),alert=isDeer?16:13,flight=isDeer?8.2:7.7;
        const dead=s.mode==='dead';
        const pursue=predator && !dead && t>=s.avoidCarUntil && Math.hypot(px-s.x,pz-s.z)<65?predatorCourse(s,t,px,pz):null;
        if(!dead && !pursue && (s.mode==='hunt'||s.mode==='chase'))s.mode='return';
        if(!dead && (threat||sharedAlarm)){s.mode='flee';s.safe=0;}
        const homeClear=Math.hypot(s.homeX-px,s.homeZ-pz)>alert+4;
        if(!pursue && (s.mode==='graze'||s.mode==='return') && d<alert){s.mode='alert';s.since=t;}
        if(s.mode==='alert'){
          if(d<4 || (d<flight && t-s.since>.9+.24*Math.sin(s.phase))){s.mode='flee';s.safe=0;}
          else if(d>alert+2)s.mode='graze';
        }
        if(s.mode==='flee'){
          s.safe=d>alert+6?s.safe+dt:0;
          if(s.safe>.9){s.mode=homeClear?'return':'wait';}
        }
        if(s.mode==='wait'){
          if(d<alert){s.mode='flee';s.safe=0;}
          else if(homeClear)s.mode='return';
        }
        if(!predator && !sharedAlarm && oldMode!=='flee' && s.mode==='flee'){
          for(const mate of animals){
            if(mate===s || mate.mode==='dead' || Math.hypot(s.x-mate.x,s.z-mate.z)>8)continue;
            mate.alarmAt=t+.12+.16*(1+Math.sin(mate.phase));mate.alarmUntil=t+2.1;
            mate.dangerX=dangerX;mate.dangerZ=dangerZ;
          }
        }
        const homeDistance=Math.hypot(s.homeX-s.x,s.homeZ-s.z);
        if(s.mode==='return' && homeDistance<.65)s.mode='graze';
        let targetSpeed=0,heading=s.heading;
        if(pursue){targetSpeed=pursue.speed;heading=pursue.heading;}
        else if(s.mode==='flee'){
          targetSpeed=profile.run*s.scale;
          heading=d>.01?Math.atan2(-dz,dx)+.14*Math.sin(s.phase):s.heading;
        }else if(s.mode==='return'){
          targetSpeed=Math.min(isDeer?2.15:1.65,homeDistance);heading=Math.atan2(s.z-s.homeZ,s.homeX-s.x);
        }
        const attention=t*(.75+.17*Math.sin(s.phase))+s.phase*2.17;
        const forage=Math.sin(attention*.48)+.45*Math.sin(attention*1.14);
        const storm=(weather?.rain??0)>.48+.07*Math.sin(s.phase) || (weather?.wind??0)>.76+.04*Math.sin(s.phase);
        const resting=s.mode==='graze' && (storm || ((weather?.daylight??1)<.20 && ['sheep','cow','monkey'].includes(species)));
        if(resting && storm){
          // Pick shelter within the animal's home range. Keep its normal escape response.
          if(s.shelter===undefined){
            let nearest=22;
            s.shelter=null;
            for(const o of obstacles){
              if(o.kind!=='tree' && o.kind!=='house')continue;
              const dx=s.homeX-o.x,dz=s.homeZ-o.z,d=Math.hypot(dx,dz);
              if(d<.1 || d>=nearest)continue;
              const margin=o.r+1.3+s.scale,tx=o.x+dx/d*margin,tz=o.z+dz/d*margin;
              if(riverBankDistance(tx,tz)<2 || paddyContains(tx,tz,.6) || Math.abs(tx-trailCenter(tz))<5)continue;
              nearest=d;s.shelter={x:tx,z:tz};
            }
          }
          if(s.shelter){
            const dx=s.shelter.x-s.x,dz=s.shelter.z-s.z,dist=Math.hypot(dx,dz);
            if(dist>.75){targetSpeed=Math.min(1.35,dist*.55);heading=Math.atan2(-dz,dx);}
          }
        }else if(!resting && s.mode==='graze' && (species==='monkey'||forage>.46)){
          const curious=species==='monkey',range=curious?2.1:predator?1.5:.70;
          const tx=s.homeX+range*Math.sin(attention*.52),tz=s.homeZ+range*.67*Math.cos(attention*.63);
          const dist=Math.hypot(tx-s.x,tz-s.z);
          if(dist>.09){
            targetSpeed=Math.min(curious?1.55:predator?.78:.48,dist*1.8);heading=Math.atan2(s.z-tz,tx-s.x);
          }
        }
        if(targetSpeed || s.speed>.05){
          if(t>=s.scanAt){
            s.scanAt=t+.21+.06*(1+Math.sin(s.phase));s.nearby.length=0;
            for(const o of obstacles)if((o.x-s.x)**2+(o.z-s.z)**2<(o.r+6)**2)s.nearby.push(o);
            for(const n of residents){
              if(n===s || (n.x-s.x)**2+(n.z-s.z)**2>16 || n===threat || (pursue&&n.threat===s))continue;
              s.nearby.push(n);
            }
          }
          const step=Math.max(.55,targetSpeed*.38),preferred=Math.sin(s.phase)<0?-1:1;
          const clear=turns.find(offset=>{
            const a=heading+preferred*offset;
            return clearStep(s,s.x+step*Math.cos(a),s.z-step*Math.sin(a),s.nearby);
          });
          if(clear===undefined)targetSpeed=0;else heading+=preferred*clear;
          const delta=Math.atan2(Math.sin(heading-s.heading),Math.cos(heading-s.heading));
          const maxTurn=(species==='cow'?2.8:species==='bear'?3.6:5.7)*dt;
          s.heading+=T.MathUtils.clamp(delta*(1-Math.exp(-8*dt)),-maxTurn,maxTurn);
          targetSpeed*=Math.max(0,Math.cos(delta));
        }
        s.speed+=(targetSpeed-s.speed)*(1-Math.exp(-6*dt));
        const nx=s.x+Math.cos(s.heading)*s.speed*dt,nz=s.z-Math.sin(s.heading)*s.speed*dt;
        if(s.speed>.015 && clearStep(s,nx,nz,s.nearby)){s.x=nx;s.z=nz;}else s.speed=0;
        const pace=T.MathUtils.smoothstep(s.speed,.7*s.scale,2.8*s.scale);
        const stride=profile.hip[1]*s.scale*(1.65+1.6*pace)*(1+.055*Math.sin(s.phase));
        s.gait+=s.speed*dt/stride*2*Math.PI;
        advanceImpact(s,dt,obstacles);
        const moving=Math.min(1,s.speed/2),beat=t*.65+s.phase;
        const ground=ruralHeight(s.x,s.z),bob=dead?0:moving*(species==='monkey'?.11:.031)*Math.sin(s.gait*2)+.008*Math.sin(attention*1.7);

        pose.position.set(s.x-ox,ground+bob,s.z-oz);pose.rotation.set(0,s.heading,0,'YXZ');
        if(!dead){
          if(s.floorX===undefined || (s.floorX-s.x)**2+(s.floorZ-s.z)**2>.0225){
            normal.set(ruralHeight(s.x-.32,s.z)-ruralHeight(s.x+.32,s.z),.64,
              ruralHeight(s.x,s.z-.32)-ruralHeight(s.x,s.z+.32)).normalize();
            if(!s.floorNormal)s.floorNormal=new T.Vector3();
            s.floorNormal.copy(normal);s.floorX=s.x;s.floorZ=s.z;
          }
          terrainTilt.setFromUnitVectors(up,s.floorNormal);pose.quaternion.premultiply(terrainTilt);
        }
        const m=s.impact;
        const fall=dead?(m.wasDown?1:T.MathUtils.smoothstep(m.age,0,.62-.23*m.strength)):0;
        // Angular follow-through starts again at ground contact and dies out at rest.
        const landing=dead && m.landedAt!==null?m.age-m.landedAt:0;
        const recoil=dead && !m.settled?Math.sin(landing*14)*Math.exp(-landing*5)*m.strength:0;
        const staggerAge=t-(s.staggerAt??-10);
        const stagger=!dead && staggerAge>=0 && staggerAge<.65?s.staggerStrength*Math.sin(staggerAge*11)*Math.exp(-staggerAge*6):0;
        if(stagger)pose.rotateX(stagger*s.staggerSide);
        if(dead){
          const roll=m.rollSide*((1.48+.09*Math.sin(s.phase))*fall+.24*recoil);
          pose.rotation.set(roll,s.heading,m.fore*(.28*Math.sin(fall*Math.PI)*m.strength+.13*recoil),'YXZ');
          // Align a resting body with the actual hillside. Rotate about the
          // torso, so its centre follows the impact trajectory through the fall.
          if(m.grounded){
            normal.set(ruralHeight(s.x-.25,s.z)-ruralHeight(s.x+.25,s.z),.5,
              ruralHeight(s.x,s.z-.25)-ruralHeight(s.x,s.z+.25)).normalize();
            terrainTilt.setFromUnitVectors(up,normal);pose.quaternion.premultiply(terrainTilt);
          }
          const pivot=profile.head[1]*.9*s.scale,rest=profile.hip[2]*1.56*s.scale;
          vector.set(0,pivot,0).applyQuaternion(pose.quaternion);
          pose.position.x-=vector.x;pose.position.z-=vector.z;
          pose.position.y=m.y+(1-fall)*pivot+fall*rest-vector.y;
        }
        pose.scale.setScalar(s.scale);pose.updateMatrix();
        meshes[0].setMatrixAt(i,pose.matrix);
        const looking=s.mode==='alert'||s.mode==='flee';
        const browsing=species==='sheep'||species==='cow';
        const biting=s.mode==='graze'&&forage<.43;
        const raised=dead?-.2:resting?-.30:looking?.31:pursue||s.mode==='return'?-.08:
          browsing?(biting?-1.02+.12*Math.sin(attention*3.1):-.16+.12*Math.sin(attention)):
          isDeer?(biting?-1.58+.12*Math.sin(attention*2):.12):species==='monkey'?.22*Math.sin(attention*1.2):
          -.10-.18*Math.max(0,Math.sin(attention));
        if(dead){
          s.head=T.MathUtils.lerp(m.headAtHit,-.38+.14*Math.sin(s.phase),fall)-m.fore*(.36*Math.sin(fall*Math.PI)+.24*recoil);
        }else s.head+=(raised-s.head)*(1-Math.exp(-10*dt));
        let glance=dead?0:.27*Math.sin(attention*.78)+.09*Math.sin(attention*2.22);
        if(s.mode==='alert')glance=T.MathUtils.clamp(Math.atan2(Math.sin(Math.atan2(dz,-dx)-s.heading),Math.cos(Math.atan2(dz,-dx)-s.heading)),-.85,.85);
        s.glance=dead?T.MathUtils.lerp(m.gazeAtHit,-m.rollSide*.35,fall)+m.rollSide*.18*recoil:s.glance+(glance-s.glance)*(1-Math.exp(-7*dt));
        const dip=!dead && (browsing||isDeer)?T.MathUtils.smoothstep(-s.head,.25,1.22)*.25:0;
        limb.position.set(profile.head[0],profile.head[1]-dip,0);
        limb.scale.set(1,1,1);limb.rotation.set(0,s.glance,s.head-stagger*.65);
        limb.updateMatrix();meshes[1].setMatrixAt(i,matrix.multiplyMatrices(pose.matrix,limb.matrix));
        const fastFeet=isDeer||species==='fox'||species==='tiger'||species==='monkey'?boundFeet:trotFeet;
        const stance=.66-.19*pace,motion=T.MathUtils.smoothstep(s.speed,0,.44);
        if(!dead)inverseBody.copy(pose.matrix).invert();
        for(let j=0;j<4;j++){
          limb.position.set((j<2?1:-1)*profile.hip[0],profile.hip[1],(j%2?1:-1)*profile.hip[2]);
          limb.scale.set(1,1,1);limb.rotation.set(0,0,0);
          if(!dead){
            const phase=(s.gait/(2*Math.PI)+walkFeet[j]+(fastFeet[j]-walkFeet[j])*pace)%1;
            const swing=T.MathUtils.clamp((phase-stance)/(1-stance),0,1);
            const arc=phase<stance?.5-phase/stance:-.5+swing*swing*(3-2*swing);
            const reach=arc*stance*stride/s.scale*motion;
            const lift=Math.sin(Math.PI*swing)*(.10+.17*pace)*motion;
            foot.set(limb.position.x+reach,0,limb.position.z).applyMatrix4(pose.matrix);
            foot.y=ruralHeight(ox+foot.x,oz+foot.z)+lift*s.scale;
            foot.applyMatrix4(inverseBody);legDir.subVectors(foot,limb.position);
            limb.scale.y=legDir.length()/profile.hip[1];
            limb.quaternion.setFromUnitVectors(down,legDir.normalize());
          }else{
            const side=j%2?1:-1,front=j<2?1:-1;
            const phase=m.strideAtHit+walkFeet[j]*2*Math.PI;
            const trailing=.33*Math.sin(phase)*Math.sin(Math.PI*fall);
            const fold=.42+.20*Math.sin(s.phase+j*1.7)+(side===m.rollSide?.28:0);
            limb.rotation.set(m.rollSide*(fold*fall+.22*recoil),0,
              front*(.40+.25*Math.cos(phase))*fall+trailing-m.fore*.26*recoil);
          }
          limb.updateMatrix();meshes[2].setMatrixAt(i*4+j,matrix.multiplyMatrices(pose.matrix,limb.matrix));
        }
      });
      for(const mesh of meshes){
        mesh.instanceMatrix.needsUpdate=true;
        if(t<lastBounds || t-lastBounds>.24){mesh.computeBoundingSphere();mesh.boundingSphere.radius+=4;}
      }
      if(t<lastBounds || t-lastBounds>.24)lastBounds=t;
    }
    update(0,1e8,1e8);return {update,dispose:()=>{for(const s of animals)residents.delete(s);}};
  }
  function populate(group,ix,iz,size,obstacles){
    const alpine=region==='ridge',ox=ix*size,oz=iz*size,code=ix*851+iz*647+(alpine?19:1);
    const rnd=i=>random(code+i*13);
    if(ix===0 ? iz!==0 && rnd(1)>(alpine?.28:.55) : rnd(1)>(alpine?.11:.22))return;
    const side=rnd(4)>.5?1:-1;
    let plot,best=Infinity;
    for(let k=0;k<19;k++){
      const x=ix===0?trailCenter(oz)+(17+8*rnd(k+5))*side:ox+(rnd(k+5)-.5)*29;
      const z=oz+(iz===0&&ix===0?-12:0)+(rnd(k+30)-.5)*28;
      if(Math.abs(x-ox)>size/2-12 || Math.abs(x-trailCenter(z))<15 || riverBankDistance(x,z)<9 || paddyContains(x,z,6))continue;
      if(roadsideClearings(iz,size).some(c=>Math.hypot(c.x-x,c.z-z)<10))continue;
      const corners=[[-5,-5],[5,5],[-5,5],[5,-5]].map(([a,b])=>ruralHeight(x+a,z+b));
      const spread=Math.max(...corners)-Math.min(...corners);
      if(spread<best){best=spread;plot={x,z,foot:Math.max(...corners)-.25};}
    }
    if(!plot)return;
    const {x,z,foot}=plot,angle=Math.atan2(trailCenter(z)-x,0)+(rnd(69)-.5)*.45;
    const ci=(alpine?2:0)+(rnd(66)>.5?1:0);
    const house=new T.Mesh(buildings[ci]??=cottage(alpine,ci%2),material);
    house.position.set(x-ox,foot,z-oz);house.rotation.y=angle;house.castShadow=house.receiveShadow=true;group.add(house);
    for(const a of [-2.5,0,2.5])for(const b of [-1.5,1.5])
      obstacles.push({x:x+a*Math.cos(angle)+b*Math.sin(angle),z:z-a*Math.sin(angle)+b*Math.cos(angle),r:1.7,top:foot+4.5,kind:'house'});
    const pastureZ=z+(z>oz?-1:1)*14,pastureX=x,count=alpine?3:5;
    const flock=[];
    for(let i=0;i<count;i++){
      const px=pastureX+(rnd(70+i)-.5)*10,pz=pastureZ+(rnd(80+i)-.5)*8;
      if(Math.abs(px-trailCenter(pz))<7 || riverBankDistance(px,pz)<3 || paddyContains(px,pz,1))continue;
      flock.push({x:px,z:pz,phase:rnd(90+i)*6.28,heading:rnd(100+i)*6.28,scale:.88+.27*rnd(110+i)});
    }
    const sheepHerd=flock.length?createHerd('sheep',group,flock,ox,oz,obstacles):null;
    return {update:(t,px,pz,v,w)=>sheepHerd?.update(t,px,pz,v,w),dispose:()=>sheepHerd?.dispose(),excludes:(wx,wz)=>Math.hypot(wx-x,wz-z)<10||Math.hypot(wx-pastureX,wz-pastureZ)<10};
  }
  // Resolve both verges in world coordinates before any tile claims them.
  // A neighboring tile can then reserve the same clearing for its trees.
  const roadsideCache=new Map();
  function roadsideClearings(iz,size){
    const key=region+':'+size+':'+iz;
    if(roadsideCache.has(key))return roadsideCache.get(key);
    const oz=iz*size,seed=iz*353+(region==='ridge'?37:11),clearings=[];
    for(const lane of [-1,1]){
      const species=(lane<0)===(region==='ridge')?'deer':'sheep';
      const preferred=random(seed+lane*151)>.5?1:-1;
      const middle=oz+lane*(iz===0?12:19),count=species==='deer'?3:4;
      let best=null,bestScore=Infinity;
      for(const dz of [0,-4,4,-9,9,-14,14])for(const side of [preferred,-preferred]){
        const z=middle+dz,x=trailCenter(z)+side*9.6,owner=Math.floor(x/size+.5);
        if(riverBankDistance(x,z)<7||Math.abs(z-oz)>size*.5-6)continue;
        if(clearings.some(c=>Math.hypot(c.x-x,c.z-z)<14))continue;
        const cameraOffset=.81*(x-trailCenter(oz)-3)+.58*(z-oz+5);
        const score=Math.max(0,Math.abs(cameraOffset)-5)*1.2+Math.abs(dz)*.22+(side===preferred?0:1)
          +Math.abs(ruralHeight(x,z)-ruralHeight(trailCenter(z),z))*.27;
        if(score>=bestScore)continue;
        const herd=[];
        for(let i=0;i<count;i++){
          const az=z+(i-(count-1)*.5)*2.8;
          const ax=trailCenter(az)+side*(8.1+(i%2)*2.5+random(seed+i+lane)*.8);
          if(Math.floor(ax/size+.5)!==owner || Math.floor(az/size+.5)!==iz || riverBankDistance(ax,az)<3)break;
          herd.push({x:ax,z:az,phase:random(seed+lane*12+i*5)*6.28,
            heading:(i%3===0?Math.PI:0)-.8+random(seed+lane*66+i)*.52,
            scale:(species==='deer'?1.38:1.23)+random(seed+lane*91+i)*.16});
        }
        if(herd.length===count){bestScore=score;best={x,z,owner,species,herd};}
      }
      if(best)clearings.push(best);
    }
    if(roadsideCache.size>=64)roadsideCache.delete(roadsideCache.keys().next().value);
    roadsideCache.set(key,clearings);
    return clearings;
  }
  function woodland(group,ix,iz,size,obstacles){
    const ox=ix*size,oz=iz*size,clearings=roadsideClearings(iz,size);
    const herds=[];
    for(const c of clearings){
      if(c.owner===ix)herds.push(createHerd(c.species,group,c.herd.map(s=>({...s})),ox,oz,obstacles));
    }
    // Place the companion species on the next strip of dry verge. Group
    // ownership follows the actual position, including at a chunk boundary.
    const patches=[];
    for(const c of clearings){
      const wooded=landscape(c.z).current===3,pasture=region==='country'&&!wooded;
      const additions=[];
      if(c.species==='sheep' && pasture){
        additions.push(['cow',2,1.3]);if(iz%3===0)additions.push(['fox',1,1.07]);
      }
      if(c.species==='sheep' && wooded && region==='country')additions.push(['monkey',3,1.08]);
      if(c.species==='deer' && wooded && region==='country')additions.push(['tiger',1,1.36]);
      if(c.species==='deer' && region==='ridge' && (wooded||iz%4===0))additions.push(['bear',1,1.43]);
      for(let n=0;n<additions.length;n++){
        const [species,count,scale]=additions[n];
        for(const shift of [6,-6,11,-11,15,-15]){
          const z=c.z+shift*(n===0?1:-1);
          if(Math.abs(z-oz)>size*.5-5)continue;
          const sign=Math.sign(c.x-trailCenter(c.z))||1;
          const spread=species==='fox'?5.8:species==='cow'?13.6:11.8;
          const animals=Array.from({length:count},(_,i)=>{
            const az=z+(i-(count-1)*.5)*2.25,ax=trailCenter(az)+sign*(spread+(i%2)*1.2);
            const phase=random(iz*101+shift*5+i)*6.28;
            return {x:ax,z:az,phase,heading:.64+phase*.4,scale:scale*(1+i*.035)};
          });
          const ax=animals[0].x,owner=Math.floor(ax/size+.5);
          if(animals.some(s=>riverBankDistance(s.x,s.z)<3||Math.floor(s.x/size+.5)!==owner ||
            ((species==='tiger'||species==='monkey') && landscape(s.z).current!==3)))continue;
          if(owner===ix && !animals.some(s=>obstacles.some(o=>Math.hypot(s.x-o.x,s.z-o.z)<o.r+1) || paddyContains(s.x,s.z,.8)))
            herds.push(createHerd(species,group,animals,ox,oz,obstacles));
          patches.push({x:ax,z});break;
        }
      }
    }
    // The camera looks from negative X and positive Z. Leave that foreground
    // open as well as the patch of ground the animals are standing on.
    return {update:(t,px,pz,v,w)=>{for(const herd of herds)herd.update(t,px,pz,v,w);},dispose:()=>{for(const herd of herds)herd.dispose();},
      excludes:(wx,wz)=>patches.some(p=>Math.hypot(p.x-wx,p.z-wz)<6)||clearings.some(c=>Math.hypot(wx-c.x,wz-c.z)<10 ||
        Math.hypot(wx-c.x+4,wz-c.z-5)<9)};
  }
  function cottageMesh(alpine,variant){
    const index=(alpine?2:0)+variant;
    return new T.Mesh(buildings[index]??=cottage(alpine,variant),material);
  }
  return {populate,woodland,cottageMesh};
}

function createRuralBirds(scene){
  // Local coordinates point toward +Z. The split tail and swept wingtips
  // keep the silhouette readable even during a glide.
  const vertices=[],colors=[];
  function triangle(a,b,c,color){
    const tint=new T.Color(color);
    for(const point of [a,b,c]){
      vertices.push(point);colors.push(tint.r,tint.g,tint.b);
    }
  }
  const nose=[0,.035,.32],back=[0,.10,-.03],belly=[0,-.075,-.03],rump=[0,.015,-.31];
  for(const side of [-1,1]){
    const shoulder=[side*.11,.015,.06],hip=[side*.075,.015,-.22];
    triangle(nose,shoulder,back,0x394453);
    triangle(nose,belly,shoulder,0xb6714c);
    triangle(shoulder,hip,back,0x344458);
    triangle(back,hip,rump,0x26374a);
    triangle(shoulder,belly,hip,0xc7bca6);
    triangle(hip,belly,rump,0xa89e91);
    triangle(hip,[side*.145,.015,-.53],rump,0x233245);
    const elbow=[side*.42,.065,.135],tip=[side*.73,.045,-.23],inner=[side*.28,.025,-.075];
    triangle(shoulder,elbow,inner,0x455363);
    triangle(inner,elbow,tip,0x273443);
    triangle(shoulder,inner,hip,0x354355);
  }

  const habitats=createFlyingHabitats(scene);
  const perCell=3,maxBirds=25*perCell;
  const points=new Float32Array(maxBirds*colors.length);
  const attributes=new T.BufferGeometry();
  const positions=new T.BufferAttribute(points,3).setUsage(T.DynamicDrawUsage);
  attributes.setAttribute('position',positions);
  attributes.setAttribute('color',new T.Float32BufferAttribute(Array.from({length:maxBirds},()=>colors).flat(),3));
  const flock=new T.Mesh(attributes,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
  flock.frustumCulled=false;flock.visible=false;scene.add(flock);
  attributes.setDrawRange(0,0);
  const cellSize=88;
  function update(t,x,z,vehicle,weather,tiles=[]){
    if(!flock.visible)return;
    habitats.update(t,x,z,vehicle,weather,tiles);
    const flight=(weather?.daylight??1)*(1-(weather?.rain??0));
    let cursor=0;
    const cellX=Math.round(x/cellSize),cellZ=Math.round(z/cellSize);
    for(let iz=cellZ-2;iz<=cellZ+2;iz++)for(let ix=cellX-2;ix<=cellX+2;ix++){
      const seed=ix*129.7+iz*397.3+(region==='ridge'?11:3);
      const az=iz*cellSize+(random(seed+1)-.5)*21;
      const track=trailCenter(az);
      const field=ix*cellSize,trackOffset=track-field;
      const ax=field+(Math.abs(trackOffset)<30?Math.max(-29,Math.min(29,trackOffset+(random(seed+2)>.5?13:-13))):0);
      for(let i=0;i<perCell;i++){
        const variation=random(seed+4+i);
        const activity=T.MathUtils.smoothstep(flight,.12+.50*variation,.22+.50*variation);
        if(!activity)continue;
        const phase=t*(.43+.12*variation)+variation*6.28;
        const radius=10+7*variation, wave=phase*2+.8*i;
        const px=ax+radius*Math.cos(phase)+2*Math.sin(wave);
        const pz=az+(7+2*i)*Math.sin(phase)+i*2;
        const distance=Math.hypot(px-x,pz-z);
        if(distance>=82)continue;
        const scale=activity*Math.min(1,(82-distance)/15)*(.82+variation*.18);
        const py=ruralHeight(px,pz)+(region==='ridge'?9:6)+i+.9*Math.sin(wave+.7);
        const dx=-radius*Math.sin(phase)+4*Math.cos(wave),dz=(7+2*i)*Math.cos(phase);
        const inv=1/Math.hypot(dx,dz),sinYaw=dx*inv,cosYaw=dz*inv;
        const bank=.32+.16*Math.sin(wave),sinBank=Math.sin(bank),cosBank=Math.cos(bank);
        const beat=Math.max(0,Math.min(1,1.8*Math.sin(phase*2.2+i)+.5));
        const flap=.05+beat*.68*Math.sin(t*(29+2*i)+variation*17);
        const sinFlap=Math.sin(flap),cosFlap=Math.cos(flap);
        for(const [vx,vy,vz] of vertices){
          const mobile=Math.max(0,Math.abs(vx)-.11);
          const wingX=vx+Math.sign(vx)*mobile*(cosFlap-1),wingY=vy+mobile*sinFlap;
          const bx=wingX*cosBank-wingY*sinBank;
          points[cursor++]=px+scale*(bx*cosYaw+vz*sinYaw);
          points[cursor++]=py+scale*(wingX*sinBank+wingY*cosBank);
          points[cursor++]=pz+scale*(vz*cosYaw-bx*sinYaw);
        }
      }
    }
    attributes.setDrawRange(0,cursor/3);positions.needsUpdate=true;
  }
  function select(active){habitats.select(active);flock.visible=active;attributes.setDrawRange(0,0);}
  return {select,update};
}

function createFlyingHabitats(scene){
  // Each species shares one color buffer and one draw call. Only positions move.
  const batches=[];
  function species(name,capacity,design,deform){
    const verts=[],colors=[];
    function face(a,b,c,hex){
      const tint=new T.Color(hex);
      for(const p of [a,b,c]){verts.push(p);colors.push(tint.r,tint.g,tint.b);}
    }
    function solid(x,y,z,w,h,l,top,bottom,tags=[]){
      const nose=[x,y,z+l,...tags],tail=[x,y,z-l,...tags],crown=[x,y+h,z,...tags],breast=[x,y-h,z,...tags];
      for(const side of [-1,1]){
        const edge=[x+side*w,y,z,...tags];
        face(nose,edge,crown,top);face(crown,edge,tail,top);
        face(nose,breast,edge,bottom);face(breast,tail,edge,bottom);
      }
    }
    design(face,solid);
    const geometry=new T.BufferGeometry(),data=new Float32Array(colors.length*capacity);
    const attr=new T.BufferAttribute(data,3).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('position',attr);
    geometry.setAttribute('color',new T.Float32BufferAttribute(Array.from({length:capacity},()=>colors).flat(),3));
    const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
    mesh.name=name;mesh.frustumCulled=false;scene.add(mesh);
    let cursor=0;
    batches.push({mesh,begin(){cursor=0;},end(){
      geometry.setDrawRange(0,cursor/3);attr.needsUpdate=cursor>0;
    }});
    const local=new T.Vector3();
    return function place(x,y,z,yaw,scale,flap=0,bank=0,fold=0,pose=null){
      if(cursor+colors.length>data.length)return;
      const sy=Math.sin(yaw),cy=Math.cos(yaw),sf=Math.sin(flap),cf=Math.cos(flap);
      const sb=Math.sin(bank),cb=Math.cos(bank);
      for(const point of verts){
        let [vx,vy,vz,wing=0]=point;
        if(deform){deform(local.set(vx,vy,vz),point,pose);vx=local.x;vy=local.y;vz=local.z;}
        const wingX=vx+Math.sign(vx)*wing*(cf*(1-fold*.86)-1),wingY=vy+wing*sf;
        const localZ=vz-wing*fold*.57;
        const bx=wingX*cb-wingY*sb;
        data[cursor++]=x+scale*(bx*cy+localZ*sy);
        data[cursor++]=y+scale*(wingX*sb+wingY*cb);
        data[cursor++]=z+scale*(localZ*cy-bx*sy);
      }
    };
  }
  const owl=species('perched owls',24,(face,solid)=>{
    solid(0,.30,0,.22,.30,.17,0x826447,0xb79d75);
    for(const side of [-1,1]){
      solid(side*.155,.29,-.025,.09,.235,.14,0x705642,0x493b33);
      solid(side*.085,.032,.025,.05,.032,.07,0xb8925d,0x89704e);
    }
    const head=[0,1];
    solid(0,.59,.015,.245,.21,.185,0x917657,0xc8b99d,head);
    for(const side of [-1,1]){
      solid(side*.10,.60,.15,.106,.113,.048,0xd9c9a8,0xbda682,head);
      solid(side*.10,.62,.195,.044,.043,.016,0xf5c865,0xd8a447,head);
      solid(side*.10,.62,.208,.020,.03,.008,0x221e19,0x221e19,head);
    }
    solid(0,.55,.192,.029,.05,.034,0x9a8259,0x59452e,head);
  },(p,vertex,yaw)=>{
    if(vertex[4])p.applyAxisAngle(owlUp,yaw);
  });
  const owlUp=new T.Vector3(0,1,0);
  const lights=new T.BufferGeometry(),coords=new Float32Array(60*3),power=new Float32Array(60);
  lights.setAttribute('position',new T.BufferAttribute(coords,3).setUsage(T.DynamicDrawUsage));
  lights.setAttribute('pulse',new T.BufferAttribute(power,1).setUsage(T.DynamicDrawUsage));
  const fireflies=new T.Points(lights,new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`attribute float pulse;varying float glow;void main(){
      glow=pulse;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      gl_PointSize=4.+7.*pulse;}`,
    fragmentShader:`varying float glow;void main(){
      float r=length(gl_PointCoord-.5)*2.;if(r>=1.)discard;
      float core=exp(-22.*r*r),halo=exp(-4.*r*r);
      gl_FragColor=vec4(mix(vec3(.60,.86,.16),vec3(1.,1.,.68),core),glow*(core+.28*halo)*(1.-r*r));}`
  }));
  fireflies.name='paddy fireflies';fireflies.frustumCulled=false;scene.add(fireflies);
  const butterfly=species('butterflies',80,(face,solid)=>{
    solid(0,0,0,.055,.046,.22,0x33251c,0x201610);
    for(const side of [-1,1]){
      const root=[side*.035,0,0],lead=[side*.43,.025,.32,.40],tip=[side*.55,.02,.06,.52];
      const hind=[side*.32,.018,-.28,.29],mid=[side*.29,.03,.04,.26];
      face(root,lead,mid,0xffac2c);face(lead,tip,mid,0x302723);
      face(root,mid,hind,0xff7929);face(mid,tip,hind,0x392c29);
      face([side*.39,.032,.18,.36],[side*.45,.032,.15,.42],[side*.43,.032,.10,.40],0xfff3bd);
    }
  });
  const dragonfly=species('dragonflies',65,(face,solid)=>{
    solid(0,0,-.09,.052,.052,.40,0x37cab6,0x245552);
    solid(0,.012,.25,.096,.067,.096,0x257c84,0x253d46);
    for(const side of [-1,1])for(const z of [.13,-.06]){
      const base=[side*.04,0,z],tip=[side*.57,.015,z-.065,.53],end=[side*.44,.018,z-.17,.40];
      face(base,tip,end,0xc2e2e4);face(base,end,[side*.21,0,z-.14,.17],0x78a7b4);
    }
  });
  const egret=species('egrets',45,(face,solid)=>{
    function stem(a,b,r,tip,shade){
      for(let i=0;i<4;i++){
        const v=(p,k,w)=>[p[0]+w*Math.cos(k*Math.PI/2),p[1],p[2]+w*Math.sin(k*Math.PI/2),0,p[3],p[4]];
        const u=v(a,i,r),w=v(a,i+1,r),q=v(b,i,tip);
        face(u,w,q,shade);face(w,v(b,i+1,tip),q,shade);
      }
    }
    solid(0,.70,-.025,.17,.20,.43,0xf8f6e7,0xc9c8bc);
    const neck=[[0,.72,.21,0,0],[0,.91,.30,0,.25],[0,1.07,.18,0,.49],[0,1.24,.255,0,.81],[0,1.31,.34,0,1]];
    for(let i=1;i<neck.length;i++)stem(neck[i-1],neck[i],.096-i*.008,.087-i*.008,0xeae8d8);
    solid(0,1.32,.35,.10,.095,.15,0xfffcef,0xdbd9be,[0,0,1]);
    const bill=[0,1.30,.76,0,0,1];
    face([-.054,1.32,.43,0,0,1],[0,1.36,.44,0,0,1],bill,0xe4a530);
    face([0,1.36,.44,0,0,1],[.054,1.32,.43,0,0,1],bill,0xba8124);
    for(const s of [-1,1]){
      const x=s*.083;
      solid(s*.082,1.34,.39,.018,.021,.022,0x352e23,0x352e23,[0,0,1]);
      stem([x,.60,.01,0,0],[x,.30,-.072,.42,0],.026,.018,0x4f5144);
      stem([x,.30,-.072,.42,0],[x,.027,.006,1,0],.019,.014,0x484637);
      for(const toe of [-1,0,1])
        face([x-.014,.03,.00,0,1,0],[x+.016,.03,.00,0,1,0],[x+.072*toe,.018,.14-.037*Math.abs(toe),0,1,0],0x61583c);
      const arm=[s*.12,.76,.18],wrist=[s*.61,.82,.16,.49],inner=[s*.49,.69,-.31,.38];
      face(arm,wrist,inner,0xeaece1);face(arm,inner,[s*.11,.68,-.34],0xdedfd5);
      for(let i=0;i<5;i++){
        const a=[s*(.43+.045*i),.73+.012*i,-.33+.090*i,.34+.045*i];
        const tip=[s*(.88+.052*i),.69+.018*i,-.55+.135*i,.79+.052*i];
        face(a,tip,wrist,i%2?0xf3f4e9:0xdfdfd7);
      }
    }
  },(v,vertex,p)=>{
    const leg=vertex[4]||0,neck=vertex[5]||0;
    if(leg){
      const side=v.x>0?1:-1;
      v.y+=leg*(p.air*.47+Math.max(0,side*p.lift)*.155-p.bob);
      v.z+=leg*(side*p.stride*.19-p.air*.68);
    }
    if(neck){
      v.y-=neck*(.37*p.air+.40*p.peck);v.z+=neck*(.22*p.peck-.13*p.air);
    }
  });
  const raptor=species('raptors',16,(face,solid)=>{
    solid(0,0,0,.17,.17,.47,0x62452f,0xb29464);
    solid(0,.103,.39,.12,.115,.15,0xae976b,0xc8a77a);
    for(const s of [-1,1]){
      const root=[s*.083,.008,.23],wrist=[s*.72,.10,.24,.64],back=[s*.61,.055,-.22,.53];
      face(root,wrist,back,0x735238);face(root,back,[s*.12,.008,-.33],0xaf8b5c);
      for(let i=0;i<5;i++){
        const base=[s*(.54+.045*i),.058,-.23+.091*i,.49+.045*i];
        face(base,[s*(1.0+.045*i),.058,-.47+.14*i,.95+.045*i],wrist,i%2?0x44372e:0x564132);
      }
      face([0,.028,-.16],[s*.31,.026,-.74],[0,.049,-.68],0x8e613e);
    }
  });
  const perch=species('raptor perches',16,(face,solid)=>{
    solid(0,.33,0,.72,.63,.66,0x898779,0x6f6f63);
    solid(.09,.71,-.08,.40,.45,.39,0x969385,0x868275);
  });
  const egrets=new Map();
  let lastTime=null;
  const smooth=t=>t*t*(3-2*t);
  const turn=(from,to,amount)=>from+T.MathUtils.clamp(Math.atan2(Math.sin(to-from),Math.cos(to-from)),-amount,amount);
  function feedingSpot(h,along,across){
    if(h.river){
      const x=h.along+along;
      return {x,z:riverAxis(x,h.anchor)+h.side*(riverRadius(x,h.anchor)-.22+.38*across)};
    }
    const z=h.along+along;
    return {x:paddyContour(z,h.anchor)+h.side*(25+13*h.k+across*2.6),z};
  }
  function registerEgret(key,habitat,seed,scale){
    if(egrets.has(key))return;
    const home=feedingSpot(habitat,0,0);
    egrets.set(key,{...home,y:ruralHeight(home.x,home.z),home,habitat,seed,scale,turns:0,
      mode:'stand',elapsed:0,wait:.6+3.6*random(seed),yaw:random(seed+9)*6.28,
      gait:random(seed+7)*6.28,walkBlend:0,air:0,beat:random(seed)*6.28,bank:0,calm:0,fold:1,flap:0});
  }
  function flush(b,x,z){
    const dx=b.x-x,dz=b.z-z,len=Math.hypot(dx,dz)||1;
    b.away=Math.atan2(dx,dz);b.orbitX=b.home.x+dx/len*17;b.orbitZ=b.home.z+dz/len*17;
    b.mode='escape';b.elapsed=b.calm=0;b.departY=b.y;
  }
  function beginLanding(b){
    const target=feedingSpot(b.habitat,2.4*(random(b.seed+b.turns)-.5),random(b.seed+1)-.5);
    b.landing=target;b.landing.x0=b.x;b.landing.z0=b.z;
    b.landing.heading=b.yaw;b.landing.height=b.y-ruralHeight(b.x,b.z);
    b.landing.duration=T.MathUtils.clamp(Math.hypot(target.x-b.x,target.z-b.z)/4.2,2.5,10);
    b.elapsed=0;b.mode='land';
  }
  function animateEgret(b,dt,px,pz,vehicle,fade,activity){
    let speed=0,peck=0;
    const d=Math.hypot(b.x-px,b.z-pz),atHome=Math.hypot(b.home.x-px,b.home.z-pz);
    const approach=vehicle && ((b.x-px)*(vehicle.x1-vehicle.x0)+(b.z-pz)*(vehicle.z1-vehicle.z0))>0;
    if(vehicle && (b.mode==='stand'||b.mode==='walk'||b.mode==='land') &&
      d<(approach?9+Math.min(7,vehicle.speed*.43):4.5))flush(b,px,pz);
    b.elapsed+=dt;
    if(b.mode==='stand'){
      const q=b.elapsed/b.wait;
      peck=Math.sin(Math.PI*T.MathUtils.clamp((q-.22)/.51,0,1))**4;
      if(b.elapsed>b.wait && activity>.20){
        b.turns++;b.target=feedingSpot(b.habitat,(random(b.seed+b.turns*11)-.5)*5.6,random(b.seed+b.turns*7)*2-1);
        b.mode='walk';b.elapsed=0;
      }
    }else if(b.mode==='walk'){
      const dx=b.target.x-b.x,dz=b.target.z-b.z,dist=Math.hypot(dx,dz);
      const heading=Math.atan2(dx,dz),old=b.yaw;b.yaw=turn(old,heading,dt*2.35);
      const advance=Math.min(dist,dt*(.38+.12*random(b.seed))*Math.max(0,Math.cos(heading-b.yaw)));
      if(dist>.03){b.x+=Math.sin(b.yaw)*advance;b.z+=Math.cos(b.yaw)*advance;}
      speed=advance/Math.max(.001,dt);b.gait+=advance*8.2;
      if(dist<.05){b.mode='stand';b.elapsed=0;b.wait=1.5+random(b.seed+b.turns*3)*4.5;}
    }else if(b.mode==='escape'||b.mode==='circle'){
      const escape=b.mode==='escape',angle=b.elapsed*.48+random(b.seed)*6.28;
      const heading=escape?b.away:Math.atan2(b.orbitX+Math.cos(angle)*8-b.x,b.orbitZ+Math.sin(angle)*7-b.z);
      const old=b.yaw;b.yaw=turn(old,heading,dt*(escape?3.4:1.6));
      const travel=escape?2+4.3*T.MathUtils.smoothstep(b.elapsed,0,.85):5.25;
      b.x+=Math.sin(b.yaw)*travel*dt;b.z+=Math.cos(b.yaw)*travel*dt;
      const ground=ruralHeight(b.x,b.z);
      const altitude=escape?Math.max(b.departY,ground)+4.6*T.MathUtils.smoothstep(b.elapsed,0,2.25):ground+4.8+.45*Math.sin(angle);
      b.y+=T.MathUtils.clamp(altitude-b.y,-2.5*dt,4.6*dt);
      b.bank+=((dt>0?T.MathUtils.clamp((b.yaw-old)/dt,-1.4,1.4)*.24:0)-b.bank)*Math.min(1,dt*4);
      b.air=Math.min(1,b.air+dt*1.8);b.fold=Math.max(0,b.fold-dt*3.3);
      b.beat+=dt*(escape?13.3:8.2);
      const strokes=escape?1:T.MathUtils.smoothstep(Math.sin(angle*2.8+.4),-.18,.58);
      b.flap=.10+strokes*.81*Math.sin(b.beat);
      if(escape && b.elapsed>2.5){b.mode='circle';b.elapsed=0;}
      if(!escape){
        b.calm=atHome>18 && d>13?b.calm+dt:0;
        if(b.calm>2.1 && b.elapsed>2)beginLanding(b);
      }
    }else if(b.mode==='land'){
      const a=b.landing,u=Math.min(1,b.elapsed/a.duration),s=smooth(u);
      const tangent=a.duration*4.4*u*(1-u)*(1-u),oldX=b.x,oldZ=b.z;
      b.x=T.MathUtils.lerp(a.x0,a.x,s)+Math.sin(a.heading)*tangent;
      b.z=T.MathUtils.lerp(a.z0,a.z,s)+Math.cos(a.heading)*tangent;
      if(Math.hypot(b.x-oldX,b.z-oldZ)>.001)b.yaw=turn(b.yaw,Math.atan2(b.x-oldX,b.z-oldZ),dt*2.1);
      b.y=ruralHeight(b.x,b.z)+Math.max(0,a.height)*(1-s)+.55*Math.sin(Math.PI*u);
      b.air=1-T.MathUtils.smoothstep(u,.56,.99);b.bank*=Math.max(0,1-dt*3);
      b.beat+=dt*8.8;b.flap=.11+.43*Math.sin(b.beat)*T.MathUtils.smoothstep(u,.46,.95);
      if(u===1){b.mode='stand';b.elapsed=0;b.wait=2.4;b.air=0;}
    }
    const grounded=b.mode==='stand'||b.mode==='walk';
    b.walkBlend+=(Math.min(1,speed/.38)-b.walkBlend)*Math.min(1,dt*8);
    const walking=b.walkBlend;
    const bob=grounded?walking*.024*Math.abs(Math.sin(b.gait)):0;
    if(grounded){
      b.y=ruralHeight(b.x,b.z);b.fold=Math.min(1,b.fold+dt*2);b.flap*=Math.max(0,1-dt*4);b.bank*=Math.max(0,1-dt*4);
    }
    const size=fade(b.x,b.z);
    if(size)egret(b.x,b.y+bob*b.scale,b.z,b.yaw,b.scale*size,b.flap,b.bank,b.fold,
      {air:b.air,peck,bob,lift:Math.sin(b.gait)*walking,stride:-Math.cos(b.gait)*walking});
  }
  function select(active){
    egrets.clear();lastTime=null;lights.setDrawRange(0,0);fireflies.visible=active;
    for(const batch of batches){batch.mesh.visible=active;batch.begin();batch.end();}
  }
  function update(t,x,z,vehicle,weather,tiles=[]){
    const dt=lastTime===null?0:T.MathUtils.clamp(t-lastTime,0,.1);lastTime=t;
    for(const batch of batches)batch.begin();
    const fade=(px,pz)=>Math.min(1,Math.max(0,(78-Math.hypot(px-x,pz-z))/13));
    const light=weather?.daylight??1,rain=weather?.rain??0,wind=weather?.wind??0;
    const night=1-T.MathUtils.smoothstep(light,.02,.52);
    const glow=night*(1-T.MathUtils.smoothstep(rain,.13,.65))*(1-T.MathUtils.smoothstep(wind,.55,.88));
    let flashes=0;
    if(night>.05)for(const tile of tiles){
      const p=tile.owlPerch;
      if(!p)continue;
      const size=fade(p.x,p.z);if(!size)continue;
      const toward=Math.atan2(x-p.x,z-p.z);
      const gaze=.60*Math.sin(.54*t+p.phase)+.22*Math.sin(t*1.17+p.phase);
      owl(p.x,p.y,p.z,p.phase,size*1.18,0,0,0,gaze+.40*Math.sin(toward-p.phase));
    }
    const insectFlight=T.MathUtils.smoothstep(light,.28,.90)*(1-T.MathUtils.smoothstep(rain,.035,.30))*(1-T.MathUtils.smoothstep(wind,.45,.76));
    const birdFlight=light*(1-T.MathUtils.smoothstep(rain,.22,.70));
    // Sunny verges host loose clusters. Wingbeats vary by insect.
    const row=Math.round(z/32);
    for(let i=row-3;i<=row+3;i++){
      const seed=i*193+(region==='ridge'?73:28);
      const az=i*32+(random(seed)-.5)*7,ax=trailCenter(az)+(i%2?1:-1)*(5.6+random(seed+5)*3);
      const count=landscape(az).current===3?2:5;
      if(!fade(ax,az) || riverBankDistance(ax,az)<4)continue;
      for(let j=0;j<count;j++){
        if(insectFlight<=.04+.86*random(seed+61+j))continue;
        const q=t*(1.1+.15*j)+random(seed+j+17)*6.3;
        const px=ax+2.6*Math.sin(q)+j*.42,pz=az+1.6*Math.sin(q*1.6+j)+j*.64;
        const size=fade(px,pz);
        if(size)butterfly(px,ruralHeight(px,pz)+1.15+.43*Math.sin(q*2.1),pz,q*.9,size*(.82+.2*random(seed+j)),.78+.64*Math.sin(t*21+j));
      }
    }
    // Egrets walk the waterline while dragonflies patrol the reeds.
    const anchor=riverAnchor(z),col=Math.round(x/26);
    for(let i=col-3;i<=col+3;i++){
      const seed=i*151+anchor,azSide=i%2?-1:1;
      const ax=i*26+(random(seed)-.5)*7;
      const bankZ=px=>riverAxis(px,anchor)+azSide*riverRadius(px,anchor);
      if(!fade(ax,bankZ(ax)))continue;
      for(let j=0;j<2;j++){
        registerEgret('r'+anchor+'/'+i+'/'+j,{river:true,anchor,along:ax+j*2.1,side:azSide},seed+j*23,1.06+j*.10);
      }
      for(let j=0;j<4;j++){
        if(insectFlight<=.04+.86*random(seed+81+j))continue;
        const q=t*(1.6+j*.12)+random(seed+31+j)*6.3;
        const px=ax+(j-2)*1.9+2.1*Math.cos(q),pz=bankZ(px)+.9*Math.sin(q*2);
        const size=fade(px,pz);
        if(size)dragonfly(px,Math.max(ruralHeight(px,pz),riverLevel(px,anchor))+.83+.19*Math.sin(q*1.6),pz,q,size,.22*Math.sin(t*42+j));
      }
    }
    if(region==='country'){
      const centre=paddyCentre(z),side=paddySide(centre);
      if(Math.abs(z-centre)<94 && landscape(centre).current!==3){
        if(glow>.005)for(let i=0;i<60;i++){
          const seed=centre*7+i*17,k=i%3,phase=random(seed+2)*6.28;
          const pz=centre+(random(seed+3)-.5)*(38-k*3)+.7*Math.sin(t*.6+phase);
          const px=paddyContour(pz,centre)+side*(25+13*k+(i%2?1:-1)*5.2)+.65*Math.cos(t*.48+phase);
          const pulse=(.5+.5*Math.sin(t*(1.8+random(seed)*1.4)+phase))**5*glow*fade(px,pz);
          if(pulse<.035)continue;
          coords.set([px,ruralHeight(px,pz)+.56+.32*Math.sin(t*.78+phase),pz],3*flashes);power[flashes++]=pulse;
        }
        for(let k=0;k<3;k++)for(let j=0;j<2;j++){
          const phase=t*.46+k*2.3+j;
          const pz=centre+(j?8:-8)+k*1.5+.7*Math.sin(phase);
          const px=paddyContour(pz,centre)+side*(25+13*k+1.9*Math.cos(phase));
          const size=fade(px,pz),level=paddyLevel(centre,k);
          if(!size)continue;
          registerEgret('p'+centre+'/'+k+'/'+j,{anchor:centre,along:centre+(j?8:-8)+k*1.5,side,k},centre+k*93+j*29,1.15);
          if(insectFlight>.04+.86*random(centre+13*k+j))dragonfly(px+1.3*Math.sin(t+j),level+1.03+.25*Math.sin(phase*4),pz+1.6*Math.cos(t*1.4+k),t*1.2+j,size,.20*Math.sin(t*40));
        }
      }
    }
    lights.setDrawRange(0,flashes);
    if(flashes){lights.attributes.position.needsUpdate=true;lights.attributes.pulse.needsUpdate=true;}
    for(const [id,bird] of egrets){
      if(Math.hypot(bird.home.x-x,bird.home.z-z)>109 && Math.hypot(bird.x-x,bird.z-z)>95){egrets.delete(id);continue;}
      animateEgret(bird,dt,x,z,vehicle,fade,birdFlight);
    }
    // Each bird returns to its own rocky perch between circling flights.
    const territory=Math.round(z/68);
    for(let i=territory-2;i<=territory+2;i++){
      const seed=i*229+(region==='ridge'?15:62),az=i*68+6,ax=trailCenter(az)+(i%2?-1:1)*(16+random(seed)*7);
      if(riverBankDistance(ax,az)<2)continue;
      const postY=ruralHeight(ax,az),ps=fade(ax,az);
      if(ps)perch(ax,postY,az,0,ps);
      const cycle=(t*.038+random(seed+6))%1;
      const arc=birdFlight*Math.max(0,(cycle-.25)/.75),rad=arc*2*Math.PI;
      const rise=Math.sin(Math.PI*arc)**2;
      const px=ax+10*Math.sin(rad),pz=az+8*(1-Math.cos(rad));
      const size=fade(px,pz);
      if(!size)continue;
      const y=ruralHeight(px,pz)+1.30+rise*10;
      const fold=Math.max(0,1-rise*15);
      const flap=.055+.55*(1-fold)*Math.max(0,1-rise*2)*Math.sin(t*18);
      raptor(px,y,pz,Math.atan2(10*Math.cos(rad),8*Math.sin(rad)),size*1.19,flap,.30*rise,fold);
    }
    for(const batch of batches)batch.end();
  }
  select(false);
  return {select,update};
}

function createScenicLandmarks(gravel){
  const timber=new T.MeshStandardMaterial({vertexColors:true,roughness:.9});
  const box=new T.BoxGeometry(),post=new T.CylinderGeometry(1,1,1,16);
  const taper=new T.CylinderGeometry(.68,1,1,16),cap=new T.ConeGeometry(1,1,16);
  function millPart(build){
    const pos=[],norm=[],colors=[],pose=new T.Object3D(),v=new T.Vector3(),nm=new T.Matrix3(),tint=new T.Color();
    function solid(geo,x,y,z,sx,sy,sz,color,rz=0){
      pose.position.set(x,y,z);pose.scale.set(sx,sy,sz);pose.rotation.set(0,0,rz);pose.updateMatrix();nm.getNormalMatrix(pose.matrix);
      tint.set(color);
      const p=geo.attributes.position,n=geo.attributes.normal;
      for(let k=0;k<(geo.index?.count??p.count);k++){
        const i=geo.index?geo.index.getX(k):k;
        pos.push(...v.fromBufferAttribute(p,i).applyMatrix4(pose.matrix).toArray());
        norm.push(...v.fromBufferAttribute(n,i).applyNormalMatrix(nm).toArray());
        colors.push(tint.r,tint.g,tint.b);
      }
    }
    build(solid);
    const g=new T.BufferGeometry();
    for(const [name,array] of [['position',pos],['normal',norm],['color',colors]])g.setAttribute(name,new T.Float32BufferAttribute(array,3));
    return g;
  }
  const tower=millPart(s=>{
    s(post,0,-.1,0,2.4,2.3,2.4,0x7d7667);
    s(taper,0,4.3,0,2.32,7.5,2.32,0xd9c8a4);
    s(post,0,7.98,0,1.7,.52,1.7,0x514639);s(cap,0,9.22,0,2.12,2.2,2.12,0x684a3a);
    s(post,0,3.15,0,2.6,.22,2.6,0x685442);
    s(box,0,1.40,2.20,.94,1.89,.14,0x40392c);
    for(const [y,z] of [[4.35,1.96],[6.37,1.73]]){
      s(box,0,y,z,.66,.92,.12,0x64523d);s(box,0,y,z+.07,.44,.66,.06,0x293738);
      s(box,0,y,z+.12,.047,.66,.04,0xb1a487);
    }
    for(let j=0;j<12;j++){
      const a=j*Math.PI/6;s(box,Math.sin(a)*2.47,3.63,Math.cos(a)*2.47,.09,.86,.09,0x6b5844);
    }
    const rail=new T.TorusGeometry(1,.024,5,24);rail.rotateX(Math.PI*.5);
    s(rail,0,4.00,0,2.5,2.1,2.5,0x574637);rail.dispose();
  });
  const sails=millPart(s=>{
    for(let j=0;j<4;j++){
      const a=j*Math.PI/2,co=Math.cos(a),si=Math.sin(a);
      const blade=(x,y,z,w,h,d,color)=>s(box,x*co-y*si,x*si+y*co,z,w,h,d,color,a);
      blade(0,3.32,0,.18,6.65,.21,0x503b2a);
      blade(.88,4.39,.03,.089,4.42,.13,0x6a5944);
      for(let n=0;n<7;n++){
        const y=2.22+n*.69;
        blade(.43,y,.06,1.21,.083,.13,0x66533e);
        if(n>0 && n<6)blade(.47,y+.31,-.018,.84,.55,.075,n%3===1?0xdfd6ad:0xf1e6bf);
      }
    }
    s(post,0,0,0,.32,.64,.32,0x413c34);
  });
  const waterfallMaterial=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{clock:{value:0}},
    vertexShader:`varying vec2 sheet;varying vec3 world;
      void main(){sheet=uv;world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
    fragmentShader:`varying vec2 sheet;varying vec3 world;uniform float clock;
      float hash(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));q+=dot(q,q.yzx+19.19);return fract((q.x+q.y)*q.z);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
      void main(){
        float x=sheet.x,b=sheet.y;
        vec2 drift=vec2(world.x*.85,b*.61+clock*.85);
        float streak=noise(drift+noise(drift*.65)),broken=noise(vec2(x*16.+streak*1.8,b*2.1+clock*3.6));
        float face=1.-abs(normalize(cross(dFdx(world),dFdy(world))).y);
        float aeration=smoothstep(.07,.65,face);
        float tongue=noise(vec2(x*5.8+.3*sin(b*1.3),b*.37+clock*.6));
        float froth=smoothstep(.28,.77,.57*tongue+.43*broken)*aeration;
        float bank=smoothstep(.0,.18,min(x,1.-x)+.06*(broken-.5));
        float slick=.5+.5*noise(world.xz*.57+clock*.09);
        vec3 pool=mix(vec3(.060,.15,.115),vec3(.22,.34,.30),slick*streak);
        vec3 water=mix(pool,vec3(.73,.80,.75),froth);
        float alpha=mix(.51,.91,froth)*bank*smoothstep(-1.28,.17,b);
        gl_FragColor=vec4(water,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const waterfallRock=new T.MeshStandardMaterial({vertexColors:true,roughness:.94,map:gravel});
  waterfallRock.onBeforeCompile=s=>{
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 outcropPos;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\noutcropPos=position;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 outcropPos;');
    s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`
      vec2 beddingUV=vec2(outcropPos.x*.54+outcropPos.z*.17,outcropPos.z*.36+outcropPos.y*.58);
      vec3 aggregate=texture2D(map,beddingUV).rgb;
      float mineral=dot(aggregate,vec3(.24,.62,.14));
      diffuseColor.rgb*=.67+1.72*mineral;
      diffuseColor.rgb+=vec3(.12,.105,.076)*smoothstep(.25,.58,mineral);
    `);
  };
  function cascade(group,ox,oz,anchor,obstacles){
    const points=[],uv=[],index=[],cols=14,rows=90;
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const b=36-37.4*j/rows,u=i/cols;
      const width=feederWidth(b)*(1+.10*Math.sin(b*1.6+u*3.7)*Math.exp(-Math.abs(b-3)*.25));
      const x=feederX(anchor,b)+(2*u-1)*width;
      const z=riverAxis(x,anchor)-riverRadius(x,anchor)-b,level=riverLevel(x,anchor);
      const y=Math.max(feederSurface(x,anchor,b)+.035,level+.028);
      points.push(x-ox,y,z-oz);uv.push(u,b);
      if(i&&j){const d=j*(cols+1)+i,c=d-cols-1;index.push(c-1,d-1,c,c,d-1,d);}
    }
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(points,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(index);
    const mesh=new T.Mesh(geo,waterfallMaterial);mesh.name='Tributary waterfall';mesh.renderOrder=3;group.add(mesh);
    const rocksPos=[],rockColors=[],rockUV=[],rockIndex=[];
    // Bedrock is sampled against the bank at every point around its footprint.
    // The buried perimeter closes each exposed ledge on slopes and at the shore.
    function stone(b,offset,sx,sy,sz,spin,k){
      const cx=feederX(anchor,b)+offset,cz=riverAxis(cx,anchor)-riverRadius(cx,anchor)-b;
      const start=rocksPos.length/3,co=Math.cos(spin),si=Math.sin(spin),segments=13;
      const seed=cx*.73+cz*.29;
      const value=.16+.16*random(seed),originY=ruralHeight(cx,cz);
      let peak=originY;
      for(let j=0;j<=5;j++)for(let i=0;i<=segments;i++){
        const q=j/5,angle=i/segments*2*Math.PI;
        const irregular=.91+.16*Math.sin(3*angle+seed)+.095*Math.sin(5*angle+k*.91);
        const dx=sx*q*irregular*Math.cos(angle),dz=sz*q*irregular*Math.sin(angle);
        const x=cx+dx*co-dz*si,z=cz+dx*si+dz*co,bed=ruralHeight(x,z);
        const dome=Math.pow(Math.max(0,1-q*q),.57+.10*(k%3));
        const crown=sy*dome*(.89+q*(.20*Math.sin(angle+k)+.08*Math.cos(q*8+angle*2)));
        const y=bed+crown-.15-.39*T.MathUtils.smoothstep(q,.82,1);peak=Math.max(peak,y);
        const vein=.86+.13*Math.sin(y*4.1+x*.49+1.4*Math.sin(z*.6));
        const moisture=.78+.22*T.MathUtils.smoothstep(Math.abs(offset)-feederWidth(b),-.7,2);
        const tint=value*vein*moisture;
        rocksPos.push(x-ox,y,z-oz);rockUV.push((x+z*.28)/25,(z+y*1.9)/24);
        rockColors.push(tint*(1.04+.09*random(seed+2)),tint*1.04,tint*(.87+.11*random(seed+12)));
        if(i&&j){const d=start+j*(segments+1)+i,c=d-segments-1;rockIndex.push(c-1,c,d-1,c,d,d-1);}
      }
      obstacles.push({x:cx,z:cz,r:Math.min(sx,sz)*.82,top:peak,kind:'rock'});
    }
    // A pair of transverse rock shelves divides the flow into two falls.
    for(const [b,side,length,thickness,depth] of [[1.8,-1,2.25,.67,1.3],[2.3,1,2.65,.71,1.35],
      [4.8,-1,1.75,.62,1.14],[5.5,1,2.4,.59,1.22],[3.35,0,.47,.58,.72],[33,1,2.0,.69,1.11]]){
      stone(b,side*(feederWidth(b)+length*.60),length,thickness,depth,.16*side,side>0?0:2);
    }
    for(let i=0;i<32;i++){
      const r=n=>random(anchor*1.37+i*57+n*13),side=i%2?1:-1;
      const b=i<13?-1+8*r(1):7+27*r(1);
      const width=feederWidth(b),spread=i<13?1.7:2.2,scale=.26+.95*r(2)**1.7;
      stone(b,side*(width+.18+spread*r(3)),scale*(1.1+.73*r(4)),scale*(.48+.35*r(5)),scale*(.81+.45*r(6)),r(7)*6.28,i%4);
    }
    const stoneGeo=new T.BufferGeometry();
    stoneGeo.setAttribute('position',new T.Float32BufferAttribute(rocksPos,3));
    stoneGeo.setAttribute('color',new T.Float32BufferAttribute(rockColors,3));
    stoneGeo.setAttribute('uv',new T.Float32BufferAttribute(rockUV,2));stoneGeo.setIndex(rockIndex);stoneGeo.computeVertexNormals();
    const rocks=new T.Mesh(stoneGeo,waterfallRock);rocks.name='Waterfall outcrop';rocks.castShadow=rocks.receiveShadow=true;
    mesh.userData.stoneGeo=stoneGeo;group.add(rocks);
    return mesh;
  }
  return function(group,ix,iz,size,obstacles,holding,deer){
    const ox=ix*size,oz=iz*size,half=size/2,alpine=region==='ridge',period=alpine?326:282;
    const millZ=period*Math.round((oz+27)/period)-27;
    const inside=(x,z)=>Math.abs(x-ox)<half&&Math.abs(z-oz)<half;
    let rotor=null,site=null,fall=null;
    if(inside(trailCenter(millZ)+16,millZ)){
      for(const dz of [0,-5,5,-9,9])for(const side of [1,-1]){
        if(rotor)break;
        const z=millZ+dz,x=trailCenter(z)+side*16;
        if(!inside(x,z)||paddyContains(x,z,3)||riverBankDistance(x,z)<4 ||
          holding?.excludes(x,z)||obstacles.some(o=>Math.hypot(x-o.x,z-o.z)<o.r+3))continue;
        const y=ruralHeight(x,z),base=new T.Group();
        base.name='Tower windmill';base.position.set(x-ox,y,z-oz);base.rotation.y=-.62;
        const body=new T.Mesh(tower,timber);body.castShadow=body.receiveShadow=true;base.add(body);
        rotor=new T.Mesh(sails,timber);rotor.name='Windmill sails';rotor.position.set(0,7.8,1.9);rotor.rotation.z=.51;rotor.castShadow=true;base.add(rotor);
        group.add(base);site={x,z};obstacles.push({x,z,r:2.3,top:y+9.5,kind:'windmill'});
      }
    }
    const anchor=riverAnchor(oz),fallX=waterfallX(anchor),fallZ=riverAxis(fallX,anchor)-riverRadius(fallX,anchor)-5;
    if(inside(fallX,fallZ))fall=cascade(group,ox,oz,anchor,obstacles);
    if(!rotor && !fall)return;
    let lastTime=null;
    return {
      excludes(x,z){return (site && Math.hypot(x-site.x,z-site.z)<5.5) || (fall && Math.abs(x-fallX)<4 && Math.abs(z-fallZ)<10);},
      update(t,wind){
        waterfallMaterial.uniforms.clock.value=t;
        const dt=lastTime===null?0:T.MathUtils.clamp(t-lastTime,0,.2);lastTime=t;
        if(rotor)rotor.rotation.z+=dt*1.9*T.MathUtils.clamp(wind,0,1);
      },
      dispose(){fall?.geometry.dispose();fall?.userData.stoneGeo.dispose();}
    };
  };
}

function createRouteLandmarks(){
  const gauge=new T.CylinderGeometry(.085,.1,1.45,8);
  const postMaterial=new T.MeshStandardMaterial({color:0xdbb97e,roughness:.85});
  const straw=new T.MeshStandardMaterial({color:0xc09952,roughness:1});
  const limestone=new T.MeshStandardMaterial({color:0xb6b3a1,roughness:.95});
  const sandstone=new T.MeshStandardMaterial({color:0xa55f43,roughness:1});
  const bale=new T.CylinderGeometry(1,1,1.6,18);bale.rotateZ(Math.PI/2);
  const block=new T.IcosahedronGeometry(1,0),pose=new T.Object3D();
  return function(group,ix,iz,size,obstacles,holding){
    const ox=ix*size,oz=iz*size,items=[[],[],[]];
    for(let i=0;i<24;i++){
      const seed=ix*91+iz*711+i*19,z=oz-34+68*random(seed+7);
      const type=landscape(z).current;
      if(type===3 || (type===0 && region==='ridge'))continue;
      const offset=(type===0?13:8)+random(seed+12)*(type===0?15:6);
      const x=trailCenter(z)+(iz%3===0?-1:1)*offset;
      if(Math.abs(x-ox)>size/2-3 || riverBankDistance(x,z)<3 || paddyContains(x,z,2) || holding?.excludes(x,z) ||
         obstacles.some(o=>Math.hypot(o.x-x,o.z-z)<o.r+2))continue;
      const scale=.8+random(seed+9)*.6,h=ruralHeight(x,z);
      const rock=type!==0;
      pose.position.set(x-ox,h+(rock?.36:.82)*scale,z-oz);
      pose.scale.set(rock?2.1*scale:scale,scale,rock?1.15*scale:scale);
      pose.rotation.set(rock?.12:0,rock?.4+random(seed)*.45:random(iz)*2.8,rock?.18:0);
      pose.updateMatrix();items[type].push(pose.matrix.clone());
      obstacles.push({x,z,r:(rock?1.45:.9)*scale,top:h+1.65*scale,kind:rock?'rock':'bale'});
      if(!rock && items[0].length===4)break;
    }
    const ford=riverFordZ(oz);
    for(const end of [-1,1]){
      let z=ford;
      // Walk out along the road until the post sits above the bank.
      for(let j=0;j<24 && riverBankDistance(trailCenter(z),z)<1.2;j++)z+=end;
      const x=trailCenter(z)+3.8*end;
      if(Math.abs(z-oz)>=size/2 || Math.abs(x-ox)>=size/2)continue;
      const post=new T.Mesh(gauge,postMaterial);
      post.position.set(x-ox,ruralHeight(x,z)+.7,z-oz);post.castShadow=true;group.add(post);
    }
    for(const [k,list] of items.entries())if(list.length){
      const mesh=new T.InstancedMesh(k?block:bale,[straw,limestone,sandstone][k],list.length);
      list.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
    }
  };
}

// Adjacent rice basins share a terrace contour, with raised earthen bunds
// between their level beds. Geometry and wheel samples use the same profile.
const paddyCentre=z=>282*Math.round(z/282);
const paddyLevels=new Map();
function paddySide(centre){return Math.abs(centre/282)%2===0?1:-1;}
function paddyContour(z,centre){
  return trailCenter(z)+paddySide(centre)*(.85*Math.sin((z-centre)*.16)+.36*Math.sin((z-centre)*.31));
}
function paddyLevel(centre,k){
  if(!paddyLevels.has(centre)){
    if(paddyLevels.size>=32)paddyLevels.delete(paddyLevels.keys().next().value);
    const x=trailCenter(centre)+paddySide(centre)*7;
    paddyLevels.set(centre,ruralBaseHeight(x,centre)-.23);
  }
  return paddyLevels.get(centre)+k*.53;
}
function paddyPlot(x,z,margin=4){
  if(region!=='country')return null;
  const centre=paddyCentre(z),along=Math.abs(z-centre);
  if(along>20+margin || landscape(centre).current===3)return null;
  const u=(x-paddyContour(z,centre))*paddySide(centre);
  const k=T.MathUtils.clamp(Math.round((u-25)/13),0,2);
  const edge=Math.min(5.3-Math.abs(u-(25+13*k)),20-k*1.6-along);
  if(edge < -margin)return null;
  // A continuous grade joins the two level beds through their shared bank.
  const position=T.MathUtils.clamp((u-25)/13,0,2),lower=Math.floor(position);
  const blend=T.MathUtils.smoothstep(position-lower,.39,.61);
  return {edge,level:paddyLevel(centre,lower)+blend*.53};
}
function paddyContains(x,z,margin=0){return !!paddyPlot(x,z,margin);}

function createPaddies(clock){
  const water=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{clock},
    vertexShader:`varying vec3 worldPos;varying vec2 basin;
      void main(){worldPos=(modelMatrix*vec4(position,1.)).xyz;basin=uv;gl_Position=projectionMatrix*viewMatrix*vec4(worldPos,1.);}`,
    fragmentShader:`varying vec3 worldPos;varying vec2 basin;uniform float clock;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float noise(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
    }
    void main(){
      vec2 p=worldPos.xz;float gust=noise(p*.21+clock*.045);
      float w=sin(p.x*4.6+p.y*6.1+gust*6.-clock*1.1);
      float q=sin(p.x*7.8-p.y*2.4+noise(p*.83)*3.+clock*.74);
      vec3 n=normalize(vec3((.062*w+.035*q)*gust,1.,(.049*w-.031*q)*gust));
      vec3 r=reflect(-normalize(cameraPosition-worldPos),n);
      float clouds=noise(r.xz*10.+p*.013)*.67+noise(r.xz*24.+p*.026)*.33;
      vec3 sky=mix(vec3(.21,.34,.35),vec3(.54,.60,.53),smoothstep(.38,.76,clouds));
      float across=min(basin.x,1.-basin.x),end=min(basin.y,1.-basin.y);
      float margin=min(across*8.7,end*34.);
      float rootShade=exp(-margin*2.6)*(.38+.34*noise(p*1.25));
      vec3 tint=mix(sky,vec3(.095,.16,.095),rootShade);
      float sheen=pow(max(dot(r,normalize(vec3(.51,.64,-.57))),0.),130.);
      gl_FragColor=vec4(tint+vec3(.22,.21,.15)*sheen,.52+.14*gust);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  });
  const soil=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  soil.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`
      #ifdef USE_MAP
        vec3 soilSample=texture2D(map,vMapUv).rgb;
        diffuseColor.rgb*=.64+1.27*dot(soilSample,vec3(.21,.72,.07));
      #endif`);
  };
  const blades=[],bladeColors=[],bladeFaces=[];
  // Rice tillers emerge in a tight cluster, then fan into folded, drooping leaves.
  for(let i=0;i<12;i++){
    const a=i*2.4,dx=Math.cos(a),dz=Math.sin(a),inner=i%3===0;
    const h=(inner?.90:.68)+.25*random(i+3),reach=(inner?.17:.34)+.13*random(i+19);
    const start=blades.length/3,tone=.78+.32*random(i+12);
    for(let j=0;j<=3;j++){
      const t=j/3,w=[.015,.047,.038,.002][j],r=.045+reach*t*t;
      const y=h*(1.56*t-.56*t*t)-(inner?.03:.34)*t*t*t;
      for(const side of [-1,0,1]){
        blades.push(dx*r-dz*w*side,y+(side===0?.009:0),dz*r+dx*w*side);
        const light=(.60+.47*t)*(side<=0?1:.80)*tone;
        bladeColors.push(light*(.045+.19*t*t),light*(.18+.22*t),light*(.016+.039*t));
      }
      if(j>0)for(let k=0;k<2;k++){
        const b=start+j*3+k;bladeFaces.push(b-3,b-2,b,b,b-2,b+1);
      }
    }
    if(i%4===0){
      const b=blades.length/3;
      for(let j=0;j<=4;j++){
        const t=j/4,r=reach+.05+.21*t,y=h-.03+.12*Math.sin(t*2.2)-.16*t*t,w=.025*Math.sin((.06+.91*t)*Math.PI);
        blades.push(dx*r-dz*w,y,dz*r+dx*w,dx*r+dz*w,y-.012,dz*r-dx*w);
        bladeColors.push(.44,.41,.11,.62,.53,.18);
        if(j>0){const v=b+j*2;bladeFaces.push(v-2,v-1,v,v,v-1,v+1);}
      }
    }
  }
  const plant=new T.BufferGeometry();
  plant.setAttribute('position',new T.Float32BufferAttribute(blades,3));
  plant.setAttribute('color',new T.Float32BufferAttribute(bladeColors,3));plant.setIndex(bladeFaces);plant.computeVertexNormals();
  const crop=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  crop.onBeforeCompile=windInLeaves;
  return function*(group,ix,iz,size){
    const generated=[],ox=ix*size,oz=iz*size,centre=paddyCentre(oz);
    if(region!=='country'||Math.floor(centre/size+.5)!==iz || landscape(centre).current===3)return generated;
    const side=paddySide(centre),pose=new T.Object3D();
    if(!soil.map)soil.map=group.children.find(mesh=>mesh.material?.map)?.material.map;
    for(let k=0;k<3;k++){
      const u=25+13*k,extent=20-k*1.6,level=paddyLevel(centre,k);
      if(Math.floor((paddyContour(centre,centre)+side*u)/size+.5)!==ix)continue;
      const cropMatrices=[],turfMatrices=[],rim=[],rimColors=[],rimUV=[],rimFaces=[],waterPos=[],waterUV=[],waterFaces=[];
      function point(offset,dz,y){
        const z=centre+dz;
        return [paddyContour(z,centre)+side*(u+offset)-ox,y,z-oz];
      }
      for(let j=0;j<=24;j++){
        const dz=(extent-1.05)*(2*j/24-1);
        waterPos.push(...point(-4.35,dz,level+.155),...point(4.35,dz,level+.155));
        waterUV.push(0,j/24,1,j/24);
        const a=j*2;
        if(j>0)waterFaces.push(a-2,a-1,a,a,a-1,a+1);
      }
      const widthSteps=32,lengthSteps=76;
      for(let j=0;j<=lengthSteps;j++)for(let i=0;i<=widthSteps;i++){
        if(i===0 && j%4===0)yield;
        const dz=(extent+1.6)*(2*j/lengthSteps-1),offset=6.5*(2*i/widthSteps-1);
        const p=point(offset,dz,level),edge=Math.min(5.3-Math.abs(offset),extent-Math.abs(dz));
        const wx=ox+p[0],wz=oz+p[2],sod=1-T.MathUtils.smoothstep(Math.abs(edge),.16,1.22);
        const patch=.5+.5*Math.sin(wx*.75+wz*.37+1.2*Math.sin(wz*.63));
        const grass=sod*(.35+.59*patch);
        p[1]=ruralHeight(wx,wz)+.019+.029*sod*random(i*11+j*5);
        const shade=.8+.22*random(i*73+j*23);
        rim.push(...p);rimColors.push(shade*(.139+.039*grass),shade*(.087+.165*grass),shade*(.041+.021*grass));rimUV.push(wx/32,wz/32);
        if(i&&j){
          const d=j*(widthSteps+1)+i,c=d-1,b=d-widthSteps-1,a=b-1;
          if(side===1)rimFaces.push(a,c,b,b,c,d);else rimFaces.push(a,b,c,b,d,c);
        }
      }
      for(let row=0;row<12;row++){
        yield;
        for(let j=0;;j++){
          const salt=k*359+row*71+j*7+centre,dz=-extent+1.7+(row%2)*.27+j*.63+.084*(random(salt)-.5);
          if(dz>extent-1.55)break;
          if(random(salt+13)>.966)continue;
          const offset=-3.86+row*.70+.085*Math.sin(dz*.28+row*.3)+.09*(random(salt+1)-.5);
          pose.position.fromArray(point(offset,dz,level+.026));pose.rotation.y=random(salt+2)*6.28;
          const growth=(.91+.19*Math.sin(dz*.16+row*.22))*(.83+.30*random(salt+3));
          pose.scale.set(growth,growth*(.87+.20*k),growth);pose.updateMatrix();cropMatrices.push(pose.matrix.clone());
        }
      }
      for(const bankSide of [-1,1])for(let j=0;j<120;j++){
        const salt=centre+k*351+j*11+bankSide*37,dz=(random(salt)*2-1)*extent;
        const coverage=.46+.36*Math.sin(dz*.53+k)+.12*Math.sin(dz*1.69);
        if(random(salt+3)>coverage)continue;
        const v=point(bankSide*(5.34+(random(salt+1)-.5)*.49),dz,level);
        v[1]=ruralHeight(ox+v[0],oz+v[2])+.025;
        pose.position.fromArray(v);pose.rotation.y=random(salt+4)*6.28;
        const width=.32+.35*random(salt+5);
        pose.scale.set(width,.19+.17*random(salt+6),width);pose.updateMatrix();turfMatrices.push(pose.matrix.clone());
      }
      for(const [verts,indices,colors,uvs,material,name] of [
        [waterPos,waterFaces,null,waterUV,water,'Flooded rice terrace'],
        [rim,rimFaces,rimColors,rimUV,soil,'Earthen rice bund']
      ]){
        const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
        if(indices)geo.setIndex(indices);
        if(colors)geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
        geo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));geo.computeVertexNormals();generated.push(geo);
        const mesh=new T.Mesh(geo,material);mesh.name=name;mesh.receiveShadow=true;
        group.add(mesh);
      }
      const plants=new T.InstancedMesh(plant,crop,cropMatrices.length);
      cropMatrices.forEach((m,i)=>plants.setMatrixAt(i,m));plants.name='Planted rice rows';plants.receiveShadow=true;group.add(plants);
      const grass=new T.InstancedMesh(plant,crop,turfMatrices.length);
      turfMatrices.forEach((m,i)=>grass.setMatrixAt(i,m));grass.name='Grass on rice bund';grass.receiveShadow=true;group.add(grass);
    }
    return generated;
  };
}

function createForestFloor(){
  const verts=[],colors=[];
  for(let frond=0;frond<6;frond++){
    const a=frond*2.4,dx=Math.cos(a),dz=Math.sin(a);
    for(let i=1;i<7;i++)for(const side of [-1,1]){
      const t=i/7,l=.22*Math.sin(t*Math.PI),x=dx*t*.91,z=dz*t*.91,y=.64*Math.sin(t*2.1);
      verts.push(x,y,z,x+dx*.09,y+.04,z+dz*.09,x+dx*.1-side*l*dz,y+.035,z+dz*.1+side*l*dx);
      colors.push(.048,.105,.031,.082,.16,.042,.2,.27,.064);
    }
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  return function(group,ix,iz,size,holding,deer){
    const matrices=[],pose=new T.Object3D(),ox=ix*size,oz=iz*size;
    for(let i=0;i<130;i++){
      const seed=ix*797+iz*2971+i*13,z=oz+(random(seed+3)-.5)*size;
      if(landscape(z).current!==3)continue;
      const x=ox+(random(seed+8)-.5)*size;
      if(Math.abs(x-trailCenter(z))<4.5||riverBankDistance(x,z)<.2||holding?.excludes(x,z)||deer?.excludes(x,z))continue;
      pose.position.set(x-ox,ruralHeight(x,z),z-oz);pose.rotation.y=random(seed+7)*6.28;
      pose.scale.setScalar(.7+random(seed+2)*1.35);pose.updateMatrix();matrices.push(pose.matrix.clone());
    }
    if(!matrices.length)return;
    const mesh=new T.InstancedMesh(geo,mat,matrices.length);
    matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.name='Forest ferns';mesh.receiveShadow=true;group.add(mesh);
  };
}
