const assert=require('node:assert/strict');
const path=require('node:path');
const {createRequire}=require('node:module');
const {JSDOM}=require('jsdom');
const personalityCatalog=require('../features/pajang/assessments/catalog-personality.json');
const clinicalCatalog=require('../features/pajang/assessments/catalog-clinical.json');
const typeCatalog=require('../features/pajang/assessments/catalog-types.json');
const adultCatalog=require('../features/pajang/assessments/catalog-adult.json');
const starterCatalog=require('../features/pajang/assessments/match-starter.json');

const feature=path.resolve(__dirname,'../features/pajang');
const {build}=createRequire(path.join(feature,'package.json'))('esbuild');
const turn=()=>new Promise(resolve=>setTimeout(resolve,10));
const wait=async(check,message='condition should be met')=>{
  for(let i=0;i<300;i++){if(check())return;await turn();}
  assert.ok(check(),message);
};
const clone=value=>JSON.parse(JSON.stringify(value));

let bundle;
function program(){
  bundle??=build({stdin:{resolveDir:feature,loader:'tsx',contents:`
    import {createRoot} from 'react-dom/client';
    import StationApp from './src/app/station-app';
    let root;
    window.mountStationApp=()=>{root=createRoot(document.getElementById('root'));root.render(<StationApp initialStation={window.stationState}/>);};
    window.unmountStationApp=()=>{root?.unmount();root=null;};
    window.mountStationApp();
  `},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',
    define:{'process.env.NODE_ENV':'"production"'}}).then(result=>result.outputFiles[0].text);
  return bundle;
}

