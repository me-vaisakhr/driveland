export const shore = y => 210 + 70*Math.sin(y*.0015) + 35*Math.sin(y*.004);
export const waterDepth = (x,y) => Math.max(0,(x-shore(y))*.007);
const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x));

export function step(c,k,dt,submergedDepth=waterDepth(c.x,c.y),wheelGrip=null,sandFirmness=null,areaLimit=Infinity) {
  const profile=c.profile;
  const throttle = k.ArrowDown || k.s ? -1 : k.ArrowUp || k.w ? 1 : clamp(k.touchThrottle||0,-1,1);
  const steering = Number(!!(k.ArrowRight || k.d))-Number(!!(k.ArrowLeft || k.a)) || clamp(k.touchSteer||0,-1,1);
  const drift = !!k[' '], depth = submergedDepth;
  const firmness = sandFirmness ?? clamp(1-(shore(c.y)-c.x)/85,0,1);
  const grip = (3.8+firmness*4)/(1+depth*2);
  const traction = wheelGrip ?? 1/(1+.38*depth*depth);
  const headingSpeed = c.vx*Math.sin(c.a)-c.vy*Math.cos(c.a);
  const alignment=(c.steeringPull||0)*.31;
  const steeringGain=drift?2:1.4/(1+.32*clamp(Math.abs(headingSpeed)/120,0,1));
  c.a += (steering*(profile?.turn??1)+alignment)*clamp(Math.abs(headingSpeed)/36,0,1)*Math.sign(headingSpeed)*dt*traction*steeringGain/(1+depth*.7);
  // Resolve the old momentum against the new heading before applying tire grip.
  const sx=Math.sin(c.a), cz=Math.cos(c.a);
  let forward=c.vx*sx-c.vy*cz, sideways=c.vx*cz+c.vy*sx;
  const limit=Math.min(profile?.limit??200,areaLimit);
  const braking=throttle*forward<0;
  if(braking){
    const brakeForce=(profile?.brakes??180)*Math.abs(throttle)*traction;
    forward=Math.sign(forward)*Math.max(0,Math.abs(forward)-brakeForce*dt);
    if(throttle<0)c.reverseDelay=.3;
  }else if(throttle<0 && c.reverseDelay>0){
    c.reverseDelay=Math.max(0,c.reverseDelay-dt);
  }else{
    c.reverseDelay=0;
    const target=throttle<0?36:limit;
    const power=(throttle<0?36:75+12*firmness)*(profile?.power??1);
    const remaining=1-clamp(Math.abs(forward)/target,0,1);
    forward+=throttle*power*(.36+.64*remaining)*traction*dt;
  }
  const resistance=(throttle?.09:.72)-firmness*.04+Math.min(4,depth*1.3);
  forward*=Math.exp(-dt*resistance);
  // Bleed off excess speed on entering a village or coming down a slope.
  if(forward>limit)forward=Math.max(limit,forward-46*dt);
  else if(forward< -36)forward=Math.min(-36,forward+55*dt);
  sideways *= Math.exp(-dt*(drift?(profile?.driftGrip??.9):grip)*(profile?.grip??1)*traction);
  c.vx=sx*forward+cz*sideways;c.vy=-cz*forward+sx*sideways;
  c.x+=c.vx*dt;c.y+=c.vy*dt;
  return {speed:Math.hypot(c.vx,c.vy),drift,depth};
}
