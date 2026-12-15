import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {newMatch,act,restoreGame,nextRound,activeSeat,FINISH,FIRST_SEAT_SPIN_MS,TEAMS} from '../games/yut/rules.mjs';
import {createJarOpening} from '../games/yut/opening.mjs';

const modes=[{name:'individual',count:2,teamMode:'individual'},{name:'pairs',count:4,teamMode:'pairs'}];
const create=mode=>newMatch(mode.count,2,'easy',4,[],null,{teamMode:mode.teamMode,matchFormat:'best3'});
const sideName=side=>TEAMS[side].name+' 팀';
const labels=container=>[...container.querySelectorAll('.jar-flag text')].map(node=>node.textContent);
const cases=[
  {jar:0,sample:.25,first:0,flags:['선공','후공']},
  {jar:0,sample:.75,first:1,flags:['후공','선공']},
  {jar:1,sample:.25,first:0,flags:['후공','선공']},
  {jar:1,sample:.75,first:1,flags:['선공','후공']}
];

test('either jar can reveal either order, and both views agree with the actual first side in individual and pairs',t=>{
  let sample=.25;
  t.mock.method(Math,'random',()=>sample);
  const dom=new JSDOM('<section id="host"></section><section id="guest"></section>');
  t.after(()=>dom.window.close());
  const views=['host','guest'].map(id=>{
    const container=dom.window.document.getElementById(id);
    return {container,ui:createJarOpening(container,()=>{})};
  });
  for(const mode of modes)for(const item of cases){
    const game=create(mode);sample=item.sample;
    const drawn=act(game,{type:'draw-first-seat',jar:item.jar}),snapshot=JSON.stringify(drawn);
    assert.equal(drawn.pawns.length,2,mode.name+' has two jars, including four-person pairs');
    assert.equal(drawn.firstSide,item.first);assert.equal(activeSeat(drawn),item.first);
    assert.deepEqual(drawn.firstSeatDraw.flags,item.flags);
    for(const {container,ui} of views){
      ui.render(restoreGame(JSON.parse(snapshot)),{revealed:true,unveiling:true,elapsed:FIRST_SEAT_SPIN_MS,sideName});
      assert.deepEqual(labels(container),item.flags);
      assert.equal(container.querySelector('.is-chosen').dataset.jar,String(item.jar));
      assert.equal(container.querySelector('.is-first').dataset.jar,String(item.flags.indexOf('선공')));
      assert.equal(container.querySelector('#first-seat-heading').textContent,sideName(item.first)+' 선공!');
      assert.equal(container.querySelector('.jar-caption').textContent,sideName(item.first)+' 선공 · '+sideName(1-item.first)+' 후공');
      assert.ok([...container.querySelectorAll('button')].every(button=>button.disabled));
    }
    assert.equal(views[0].container.innerHTML,views[1].container.innerHTML);
    assert.equal(JSON.stringify(drawn),snapshot,'drawing a flag never redraws the outcome');
    // The chosen flag describes the choosing host's side (side zero): choosing
    // 후공 makes side one start. The shared heading must reflect that turn.
    assert.equal(item.flags[item.jar]==='선공',drawn.firstSide===0);
  }
});

