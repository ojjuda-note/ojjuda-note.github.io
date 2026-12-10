'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {ACTIVITY_OPTIONS, THEMES, matchActivity, matches, indoorWaterpark, styleAdvice} = require('../../features/doori/date-themes.js');
const place = (name,summary='',extra={}) => ({name,summary,kind:'unique',...extra});

test('activity choices separate real fishing from viewing, market names and fishing bans',()=>{
  assert.deepEqual(ACTIVITY_OPTIONS.map(p=>p.id),['fishing','hiking','rides','bowling','arcade','skating','skiing','sledding','waterpark','craft','art','walk','drive','cafe','foodie','night','festival']);
  assert(THEMES.some(p=>p.id==='fishing'));assert(THEMES.some(p=>p.id==='hiking'));
  const good=[place('고요한 낚시터'),place('겨울 강마을','예약을 받아 얼음낚시 체험을 운영해요.'),
    place('바다 선상낚시 체험'),place('실내 낚시카페','낚싯대를 빌려 직접 즐길 수 있어요.',{kind:'cafe',indoor:true})];
  const bad=[place('해안 어항','선상낚시 어선이 출항하는 풍경을 바라봐요.'),place('밤바다낚시터','낚시가 금지된 구역입니다.'),
    place('낚시박물관','낚싯대를 빌려 쓰던 어민들의 생활을 소개해요.'),place('바다낚시 수산시장'),
    place('낚시터 식당','민물 생선 요리를 맛보세요.',{kind:'food'}),place('낚시용품 전문점')];
  for(const candidate of good){assert(matchActivity(candidate,'fishing'),candidate.name);assert(matches(candidate,'fishing'));}
  for(const candidate of bad)assert(!matchActivity(candidate,'fishing'),candidate.name);
});

test('hiking selects mountain routes without attributing a nearby summit to an easy walk, cable car or museum',()=>{
  for(const candidate of [place('북한산 백운대 등산로'),place('황령산 봉수대 산행','',{category:'unique',tags:['등산','전망대']}),
    place('산악 국립공원','능선까지 걸어 오르는 산행 코스예요.')])assert(matchActivity(candidate,'hiking'));
  for(const candidate of [place('관악산자연공원','정상 등산과 구분해 가까운 산책 구역을 골라 걸어요.',{kind:'walk'}),
    place('국립산악박물관','옛 산행 장비를 보며 산을 오르는 방식의 변화를 살펴봐요.'),place('금오산케이블카','정상까지의 등산은 별도 코스예요.'),
    place('등산용품점'),place('봉우리 전망대','계곡 너머 산의 등산로가 보여요.'),place('보행교 산책로'),
    place('고개 등산로','이번에는 입산 금지입니다.')])assert(!matchActivity(candidate,'hiking'),candidate.name);
  assert(matchActivity(place('메타세쿼이아 산책길'),'walk'));assert(!matchActivity(place('백운대 등산로'),'walk'));
  assert(matchActivity(place('놀이공원 롤러코스터'),'rides'));assert(!matchActivity(place('국립미술관'),'rides'));
  assert(matchActivity(place('국립산악박물관'),'art'));assert(!matchActivity(place('음악회'), 'art'));
});

test('reasons and clothing mention only the activities of the currently open itinerary day',()=>{
  const dayA={stops:[place('항구의 횟집','',{kind:'food'}),place('선상낚시 체험')]};
  const dayB={stops:[place('국립산악박물관'),place('능선 등산로')]};
  const dayC={stops:[place('어시장 전시관')]};
  const course={theme:'auto',likes:['fishing','hiking'],days:[dayA,dayB,dayC]};
  const a=styleAdvice(course,0),b=styleAdvice(course,1),c=styleAdvice(course,2);
  assert.match(a.reason,/선상낚시/);assert.match(a.outfit,/낚시/);assert.doesNotMatch(a.outfit,/등산화/);
  assert.match(b.reason,/능선 등산로/);assert.match(b.outfit,/등산화/);assert.doesNotMatch(b.outfit,/낚시/);
  assert.doesNotMatch(c.reason+c.outfit,/함께 낚시|산행|등산화/);
});

test('sports, arcades and waterparks match their own visit and ground dynamic plans and preferences',()=>{
  const cases=[
    ['bowling',place('청춘 볼링센터','',{indoor:true}),place('볼링장 옆 식당','바로 옆에 볼링장이 있어요.',{kind:'food'})],
    ['arcade',place('실내 리듬게임 오락실'),place('천장 있는 쇼핑 아케이드')],
    ['skating',place('겨울 광장','열린 광장에서 스케이트를 탈 수 있어요.',{indoor:false}),place('스케이트보드 파크')],
    ['skiing',place('산 리조트','스키 슬로프를 개방해요.'),place('수상스키장')],
    ['sledding',place('얼음썰매장','',{indoor:false}),place('썰매장 전망대')],
    ['waterpark',place('푸른 워터파크 실내존'),place('워터파크 앞 식당','워터파크 옆에서 식사해요.',{kind:'food'})]
  ];
  for (const [id,good,bad] of cases) {
    assert(matchActivity(good,id),id); assert(matches(good,'dynamic'),good.name);
    assert(!matchActivity(bad,id),bad.name); assert(!matches(bad,'dynamic'),bad.name);
    const a=styleAdvice({theme:'dynamic',likes:[id],days:[{stops:[good]}]});assert(a.reason.includes(good.name));
  }
  const verified=place('지역 체육센터','회원과 일반 방문객이 볼링을 칠 수 있어요.',{indoor:true});
  assert(matchActivity(verified,'bowling')); assert.match(styleAdvice({days:[{stops:[verified]}]}).outfit,/볼링화/);
  assert(matchActivity(place('라운드원 게임센터','',{tags:['오락실']}),'arcade'));
  assert(matchActivity(place('게임박물관','고전 아케이드 게임을 직접 플레이할 수 있어요.',{tags:['아케이드게임']}),'arcade'));
  assert(!matchActivity(place('게임박물관','고전 아케이드 게임을 직접 플레이할 수 있어요.'),'arcade'));
  assert(!matchActivity(place('게임박물관','고전 게임기를 전시해요.',{tags:['아케이드게임']}),'arcade'));
  assert(!matchActivity(place('방탈출 미션게임센터','암호를 풀어 방을 탈출하는 실내 미션 게임이에요.'),'arcade'));
  const vr=place('브이알존 코엑스','가상현실 헤드셋을 쓰고 슈팅 게임을 해 볼 수 있어요.',{tags:['아케이드게임','VR게임','게임센터']});
  const missions=place('런닝맨 강릉점','함께 몸을 움직이며 여러 미션에 도전할 수 있어요.',{tags:['미션게임','실내체험']});
  for(const item of [vr,missions]){assert(!matchActivity(item,'arcade')); assert(matches(item,'dynamic'));}
});

test('indoor weather exception requires a confirmed indoor waterpark or a named indoor-only visit',()=>{
  assert(indoorWaterpark(place('푸른 워터파크 실내존','야외 시설과 따로 운영해요.',{indoor:true})));
  assert(indoorWaterpark(place('온천 워터파크','실내 구역만 이용하는 코스예요.',{indoor:true})));
  assert(!indoorWaterpark(place('복합 워터파크','실내외 파도풀을 함께 즐길 수 있어요.',{indoor:true})));
  assert(!indoorWaterpark(place('워터파크 실내존·야외존','',{indoor:true})));
  assert(!indoorWaterpark(place('워터파크 실내존','',{indoor:false})));
});
