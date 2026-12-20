const test=require('node:test'),assert=require('node:assert/strict');
global.window={};global.document={createElement:()=>({getContext:()=>new Proxy({},{get:(t,k)=>t[k]||(()=>{})})})};
require('../games/stacker/night.js');
const {cut,create}=window.OjjudaNightStack;
test('both overhangs trim, no overlap loses, five pixels never snaps',()=>{
 const b={x:40,w:80};
 for(const x of [36,44])assert.deepEqual(cut(b,{x,w:80}),{...b,perfect:true});
 assert.deepEqual(cut(b,{x:45,w:80}),{x:45,w:75,perfect:false});
 assert.deepEqual(cut(b,{x:35,w:80}),{x:40,w:75,perfect:false});
 assert.equal(cut(b,{x:120,w:80}),null);
 assert.equal(cut({x:1,w:1},{x:2,w:1}),null);
});
for(const hz of [30,60,90,120])test('one point per floor, single end and no double tap at '+hz+' Hz',()=>{
 const scores=[],ends=[];let bonus=0;
 const g=create({sound:{bonus:()=>bonus++,bad(){},hit(){}},setScore:v=>scores.push(v),end:v=>ends.push(v)});
 for(let i=0;i<20;i++){
   const speed=Math.min(430,170+i*9);
   let t=80/speed;
   while(t>0){g.update(Math.min(t,1/hz));t-=1/hz;}
   g.onKey(' ');g.onDown();
 }
 assert.equal(bonus,20);assert.equal(scores.length,20);assert.equal(scores.at(-1),20);
 for(let i=0;i<120&&!ends.length;i++){g.update(.05);g.update(.05);g.onDown();}
 for(let i=0;i<30;i++)g.update(.05);
 assert.equal(ends.length,1);assert.equal(ends[0],scores.at(-1));
});