async function fixture(t,options={}){
  const dom=new JSDOM('<!doctype html><div id="root"></div>',
    {url:options.url??'https://match.test/features/pajang/station.html'+(options.hash??''),runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window;
  if(options.pointerEvents===false)delete w.PointerEvent;
  if(options.pointerEvents===true)w.PointerEvent=class extends w.MouseEvent {
    constructor(type,init={}){super(type,init);Object.defineProperties(this,{
      pointerId:{value:init.pointerId??1},pointerType:{value:init.pointerType??'mouse'},
      isPrimary:{value:init.isPrimary!==false}
    });}
  };
  w.scrollTo=()=>{};
  w.HTMLElement.prototype.scrollTo=()=>{};
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){if(this.open){this.open=false;this.dispatchEvent(new w.Event('close'));}};
  w.OjjudaLocation=options.locationService??{acceptPreference(){},subscribe(){return ()=>{};}};
  w.pajangArt={};
  const me={id:'pajang-me',name:'보리',region:'서울특별시',interest:'book',avatarId:101,gender:'male'};
  const recentAt=new Date().toISOString();
  const state={day:options.day??'2026-11-30',slot:options.slot??'pm',nextAt:new Date(Date.now()+3600000).toISOString(),
    question:options.question??{id:1,q:['오늘의 질문']},me,people:[],signals:[],messages:[],authenticated:true,
    remaining:2,freeRemaining:2,paidRemaining:0,purchasingEnabled:true,
    locationEnabled:options.locationEnabled??false,locationVersion:0,
    locationChecked:options.locationChecked??false,radarOn:false};
  const matched={
    id:'pajang-a',name:'은하',region:'서울특별시',interest:'book',gender:'female',avatarId:9,
    sent:false,received:false,match:80,matchCommon:5,
    activity:{kind:'balance',text:'그쪽이 더 솔직해 보여서요.',day:'2026-11-30',at:recentAt}
  };
  const fresh={
    id:'pajang-b',name:'단비',region:'부산광역시',interest:'walk',gender:'male',avatarId:12,
    sent:false,received:false,match:null,matchCommon:0,
    activity:{kind:'intro',text:'주말엔 걷고 커피 마셔요.',day:null,at:'2026-11-29T09:00:00+00:00'}
  };
  const feedRows=[
    {...matched,choice:0,reason:'그쪽이 더 솔직해 보여서요.',at:'2026-11-30T10:00:00+00:00'},
    {...fresh,choice:1,reason:'',at:'2026-11-30T09:00:00+00:00',match:50,matchCommon:4},
  ];
  // These are synthetic member results, with the real published catalog and RPC shape.
  // All-three IPIP Love answers sum to 27. Public peer scores are synthetic.
  const assessment=personalityCatalog.find(item=>item.id==='ipip_love');
  const dimension=assessment.dimensions[0];
  const score=raw=>({id:dimension.id,label:dimension.label,raw,min:9,max:45,
    position:Number((100*(raw-9)/36).toFixed(4)),items:9});
  const ownAssessment={testId:assessment.id,version:assessment.version,revision:1,
    answers:Object.fromEntries(assessment.questions.map(question=>[question.id,3])),scores:[score(27)],
    shared:true,visible:true,sharedUntil:new Date(Date.now()+365*86400000).toISOString(),
    createdAt:recentAt,updatedAt:recentAt,clinical:false,sensitive:false};
  const comparedScore=raw=>({id:dimension.id,label:dimension.label,mine:27,peer:raw,min:9,max:45,
    minePosition:50,peerPosition:score(raw).position});
  const comparisons={
    [matched.id]:{raw:27,combinedScore:82,answerPercent:80,answerCommon:5,answerSame:4,assessmentSimilarity:100,commonTests:1},
    [fresh.id]:{raw:36,combinedScore:70,answerPercent:100,answerCommon:5,answerSame:5,assessmentSimilarity:75,commonTests:1},
  };
  // Server-only distance/age scores reverse the previous 60/40 order:
  // 88*0.5+70*0.3+85*0.2=82 comes before 90*0.5+40*0.3+65*0.2=70.
  // The public response contains neither those component scores nor raw inputs.
  const assessmentRows=[matched,fresh].map(person=>{
    const {raw,...match}=comparisons[person.id];
    return {...person,match:null,matchCommon:0,...match,sharedTests:[assessment.id],
      similarity:match.assessmentSimilarity,
      activity:{kind:'assessment',text:'공개한 성향검사 1개를 함께 비교했어요.',at:recentAt},
      reasons:[{...comparedScore(raw),testId:assessment.id,testTitle:assessment.title,
        title:assessment.title,dimension:dimension.id,
        difference:Math.abs(comparedScore(raw).minePosition-comparedScore(raw).peerPosition)}]};
  });
  function publicAssessment(peer){
    const {answers,...publicResult}=ownAssessment;
    const {raw,...match}=comparisons[peer];
    return {person:peer,intro:null,match,
      // peer_results returns metadata inline, without an owner catalog or answers.
      results:[{...publicResult,scores:[score(raw)],title:assessment.title,
        dimensions:assessment.dimensions,source:assessment.source}],
      comparison:[{testId:assessment.id,version:assessment.version,title:assessment.title,
        scores:[comparedScore(raw)]}]};
  }
  const starter={person:me.id,...clone(starterCatalog),answers:{},revision:0,shared:false,sharedUntil:null};
  const calls=[];const unknown=new Set();
  const db={auth:{getSession:async()=>({data:{session:{access_token:'member-token',user:{id:'account-one',is_anonymous:false}}},error:null}),
      onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
    rpc(name,args){
      calls.push({name,args:clone(args??{})});
      const overridden=options.rpc?.(name,args,state);
      if(overridden!==undefined)return Promise.resolve(overridden);
      let payload;
      if(name==='pajang_member')payload=state;
      else if(name==='pajang_assessments')payload={person:me.id,
        catalog:[...typeCatalog,...personalityCatalog,...adultCatalog,...clinicalCatalog].map(item=>({...item,enabled:true})),
        results:[ownAssessment],intro:null};
      else if(name==='pajang_match_starter')payload=starter;
      else if(name==='pajang_match_starter_save'){
        if(args.p_person!==state.me.id||args.p_revision!==starter.revision)return Promise.resolve({data:null,error:{code:'40001',message:'답변이 바뀌었어요. 다시 불러와 주세요.'}});
        Object.assign(starter,{answers:clone(args.p_answers),revision:starter.revision+1,shared:args.p_share,sharedUntil:args.p_share?new Date(Date.now()+365*86400000).toISOString():null});
        payload=starter;
      }
      else if(name==='pajang_match_starter_delete'){
        if(args.p_person!==state.me.id||args.p_revision!==starter.revision)return Promise.resolve({data:null,error:{code:'40001',message:'답변이 바뀌었어요. 다시 불러와 주세요.'}});
        Object.assign(starter,{answers:{},revision:starter.revision+1,shared:false,sharedUntil:null});payload=starter;
      }
      else if(name==='pajang_assessment_matches'){
        const items=assessmentRows.filter(person=>args.p_gender==='all'||person.gender===args.p_gender);
        payload={items,total:items.length,next:null};
      }
      else if(name==='pajang_assessment_peer'){
        if(![matched.id,fresh.id].includes(args.p_peer))return Promise.resolve({data:null,error:{code:'42501',message:'이 프로필을 이용할 수 없어요.'}});
        payload=publicAssessment(args.p_peer);
      }
      else if(name==='pajang_balance_day')payload={day:state.day,questionIndex:2,today:state.day,
        mine:options.quiet?{}:{choice:0},
        total:0,skipped:0,choices:[{index:0,count:0},{index:1,count:0},{index:2,count:0},{index:3,count:0}],
        same:{count:0,items:[]},other:{count:0,items:[]},remaining:state.remaining};
      else if(name==='pajang_match_people')payload={day:state.day,windowDays:30,items:clone([matched,fresh]),
        total:2,next:null};
      else if(name==='pajang_pick_days')payload={today:state.day,firstDay:'2026-11-17',items:clone((options.pickDays??[
        {day:state.day,kind:'balance',questionIndex:2,answers:2,choices:[{index:0,count:2},{index:1,count:0},{index:2,count:0},{index:3,count:0}],
          questions:[],windows:[{slot:'pm',kind:'balance',questionIndex:2,question:'밸런스 질문',count:2,mine:{choice:0}}],mine:{choice:0}},
        {day:'2026-11-29',kind:'balance',questionIndex:1,answers:3,choices:[{index:0,count:1},{index:1,count:2},{index:2,count:0},{index:3,count:0}],
          questions:[],windows:[{slot:'am',kind:'balance',questionIndex:1,question:'지난 밸런스',count:3,mine:{choice:1}}],mine:{choice:1}},
        {day:'2026-11-28',kind:'question',questionIndex:null,answers:2,older:1,
          choices:[],questions:[{slot:'pm',question:'연인과 다툰 날, 나는?'}],
          windows:[{slot:'pm',kind:'question',questionIndex:null,question:'연인과 다툰 날, 나는?',count:2,mine:{answered:true}}],mine:{answered:true}}]).slice(0,args.p_days))};
      else if(name==='pajang_pick_day')payload=options.dayWindows?.[args.p_day]
        ?{day:args.p_day,today:state.day,kind:options.dayWindows[args.p_day].kind,
          questionIndex:options.dayWindows[args.p_day].questionIndex??null,
          choices:clone(options.dayWindows[args.p_day].choices??[]),questions:[],
          windows:clone(options.dayWindows[args.p_day].windows),
          total:(options.dayWindows[args.p_day].items??[]).length,offset:0,next:null,
          items:clone(options.dayWindows[args.p_day].items??[])}
        :{day:args.p_day,today:state.day,kind:args.p_day==='2026-11-28'?'question':'balance',
        questionIndex:args.p_day==='2026-11-28'?null:1,
        choices:[{index:0,count:1},{index:1,count:2},{index:2,count:0},{index:3,count:0}],
        questions:args.p_day==='2026-11-28'?[{slot:'pm',question:'연인과 다툰 날, 나는?'}]:[],
        windows:args.p_day==='2026-11-28'
          ?[{slot:'pm',kind:'question',questionIndex:null,question:'연인과 다툰 날, 나는?',count:2,mine:{answered:true}}]
          :[{slot:args.p_slot??'pm',kind:'balance',questionIndex:1,question:'지난 밸런스',count:2,mine:{choice:1}}],
        total:2,offset:0,next:null,items:args.p_day==='2026-11-28'
          ?[{id:'pajang-c',name:'하람',region:'서울특별시',interest:'book',gender:'male',avatarId:15,
             sent:false,received:false,at:Date.parse('2026-11-28T12:00:00Z'),own:true,slot:'pm',
             question:'연인과 다툰 날, 나는?',body:'일단 혼자 시간을 가졌어요.'}]
          :[{id:'pajang-a',name:'은하',region:'서울특별시',interest:'book',gender:'female',avatarId:9,
             sent:false,received:false,at:Date.parse('2026-11-29T10:00:00Z'),own:false,choice:1,reason:'그날은 그랬어요.'}]};
      else if(name==='pajang_card_backgrounds')payload=[];
      else if(name==='pajang_match_of')payload={percent:80,common:5,agree:4};
      else if(name==='pajang_balance_feed')payload=options.quiet
        ?{day:state.day,questionIndex:2,mine:{},items:[],total:0,next:null}
        :{day:state.day,questionIndex:2,mine:{choice:0},items:clone(feedRows),total:2,next:null};
      else if(name==='pajang_intros_list')payload={mine:null,items:[],total:0,next:null};
      else if(name==='pajang_assessment_signal'){
        const peer=assessmentRows.find(person=>person.id===args.p_peer);
        if(args.p_person!==state.me.id||!peer)return Promise.resolve({data:null,error:{code:'42501',message:'회원 정보를 다시 확인해 주세요.'}});
        if(!peer.sent){
          state.remaining-=1;state.freeRemaining=state.remaining;peer.sent=true;
          state.signals.push({src:state.me.id,dst:peer.id,day:state.day,note:args.p_note,at:Date.now()});
        }
        payload={sent:true,match:peer.received,remaining:state.remaining,freeRemaining:state.freeRemaining,
          paidRemaining:state.paidRemaining,purchasingEnabled:state.purchasingEnabled};
      }
      else if(name==='pajang_match_signal'){
        state.remaining-=1;
        payload={sent:true,match:false,remaining:state.remaining};
      }else if(name==='is_admin')payload=false;
      else{unknown.add(name);return Promise.resolve({data:null,error:null});}
      return Promise.resolve({data:clone(payload),error:null});
    }};
  const callRpc=db.rpc.bind(db);
  db.rpc=(...args)=>{const query=callRpc(...args);query.setHeader=()=>query;query.abortSignal=()=>query;return query;};
  w.stationState=state;
  w.OjjudaGetClient=async()=>db;
  w.eval(await program());
  t.after(()=>{w.unmountStationApp();w.close();});
  await wait(()=>w.document.querySelector('.station-nav [aria-current="page"]'));
  const cards=()=>[...w.document.querySelectorAll('#matches .matchcard')];
  return {w,cards,calls,state,starter,unknown,
    assessmentMatchCalls:()=>calls.filter(call=>call.name==='pajang_assessment_matches'),
    assessmentSignalCalls:()=>calls.filter(call=>call.name==='pajang_assessment_signal'),
    matchCalls:()=>calls.filter(call=>call.name==='pajang_match_people'),
    signalCalls:()=>calls.filter(call=>call.name==='pajang_match_signal'),
    slides:()=>[...w.document.querySelectorAll('.answer-board > *')],
    tabs:()=>[...w.document.querySelectorAll('.harmony-seg [role="tab"]')],
    picker:()=>w.document.querySelector('.question-picker'),
    options:()=>[...w.document.querySelectorAll('.answer-picker .answer-option')]};
}


module.exports={feature,wait,clone,program,fixture};