test('both jar positions use the same half-range boundary and never reroll on duplicate, restore or begin-play',t=>{
  let sample=.25,locked=false,now=Date.UTC(2026,11,16,0);
  t.mock.method(Math,'random',()=>{assert.equal(locked,false,'an accepted draw must not sample again');return sample;});
  t.mock.method(Date,'now',()=>now);
  for(const mode of modes)for(const jar of [0,1])for(const [value,side] of [[0,0],[.25,0],[.5-Number.EPSILON,0],[.5,1],[.75,1],[1-Number.EPSILON,1]]){
    locked=false;sample=value;const game=create(mode);
    const drawn=act(game,{type:'draw-first-seat',jar}),result=structuredClone(drawn.firstSeatDraw),at=drawn.firstSeatAt;
    assert.equal(drawn.firstSide,side);assert.equal(drawn.firstSeatDraw.flags[jar],side===0?'선공':'후공');
    locked=true;
    assert.equal(act(drawn,{type:'draw-first-seat',jar}),drawn);
    assert.equal(act(drawn,{type:'draw-first-seat',jar:1-jar}),drawn);
    const restored=restoreGame(JSON.parse(JSON.stringify(drawn)));
    assert.equal(restored.firstSeatAt,at);assert.deepEqual(restored.firstSeatDraw,result);
    assert.equal(act(restored,{type:'draw-first-seat',jar:1-jar}),restored);
    now=at+FIRST_SEAT_SPIN_MS-1;assert.equal(act(restored,{type:'begin-play'}),restored);
    now=at+FIRST_SEAT_SPIN_MS;const playing=act(restored,{type:'begin-play'});
    assert.equal(playing.phase,'roll');assert.equal(playing.firstSide,side);assert.equal(activeSeat(playing),side);
    assert.deepEqual(playing.firstSeatDraw,result);assert.equal(playing.chosenJar,jar);
    assert.equal(act(playing,{type:'draw-first-seat',jar:1-jar}),playing);
  }
});

test('a new best-of-three round clears both flags and draws afresh at the same chosen position',t=>{
  let sample=.25,now=Date.UTC(2026,11,16,1);
  t.mock.method(Math,'random',()=>sample);t.mock.method(Date,'now',()=>now);
  const dom=new JSDOM('<section></section>'),container=dom.window.document.querySelector('section');
  t.after(()=>dom.window.close());
  const ui=createJarOpening(container,()=>{});
  for(const mode of modes)for(const jar of [0,1]){
    sample=.25;const drawn=act(create(mode),{type:'draw-first-seat',jar});
    ui.render(drawn,{revealed:true,sideName});assert.equal(labels(container)[jar],'선공');
    const oldResult=structuredClone(drawn.firstSeatDraw);
    const finished=restoreGame({...drawn,phase:'won',winner:0,firstSeatAt:null,
      pawns:drawn.pawns.map((pieces,side)=>pieces.map(()=>side===0?[FINISH]:[]))});
    const fresh=nextRound(finished);
    assert.equal(fresh.phase,'opening');assert.equal(fresh.series.round,2);assert.notEqual(fresh.roundId,drawn.roundId);
    for(const field of ['firstSeatDraw','firstSeatAt','firstSide','firstSeat','chosenJar'])assert.equal(fresh[field],undefined,field+' must not survive into the next round');
    ui.render(fresh,{canChoose:true,sideName});assert.deepEqual(labels(container),['','']);
    assert.equal(container.querySelector('.is-first'),null);
    assert.equal(act(fresh,{type:'draw-first-seat',jar,roundId:drawn.roundId,revision:drawn.revision}),fresh);
    now+=5000;sample=.75;const second=act(fresh,{type:'draw-first-seat',jar});
    assert.equal(second.firstSide,1);assert.notDeepEqual(second.firstSeatDraw.flags,oldResult.flags);
    ui.render(second,{revealed:true,sideName});assert.equal(labels(container)[jar],'후공');
    assert.deepEqual(drawn.firstSeatDraw,oldResult,'a later round cannot alter the previous result');
    const tied=restoreGame({...second,phase:'won',winner:1,firstSeatAt:null,
      pawns:second.pawns.map((pieces,side)=>pieces.map(()=>side===1?[FINISH]:[]))});
    const third=nextRound(tied);assert.equal(third.series.round,3);assert.notEqual(third.roundId,second.roundId);
    assert.equal(third.firstSeatDraw,undefined);
    now+=5000;const thirdDraw=act(third,{type:'draw-first-seat',jar});
    assert.deepEqual(thirdDraw.firstSeatDraw.flags,second.firstSeatDraw.flags,'fresh randomness may repeat the same placement; rounds do not force alternation');
  }
});
