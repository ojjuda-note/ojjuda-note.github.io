const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const visitorsPath=process.env.ADMIN_VISITORS_PATH||path.resolve(__dirname,'../admin/visitors.js');
const visitorsSource=fs.readFileSync(visitorsPath,'utf8');
const day=(n)=>new Date(Date.UTC(2026,10,11+n)).toISOString().slice(0,10);
const sourceKeys=['direct','naver','google','search','social','external','internal','campaign'];
function fixture(){
  return {started_at:'2026-11-01T00:00:00Z',today_date:'2026-12-10',today:30,month:30,total:30,
    daily:Array.from({length:30},(_,i)=>({period:day(i),visits:i===29?30:0})),
    hourly:Array.from({length:24},(_,hour)=>({hour,visits:hour===9?30:0})),
    weekday:Array.from({length:7},(_,i)=>({day:i+1,visits:i===3?30:0})),
    features:[{feature:'agit',uses:12},{feature:'pajang',uses:4}],
    sources:sourceKeys.map(source=>({source,visits:source==='direct'?30:0})),
    guest_games:[{feature:'game_tank',uses:2}],guest_boards:[{feature:'park',uses:3}],
    agit_details:[{detail:'agit_stamp',uses:4}],arcade_details:[{detail:'arcade_game_tank',uses:2}],
    pajang_visits:{started_at:'2026-11-14T00:00:00Z',uses:4},
    fortune_visits:{started_at:'2026-11-13T00:00:00Z',biorhythm_started_at:'2026-11-13T00:00:00Z',
      daily:Array.from({length:30},(_,i)=>({period:day(i),tarot:i===29?2:0,saju:i===29?3:0,biorhythm:i<2?null:i===29?4:0}))}
  };
}
async function setup(t,data=fixture()){
  const dom=new JSDOM('<main id="root"></main>',{url:'https://admin.test/',runScripts:'outside-only'});
  const window=dom.window,root=window.document.querySelector('#root');let owner='synthetic-admin',change,fail=false,pending=null;
  const client={rpc:async name=>{
    if(name==='admin_guest_visit_stats')return{data:{today:1,month:1,total:1,started_at:'2026-11-01T00:00:00Z',daily:[],monthly:[]}};
    if(name==='admin_campaign_signup_stats')return{data:{model:'session24h-confirm7d',started_at:'2026-11-01T00:00:00Z',date_from:'2026-11-11',date_to:'2026-12-10',totals:{visits:0,signup_starts:0,confirmed_signups:0},rows:[]}};
    if(pending)return pending;if(fail)return{error:{message:'synthetic offline'}};return{data};
  },auth:{onAuthStateChange(fn){change=fn;return{data:{subscription:{unsubscribe(){}}}}}}};
  window.eval(visitorsSource);
  const api=window.OjjudaAdminVisitors.mount({container:root,client,getAdminId:()=>owner});
  await api.refresh();
  t.after(()=>{api.destroy();dom.window.close();});
  return{root,api,window,setData(next){data=next;},setError(value){fail=value;},setPending(value){pending=value;},logout(){owner=null;change('SIGNED_OUT',null);}};
}
const insight=root=>root.querySelector('.visitor-insights');
const findChart=(root,title)=>[...root.querySelectorAll('.visitor-chart-card')].find(x=>x.querySelector('h4')?.textContent===title);

test('valid statistics retain all nine charts and 30/24/7 exact time buckets',async t=>{
  const {root}=await setup(t);
  assert.equal(root.querySelectorAll('.visitor-chart-card').length,9);
  assert.equal(root.querySelectorAll('.visitor-chart-col').length,61);
  assert.equal(root.querySelectorAll('.visitor-chart-error').length,0);
  assert.match(insight(root).textContent,/타로.*이전 서비스/);assert.match(insight(root).textContent,/사주.*이전 서비스/);
});

test('retired fanpages and agit_fanpages remain visible without breaking any chart',async t=>{
  const data=fixture();data.features.push({feature:'fanpages',uses:6});
  data.guest_boards.push({feature:'fanpages',uses:1});data.agit_details.push({detail:'agit_fanpages',uses:5});
  const {root}=await setup(t,data);
  assert.equal(root.querySelectorAll('.visitor-chart-card').length,9);assert.equal(root.querySelectorAll('.visitor-chart-error').length,0);
  const boards=findChart(root,'비회원 인기 게시판'),details=findChart(root,'오쭈다 라운지 · 세부 항목');
  assert.match(boards.textContent,/팬페이지.*이전 서비스/);assert.match(boards.textContent,/1회/);
  assert.match(details.textContent,/팬페이지.*이전 서비스/);assert.match(details.textContent,/5회/);
});

