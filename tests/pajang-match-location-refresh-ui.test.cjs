const assert=require('node:assert/strict');
const test=require('node:test');
const {fixture,wait,clone}=require('./pajang-today-fixture.cjs');

async function locationFixture(t){
  let enabled=true,version=0,saved=false;
  const listeners=new Set(),positions=[],writes=[];
  const locationService={
    acceptPreference(){},
    subscribe(_account,listener){listeners.add(listener);return ()=>listeners.delete(listener);},
    readPosition({signal}){return new Promise((resolve,reject)=>{
      positions.push({resolve,signal});
      signal?.addEventListener('abort',()=>reject(Object.assign(new Error('cancelled'),{name:'AbortError'})),{once:true});
    });},
  };
  const summary=()=>({combinedScore:enabled&&saved?84:69,scoreStatus:'provisional',
    answerPercent:80,answerCommon:5,answerSame:4,assessmentSimilarity:null,commonTests:0});
  const peer={id:'location-peer',name:'가까운 친구',region:'서울특별시',interest:'book',gender:'female',avatarId:9,
    sent:false,received:false,match:80,matchCommon:5,
    activity:{kind:'assessment',text:'',at:new Date().toISOString()}};
  const ok=data=>({data:clone(data),error:null});
  const f=await fixture(t,{hash:'#harmony',quiet:true,locationEnabled:true,locationService,rpc(name,args,state){
    if(name==='pajang_assessment_matches')return ok({items:[{...peer,...summary()}],total:1,next:null});
    if(name==='pajang_assessment_peer')return ok({person:peer.id,match:summary(),results:[],comparison:[],intro:null});
    if(name==='pajang_member'){
      if(args.p_action==='radar-enable'){
        writes.push(clone(args));saved=true;
      }
      return ok({...state,locationEnabled:enabled,locationVersion:version,radarOn:enabled&&saved});
    }
  }});
  const score=element=>element?.querySelector('.assessment-combined-score')?.textContent.replace(/\s+/g,'').replace('잠정','');
  const profile=()=>f.w.document.querySelector('dialog[open] .assessment-peer');
  const peerReads=()=>f.calls.filter(call=>call.name==='pajang_assessment_peer').length;
  const changePreference=next=>{
    enabled=next;version+=1;
    for(const listener of listeners)listener({enabled,version});
  };
  const completePosition=()=>positions[0].resolve({latitude:37.5,longitude:127});
  await wait(()=>positions.length===1&&f.cards().length===1);
  return {...f,positions,writes,score,profile,peerReads,changePreference,completePosition};
}

test('saving location and turning it off immediately refresh both the matching list and an open profile',async t=>{
  const f=await locationFixture(t);
  assert.equal(f.score(f.cards()[0]),'인연점수69점'); // Incomplete factors retain a neutral ranking prior; the API marks this provisional.
  f.cards()[0].querySelector('.person').click();
  await wait(()=>f.score(f.profile())==='인연점수69점');
  const initialListReads=f.assessmentMatchCalls().length,initialPeerReads=f.peerReads();
  f.completePosition();
  await wait(()=>f.writes.length===1&&f.assessmentMatchCalls().length>initialListReads
    &&f.peerReads()>initialPeerReads&&f.score(f.cards()[0])==='인연점수84점'&&f.score(f.profile())==='인연점수84점');
  assert.equal(f.writes[0].p_data.accountId,'account-one');
  assert.equal(f.writes[0].p_data.locationVersion,0);
  assert.equal(f.writes[0].p_data.automatic,true);
  const locatedListReads=f.assessmentMatchCalls().length,locatedPeerReads=f.peerReads();
  f.changePreference(false);
  await wait(()=>f.assessmentMatchCalls().length>locatedListReads&&f.peerReads()>locatedPeerReads
    &&f.score(f.cards()[0])==='인연점수69점'&&f.score(f.profile())==='인연점수69점');
  assert.equal(f.positions.length,1,'turning sharing off does not request another position');
  assert.equal(f.cards()[0].querySelector('.assessment-combined-details'),null);
  assert.equal(f.profile().querySelector('.assessment-combined-details'),null);
  assert.doesNotMatch(f.cards()[0].textContent,/\d+개 일치|\d+문항|거리점수|나이점수|생년월일|37\.5|127/);
});

test('turning location off cancels a pending position so a late result cannot restore a proximity score',async t=>{
  const f=await locationFixture(t);
  f.cards()[0].querySelector('.person').click();
  await wait(()=>f.score(f.profile())==='인연점수69점');
  const listReads=f.assessmentMatchCalls().length,profileReads=f.peerReads();
  f.changePreference(false);
  await wait(()=>f.positions[0].signal.aborted&&f.assessmentMatchCalls().length>listReads&&f.peerReads()>profileReads);
  f.completePosition();
  await new Promise(setImmediate);
  assert.equal(f.writes.length,0,'a cancelled reading never reaches radar-enable');
  assert.equal(f.score(f.cards()[0]),'인연점수69점');
  assert.equal(f.score(f.profile()),'인연점수69점');
  assert.equal(f.positions.length,1);
});
