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