test('new features and more than 24 game breakdowns are shown without dropping unknown totals',async t=>{
  const data=fixture();data.features.push({feature:'fortune',uses:6},{feature:'game_ant',uses:2},{feature:'future_service',uses:7});
  data.guest_games.push({feature:'game_ant',uses:2});
  data.arcade_details=Array.from({length:26},(_,i)=>({detail:`arcade_game_future_${i}`,uses:i+1}));
  const {root}=await setup(t,data),features=findChart(root,'많이 선택한 기능');
  assert.equal(root.querySelectorAll('.visitor-chart-error').length,0);assert.match(features.textContent,/오늘의 운세/);assert.match(features.textContent,/개미/);
  const unknown=features.querySelector('[data-feature="future_service"]');assert.ok(unknown);assert.match(unknown.textContent,/이름 확인 필요/);assert.match(unknown.textContent,/7회/);
  assert.equal(findChart(root,'오락실 · 게임별').querySelectorAll('.visitor-rank-row').length,26);
  assert.match(findChart(root,'오락실 · 게임별').textContent,/26회/);assert.equal(root.querySelectorAll('.visitor-chart-col').length,61);
});

test('a malformed feature count fails only its chart and recovers on refresh without becoming zero',async t=>{
  const data=fixture();data.features[0].uses=null;
  const {root,api,setData}=await setup(t,data),features=findChart(root,'많이 선택한 기능');
  assert.ok(features.classList.contains('visitor-chart-error'));assert.match(features.textContent,/확인하지 못/);
  assert.equal(features.querySelectorAll('.visitor-rank-row').length,0);assert.equal(root.querySelectorAll('.visitor-chart-col').length,61);
  assert.equal(root.querySelectorAll('.visitor-chart-error').length,1);
  setData(fixture());await api.refresh();assert.equal(root.querySelectorAll('.visitor-chart-error').length,0);assert.match(findChart(root,'많이 선택한 기능').textContent,/12회/);
});

test('invalid dates and duplicate time buckets are rejected locally instead of fabricated',async t=>{
  const data=fixture();data.daily[4].period='2026-02-30';
  const {root,api,setData}=await setup(t,data);
  assert.ok(findChart(root,'날짜별 방문').classList.contains('visitor-chart-error'));
  assert.equal(root.querySelectorAll('.visitor-chart-col').length,31);assert.equal(root.querySelectorAll('.visitor-chart-error').length,1);
  const changed=fixture();changed.hourly[2].hour=1;setData(changed);await api.refresh();
  assert.ok(findChart(root,'시간별 방문').classList.contains('visitor-chart-error'));assert.equal(root.querySelectorAll('.visitor-chart-col').length,37);
});

test('conflicting duplicate features and invalid numeric types are not silently coalesced',async t=>{
  const {root,api,setData}=await setup(t);
  for(const invalid of [-1,false,'',Number.NaN,Number.POSITIVE_INFINITY]){
    const data=fixture();data.guest_games[0].uses=invalid;setData(data);await api.refresh();
    assert.ok(findChart(root,'비회원 인기 게임').classList.contains('visitor-chart-error'));assert.equal(root.querySelectorAll('.visitor-chart-col').length,61);
  }
  const duplicate=fixture();duplicate.features.push({...duplicate.features[0],uses:99});setData(duplicate);await api.refresh();
  assert.ok(findChart(root,'많이 선택한 기능').classList.contains('visitor-chart-error'));
});

test('optional reports retain their collection-start contract and never double count a feature',async t=>{
  const data=fixture();data.features=[{feature:'agit',uses:7},{feature:'agit',uses:7},{feature:'pajang',uses:7},{feature:'biorhythm',uses:8}];delete data.pajang_visits;delete data.fortune_visits;
  const {root,api,setData}=await setup(t,data);let features=findChart(root,'많이 선택한 기능');
  assert.equal(features.querySelector('[data-feature="pajang"]'),null);assert.equal(features.querySelector('[data-feature="biorhythm"]'),null);
  assert.match(features.textContent,/불러오지 못/);assert.equal(features.querySelectorAll('[data-feature="agit"]').length,1);assert.match(features.querySelector('[data-feature="agit"]').textContent,/7회/);
  const next=fixture();next.features.push({feature:'biorhythm',uses:9});setData(next);await api.refresh();features=findChart(root,'많이 선택한 기능');
  assert.equal(features.querySelectorAll('[data-feature="biorhythm"]').length,1);assert.match(features.querySelector('[data-feature="biorhythm"]').textContent,/4회/);
});

test('RPC failure remains visible, retries recover, and logout discards an outstanding graph response',async t=>{
  const {root,api,setError,setPending,logout}=await setup(t);
  setError(true);await api.refresh();assert.match(insight(root).textContent,/불러오지 못/);assert.equal(root.querySelectorAll('.visitor-body .visitor-card').length,3);
  setError(false);await api.refresh();assert.equal(root.querySelectorAll('.visitor-chart-card').length,9);
  let resolve;setPending(new Promise(done=>{resolve=done;}));const refresh=api.refresh();logout();resolve({data:fixture()});await refresh;
  assert.equal(insight(root).childElementCount,0);assert.match(root.textContent,/다시 로그인/);
});

test('zero counts remain real zeroes while missing summary data is reported separately',async t=>{
  const data=fixture();data.today=0;data.month=0;data.total=0;
  const {root,api,setData}=await setup(t,data);assert.match(root.querySelector('.visitor-site-cards').textContent,/0회/);
  data.total=null;setData(data);await api.refresh();
  assert.match(insight(root).textContent,/방문 합계를 확인하지 못/);assert.equal(root.querySelectorAll('.visitor-chart-card').length,9);
});
