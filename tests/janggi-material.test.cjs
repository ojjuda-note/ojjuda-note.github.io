const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../world.html'),'utf8');
const slice=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)+1));

test('solid pieces have three visible walls and a single legible glyph',()=>{
 for(const jgStyle of ['oak','jade','cyber','classic','plastic']){
  const c=vm.createContext({jgStyle,Ip:{c:'#1456bd'}});
  vm.runInContext(slice('const jgMaterials=','function jgOptions('),c);
  vm.runInContext(slice('function jgSolid(','function jgWhy('),c);
  for(const radius of [13.68,16.34,18.62]){
   const svg=c.jgSolid(radius,'#1456bd','楚');
   assert.equal(svg.match(/楚/g).length,1);
   assert.equal(svg.match(/<polygon/g).length,6);
   assert.doesNotMatch(svg,/NaN|undefined/);
  }
 }
});

test('recorded impacts respect mute, material, size and double contact',()=>{
 const hits=[];
 const c=vm.createContext({E:{st:{}},jgStyle:'oak',le:()=>1,Gi:()=>true,kr:()=>false,Co:(...p)=>hits.push(p)});
 vm.runInContext(slice('function jgImpact(','function bl('),c);
 c.jgImpact('K',0,true,false);
 assert.equal(hits.length,0);
 c.kr=()=>true;
 c.jgImpact('K',0,false,false);
 c.jgStyle='jade';
 c.jgImpact('P',.4,true,true);
 assert.equal(hits.length,4);
 assert.ok(hits[1][3]>hits[0][3]);
 assert.ok(hits[2][2]>hits[1][2]&&hits[3][2]>hits[2][2]);
});

test('the original three lessons are soluble with the live rule set',async()=>{
 const c=vm.createContext({});
 vm.runInContext(slice('var vt=','var i2=1e5;'),c);
 const {studies}=await import('../games/janggi/lessons.mjs');
 const cases=studies.slice(0,3);
 assert.deepEqual(cases.map(([name])=>name),['포의 다리','장군 풀기','외통 한 수']);
 for(const [i,[,,pieces]] of cases.entries()){
  const s={b:Object.assign(Array(90).fill(''),pieces),n:0,t:'c',passes:0};
  assert.equal(c.hl(s),i===1);
  assert.ok(c.Dr(s).some(m=>i===2?c.Mp(c.ca(s,m)).reason==='checkmate':s.b[m.t]==='r'));
 }
});

test('all five field armies share one allocation and three bounded draws per frame',async()=>{
 const {makeArmy}=await import('../games/janggi/army.mjs');
 const uploads=new Map(),dead=[],calls=[],elements=new Set(),eras=[];
 const program={},vao={},buffers=[],view={field:[178,197,.384,0]};
 const gl={
  TRIANGLES:4,UNSIGNED_SHORT:5123,ARRAY_BUFFER:34962,ELEMENT_ARRAY_BUFFER:34963,
  getProgramParameter:p=>p===program,getUniformLocation:(p,name)=>name,
  createVertexArray:()=>vao,createBuffer:()=>{const b={};buffers.push(b);return b},
  bindBuffer(){},bindVertexArray(){},enableVertexAttribArray(){},vertexAttribPointer(){},useProgram(){},
  bufferData:(target,data)=>{assert.ok(!uploads.has(target));uploads.set(target,data)},
  uniform1i:(name,v)=>{assert.equal(name,'era');eras.push(v)},
  uniform4f(){},uniform4fv:(name,v)=>assert.equal(v,view.field),
  drawElementsInstanced:(...args)=>calls.push(args),
  deleteBuffer:b=>dead.push(b),deleteVertexArray:v=>dead.push(v),deleteProgram:p=>dead.push(p)
 };
 const army=makeArmy(gl,'',()=>v=>assert.equal(v,view),program);
 const pts=uploads.get(gl.ARRAY_BUFFER),idx=uploads.get(gl.ELEMENT_ARRAY_BUFFER);
 assert.ok(pts instanceof Float32Array&&idx instanceof Uint16Array&&pts.every(Number.isFinite));
 assert.equal(pts.length%7,0);assert.ok(pts.length/7<65536);
 let cursor=0;
 for(let era=0;era<5;era++){
  calls.length=0;
  army.draw(view,era);
  assert.deepEqual(calls.map(row=>row[4]),[252,1152,7488]);
  const parts=new Set();
  for(const [mode,n,type,offset] of calls){
   assert.equal(mode,gl.TRIANGLES);assert.equal(type,gl.UNSIGNED_SHORT);
   assert.ok(n>0&&n%3===0);assert.equal(offset,2*cursor);
   for(let end=cursor+n;cursor<end;cursor++){
    const point=idx[cursor];
    assert.ok(point<pts.length/7);
    parts.add(pts[7*point+6]);elements.add(point);
   }
  }
  assert.equal(parts.has(17),era===2,'jet exhaust');
  assert.equal(parts.has(19),era===4,'field kit');
  assert.equal(parts.has(18),era===1,'jade crest');
  assert.equal(parts.has(8),era!==2&&era!==4,'cloth banners');
 }
 assert.deepEqual(eras,[0,1,2,3,4]);
 assert.equal(cursor,idx.length);assert.equal(elements.size,pts.length/7);
 assert.equal(buffers.length,2);assert.equal(uploads.size,2);
 army.dispose();
 assert.equal(dead.length,4);
 for(const object of [vao,...buffers,program])assert.ok(dead.includes(object));
});

