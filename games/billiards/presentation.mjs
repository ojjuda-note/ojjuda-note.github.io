import {ramp,rackCorners} from './ceremony.mjs?v=1';
import {paddedSeat} from './millwork.mjs?v=1';

// Local-only props. Allocate on demand, outside the moving-ball path.
// Neither the match camera nor the authoritative ball list is written here.
export function presentation(T,scene,materials){
 const {wood,metal,maple,trim,ivory,key,dome,fill}=materials;
 const root=new T.Group(),lamps=new T.Group(),triangle=new T.Group(),tip=new T.Group();
 scene.add(root);root.add(lamps,triangle,tip);
 const box=new T.BoxGeometry(),pipe=new T.CylinderGeometry(1,1,1,36),pad=paddedSeat(T);
 const add=(parent,geometry,finish,x,y,z,w,h,d)=>{
  const item=new T.Mesh(geometry,finish);
  item.position.set(x,y,z);item.scale.set(w,h,d);parent.add(item);
  return item
 };
 const panels=[];
 for(const z of [-32,0,32]){
  const panel=new T.MeshBasicMaterial({color:0x080808}),unit=new T.Group();
  unit.position.set(0,36,z);lamps.add(unit);
  add(unit,pad,trim,0,1,0,21,2,23);
  add(unit,pad,metal,0,.11,0,21.1,.3,23.1);
  for(const s of [-1,1]){
   add(unit,pipe,trim,s*7,17,0,.16,31,.16);
   add(unit,pad,panel,s*6.4,-.15,0,4,.58,21)
  }
  panels.push(panel)
 }
 const members=Array.from({length:4},()=>{
  const beam=new T.Group();
  add(beam,box,wood,0,.7,0,1,1.38,.5);
  add(beam,box,metal,0,1.42,0,1,.08,.52);
  add(beam,box,metal,0,.17,0,1,.07,.52);triangle.add(beam);
  return beam
 });
 function rack(layout,embedded){
  const corners=rackCorners(layout,embedded?1.1:1.12);
  for(const [i,beam] of members.entries()){
   beam.visible=i<corners.length;if(!beam.visible)continue;
   const [x,z]=corners[i],[X,Z]=corners[(i+1)%corners.length];
   beam.position.set((x+X)*.5,.04,(z+Z)*.5);
   beam.rotation.y=-Math.atan2(Z-z,X-x);beam.scale.x=Math.hypot(X-x,Z-z)+.29
  }
 }
 const shaft=new T.Group(),chalk=new T.Group();
 tip.position.set(0,13,21);tip.rotation.z=-.58;tip.add(shaft,chalk);
 const mapleSkin=maple.clone();
 mapleSkin.transparent=false;mapleSkin.opacity=1;
 const powder=new T.MeshStandardMaterial({color:0x3569ab,roughness:.97});
 const leather=new T.MeshPhongMaterial({color:0x493532,shininess:6});
 const paper=new T.MeshPhongMaterial({color:0x09294c,shininess:24});
 add(shaft,new T.CylinderGeometry(.221,.34,12.6,48),mapleSkin,0,-7.27,0,1,1,1);
 add(shaft,pipe,ivory,0,-.573,0,.22,.81,.22);
 add(shaft,pipe,leather,0,-.136,0,.224,.094,.224);
 add(shaft,new T.SphereGeometry(1,32,12,0,Math.PI*2,0,Math.PI/2),powder,0,-.088,0,.223,.087,.223);
 add(chalk,pad,powder,0,.44,0,.9,.88,.9);
 add(chalk,pad,paper,0,.50,0,.913,.733,.913);
 for(const y of [.255,.73])add(chalk,pad,metal,0,y,0,.917,.022,.917);
 for(const s of [-1,1]){
  const mark=add(chalk,box,metal,0,.49,s*.459,.22,.22,.008);
  mark.rotation.z=Math.PI/4;
  add(chalk,pipe,metal,s*.459,.49,0,.104,.008,.104).rotation.z=Math.PI/2
 }
 const grains=new T.InstancedMesh(new T.IcosahedronGeometry(.014),new T.MeshBasicMaterial({color:0x7caee5}),58);
 const pose=new T.Object3D();
 grains.frustumCulled=false;tip.add(grains);
 function polish(u,lift){
  const touch=ramp(u,.09,.24)*(1-ramp(u,.72,.9)),wind=Math.sin(6*Math.PI*u);
  const pick=lift?1-ramp(u,.01,.76):1-ramp(u,0,.15);
  tip.rotation.z=-.52+.044*wind-.66*pick;
  tip.position.y=13-.62*pick;
  shaft.rotation.y=3.5*u;
  chalk.position.set(.139*wind*touch,.58*(1-touch)-.02+.012*Math.cos(12*Math.PI*u),.05*wind);
  chalk.rotation.set(.06*wind,.28+.5*wind,.29*wind*touch);
  chalk.visible=!lift;grains.visible=!lift;
  let count=0;
  if(!lift)for(let i=0;i<58;i++){
   const born=.24+(i*13%59)/118,age=(u-born)*2.35;
   if(age<0||age>.58)continue;
   const dx=Math.sin(i*9.3),side=Math.cos(i*9.3),r=.17+age*(.5+(i*3%5)*.33);
   pose.position.set(r*dx-2.9*age*age,-5*age*age+age*Math.sin(i*.72)-.09,side*r);
   pose.scale.setScalar((.31+i%4*.26)*(1-ramp(age,.35,.58)));pose.updateMatrix();
   grains.setMatrixAt(count++,pose.matrix)
  }
  grains.count=count;grains.instanceMatrix.needsUpdate=true
 }
 const normal=[key.intensity,dome.intensity,fill.intensity];
 let layout,active=false;
 function prepare(s){
  const cut=s.stage;
  if(!cut){
   if(!active)return;
   active=root.visible=false;
   [key.intensity,dome.intensity,fill.intensity]=normal;
   return
  }
  const {name,u}=cut;
  root.visible=active=true;
  lamps.visible=name==='door';
  triangle.visible=name==='rack'&&!s.carom&&u>.32&&u<.997;
  tip.visible=name==='tip'||name==='lift';
  const on=lamps.visible?ramp(u,.05,.85):1;
  key.intensity=normal[0]*(.05+.95*on);
  dome.intensity=normal[1]*(.16+.84*on);
  fill.intensity=normal[2]*(.06+.94*on);
  if(lamps.visible)panels.forEach((m,i)=>{
   const light=ramp(u,.09+i*.22,.21+i*.22);
   m.color.setRGB(.02+light,.024+light*.934,.035+light*.74)
  });
  if(triangle.visible){
   if(cut.layout!==layout){layout=cut.layout;rack(layout,s.embedded)}
   triangle.position.y=13*(1-ramp(u,.34,.59))+18*ramp(u,.71,1);
   triangle.rotation.z=-.14*ramp(u,.78,1)
  }
  if(tip.visible)polish(u,name==='lift')
 }
 function shot(s,camera,view){
  const {u,name}=s.stage,aspect=camera.aspect;
  view.aspect=aspect;view.zoom=1;
  const look=(fov,x,y,z,tx,ty,tz)=>{
   view.fov=2*Math.atan(Math.tan(Math.PI*fov/360)/Math.min(1,aspect*1.2))*180/Math.PI;
   view.updateProjectionMatrix();view.position.set(x,y,z);view.lookAt(tx,ty,tz);view.updateMatrixWorld()
  };
  const k=ramp(u);
  if(name==='door'){
   look(43,-19+19*k,27-10*k,116-31*k,0,7-2*k,-13)
  }else if(name==='lag'){
   const z=(s.balls[0].z+s.balls[1].z)*.5;
   const viewZ=-11+Math.max(0,z+27)*.63;
   const pull=ramp(u,.37,.85);
   look(41,-3+6*k,68-43*pull,viewZ+44-23*pull,0,0,z*.78+9*pull)
  }else if(name==='rack'){
   if(s.carom)look(39,-19+38*k,103,63-16*k,0,0,0);
   else{
    const rack=s.balls.slice(1),z=rack.reduce((sum,b)=>sum+b.z,0)/rack.length;
    const d=1-ramp(u,.16,.76);
    look(36,9-17*k,24+28*d,22+10*d+z,0,.84,z)
   }
  }else if(name==='tip'||name==='lift'){
   look(31,-1.65+1.46*k,13.42,26.4-.95*k,0,12.97,21)
  }else look(43,0,9,84,0,4,-27)
 }
 return {prepare,shot}
}
