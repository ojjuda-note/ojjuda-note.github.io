import test from 'node:test';
import {tapeRoll} from '../games/billiards/tape-roll.mjs';
const R=1.12;
function near(a,b,eps=2e-6){if(a.length!==b.length||a.some((v,i)=>Math.abs(v-b[i])>eps||!Number.isFinite(v)))throw Error(`mismatch ${a} vs ${b}`)}
function check(v){if(!v)throw Error("assertion failed")}
test("initial pose",()=>near(tapeRoll([[0,0,0],[1,0,0]],0,0,false,R),[0,0,0,1]));
test("straight quarter turn",()=>near(tapeRoll([[0,0,0],[Math.PI*R/2,0,0]],0,1,false,R),[0,0,-Math.SQRT1_2,Math.SQRT1_2]));
test("side quarter turn",()=>near(tapeRoll([[0,0,0],[0,Math.PI*R/2,0]],0,1,false,R),[Math.SQRT1_2,0,0,Math.SQRT1_2]));
test("fractional frame",()=>near(tapeRoll([[0,0,0],[Math.PI*R,0,0]],0,.5,false,R),[0,0,-Math.SQRT1_2,Math.SQRT1_2]));
test("direct seek equals sequential playback",()=>{const f=[[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,0]],g=f.map(a=>a.slice());const a=tapeRoll(f,0,3.6,false,R);for(let i=0;i<=3;i++)tapeRoll(g,0,i,false,R);near(a,tapeRoll(g,0,3.6,false,R))});
test("rewind and repeat",()=>{const f=[[0,0,0],[2,0,0],[2,3,0],[1,3,0]];const a=tapeRoll(f,0,1.5,false,R);tapeRoll(f,0,3,false,R);near(a,tapeRoll(f,0,1.5,false,R))});
test("world and independent tape units",()=>{const f=[[0,0,0],[1,2,0],[3,2,0]];const g=f.map(([x,z])=>[(x+25)*10,(z+50)*10,1]);near(tapeRoll(f,0,1.7,false,R),tapeRoll(g,0,1.7,true,R))});
test("potted ball does not roll across hidden teleport",()=>{const f=[[0,0,0],[2,0,0],[25,50,1],[-20,20,1]];near(tapeRoll(f,0,1,false,R),tapeRoll(f,0,3,false,R))});
test("ball in hand invisible transition does not roll",()=>near(tapeRoll([[100,100,1],[0,0,0]],0,1,false,R),[0,0,0,1]));
test("separate balls",()=>{const f=[[0,0,0,0,0,0],[0,0,0,0,2,0]];near(tapeRoll(f,0,1,false,R),[0,0,0,1]);check(Math.abs(tapeRoll(f,1,1,false,R)[0])>.5)});
test("long tape remains normalized",()=>{const f=Array.from({length:4000},(_,i)=>[Math.sin(i*.07)*20,Math.cos(i*.09)*20,0]);const q=tapeRoll(f,0,3999,false,R);check(Math.abs(Math.hypot(...q)-1)<2e-6)});
test("tape remains unchanged and time is bounded",()=>{const f=[[0,0,0],[2,2,0]],before=JSON.stringify(f);near(tapeRoll(f,0,1,false,R),tapeRoll(f,0,900,false,R));near(tapeRoll(f,0,-2,false,R),[0,0,0,1]);check(before===JSON.stringify(f))});