test('the exchange after the double take has a separate moving prop in each story',async()=>{
 const {strays,hatch}=await import('../games/janggi/strays.mjs');
 const {Pose,batchCapacity}=await import('../games/janggi/capture-3d.mjs');
 const {colors}=await import('../games/janggi/miniatures.mjs');
 const base=new Pose([142,169,0]),seen=new Set();
 for(const finish of ['oak','classic','plastic','jade','cyber'])for(const take of [0,1,2]){
  let recorded='';
  for(const team of [colors.c,colors.h]){
   const timeline=[],other=team===colors.c?colors.h:colors.c;
   for(let step=0;step<=44;step++){
    const stamp=.4+step*.008;
    const geometry=[],counts={};
    const scene={
     put(id,pose,color,metal=0,glow=0,alpha=1){
      if(alpha<=0)return;
      assert.notEqual(color,other);
      assert.ok((counts[id]=(counts[id]||0)+1)<=batchCapacity(id));
      assert.ok([...pose.p,...pose.x,...pose.y,...pose.z,color,metal,glow,alpha].every(Number.isFinite));
      geometry.push(id,...pose.p.map(x=>Math.round(x*10)));
     },
     puff(p,w,h,c,a){assert.ok([...p,w,h,c,a].every(Number.isFinite))}
    };
    strays(scene,base,stamp,take,team,finish);
    if(stamp<.41||stamp>.714)assert.equal(geometry.length,0,'clear before the flag');
    if(finish==='classic'&&!take)hatch(scene,base,stamp,team);
    timeline.push(geometry.join(','));
   }
   assert.ok(new Set(timeline).size>=8,finish+'/'+take);
   if(!recorded)recorded=timeline.join(';');
   else assert.equal(timeline.join(';'),recorded,'changing team cannot change timing or positions');
  }
  seen.add(recorded);
 }
 assert.equal(seen.size,15);
});

test('prop accents stay inside the response and differ between takes',async()=>{
 const {retreatSounds}=await import('../games/janggi/field-sound.mjs');
 for(const finish of ['oak','classic','plastic','jade','cyber']){
  const signatures=new Set();
  for(const take of [0,1,2]){
   const calls=[];
   const mark=(at,duration,gain)=>{
    assert.ok(Number.isFinite(at+duration+gain)&&at>=0&&duration>0&&gain>=0);
    if(at>=5.35&&at<6.66)calls.push([at,duration,gain]);
   };
   retreatSounds(finish,t=>10*t,{wind:mark,impulse:mark,friction:mark,next:()=>0},take);
   assert.ok(calls.length>=2);
   signatures.add(JSON.stringify(calls));
  }
  assert.equal(signatures.size,3,finish);
 }
});
