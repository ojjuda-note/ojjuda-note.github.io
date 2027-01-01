// Construct a dolly around the subject, rather than interpolating the eye
// and look direction independently (which can temporarily lose both balls).
export function trackingLens(T){
 const offset=new T.Vector3(),subject=new T.Vector3(),inverse=new T.Quaternion();
 const targetRotation=new T.Quaternion(),right=new T.Vector3();
 return function frameCamera(cam,lens,view,radius){
  const {x,z,blend,distance,kind,axis}=view;
  const pair=Number.isFinite(axis),track=kind==='bank'||kind==='curve';
  const fit=2*Math.tan(cam.fov*Math.PI/360)*Math.min(1,cam.aspect);
  const reach=(pair?distance+3.36:distance*1.13)/fit;
  const tilt=pair?0:kind==='curl'?.12:track?.93:kind==='winner'?.65:.39;
  right.set(1,0,0).applyQuaternion(cam.quaternion);
  let yaw=Math.atan2(-right.z,right.x);
  if(pair){
   // The view looks straight down the common tangent. Keep a portrait
   // crossing vertical when possible and avoid rolling the table by 90°.
   const step=Math.PI/2;
   const swing=Math.round((axis+yaw)/step)*step-axis-yaw;
   yaw+=Math.min(.22,Math.max(-.22,swing))
  }
  const sin=Math.sin(yaw),cos=Math.cos(yaw);
  subject.set(x,radius,z);
  lens.position.set(x+reach*tilt*sin,radius+reach,z+reach*tilt*cos);
  if(pair)lens.up.set(-sin,0,-cos);
  lens.lookAt(subject);
  lens.up.set(0,1,0);
  targetRotation.copy(lens.quaternion);
  lens.quaternion.slerpQuaternions(cam.quaternion,targetRotation,blend);
  // Interpolate apparent scale logarithmically. In the view plane the
  // subject travels from its original screen position straight to centre.
  inverse.copy(cam.quaternion).invert();
  offset.subVectors(cam.position,subject).applyQuaternion(inverse);
  const start=Math.max(.01,offset.z);
  const depth=start*(reach*Math.hypot(1,tilt)/start)**blend;
  const weight=(1-blend)*depth/start;
  offset.set(offset.x*weight,offset.y*weight,depth);
  lens.position.copy(subject).add(offset.applyQuaternion(lens.quaternion));
  lens.aspect=cam.aspect;lens.fov=cam.fov;
  lens.zoom=cam.zoom*(1-blend)+blend;
  lens.updateProjectionMatrix();
  for(const j of [8,9])lens.projectionMatrix.elements[j]=cam.projectionMatrix.elements[j]*(1-blend);
  lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();
  lens.updateMatrixWorld()
 }
}
