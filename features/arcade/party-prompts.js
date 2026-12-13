// Local-only catalog. Never read member submissions, saved questions or remote packs.
(() => {
  'use strict';
  const bank={
    bomb:'과일 이름|나라 이름|두 글자 동물|빨간 음식|학교에 있는 물건|동그란 물건|노래 제목|운동 종목|편의점 간식|바다 생물|도시 이름|겨울에 필요한 물건|꽃 이름|주방 도구|교통수단|세 글자 단어'.split('|'),
    initial:'ㅅㄱ ㄱㅈ ㅂㅅ ㄷㅈ ㅈㅅ ㄴㅁ ㅎㅅ ㅇㅅ ㄱㅅ ㅁㅈ ㅂㄱ ㄷㄹ ㅈㄱ ㄱㅁ ㅅㅈ ㅊㅅ ㅍㄷ ㅂㄹ'.split(' '),
    liar:'도서관 바다 지하철 놀이공원 엘리베이터 수박 비누 냉장고 호떡 스케이트장 우산 거북이 수족관 기린 펭귄 소풍 눈사람 축구장 라면 자전거 수영장 영화관 수건 모래성 마법사 달팽이 나침반 선풍기 벚꽃 비행기'.split(' '),
    mission:[['양치하기','마이크로 노래하기'],['노 젓기','줄다리기'],['바이올린 켜기','기타 치기'],['배구 서브','테니스 서브'],['눈사람 만들기','모래성 만들기'],['고양이 세수','토끼 세수'],['피아노 치기','키보드 치기'],['잠수하기','수영하기'],['버스 운전','경주차 운전'],['뜨거운 국물 먹기','매운 떡볶이 먹기']],
    minority:[['바다','산'],['여름','겨울'],['시간 여행','순간 이동'],['고양이','강아지'],['평생 떡볶이','평생 치킨'],['아침형','저녁형'],['찍먹','부먹'],['영화관','집에서 영화'],['산책','자전거'],['밀가루 음식','쌀 음식'],['노래','춤'],['놀이공원','워터파크']],
    king:['동물 울음소리를 내 보세요.','로봇처럼 자기소개를 해 보세요.','손으로 별 모양을 만들어 보세요.','가장 좋아하는 노래를 콧노래로 불러 보세요.','지금 기분을 세 글자로 말해 보세요.','일기예보 진행자처럼 오늘 날씨를 소개해 보세요.','달 위를 걷는 척해 보세요.','다음 차례까지 문장 끝에 냥을 붙여요.'],
    duo:['둘이 동시에 같은 색깔을 외쳐 보세요.','서로의 표정을 거울처럼 따라 해 보세요.','번갈아 한 글자씩 말해서 문장을 완성해 보세요.','둘이 동시에 같은 동물 흉내에 도전해요.','한 사람은 박수를 치고 다른 사람은 리듬을 따라 해요.','서로 다른 과일 이름을 번갈아 다섯 번 말해 보세요.'],
    imagevote:['무인도에서 제일 잘 살아남을 사람은?','동물이 가장 잘 따를 것 같은 사람은?','길을 제일 잘 찾을 사람은?','깜짝 파티를 잘 준비할 사람은?','가장 재미있는 별명을 지을 사람은?','퀴즈 대회에서 우승할 사람은?','맛집을 가장 많이 알 것 같은 사람은?','가장 먼저 춤을 출 것 같은 사람은?','여행 계획을 제일 잘 짤 사람은?','최고의 탐정이 될 사람은?'],
    fingers:['오늘 사진을 찍은 사람 접어','양말을 신은 사람 접어','오늘 음악을 들은 사람 접어','흰색 옷을 입은 사람 접어','매운 음식을 좋아하는 사람 접어','수영을 할 수 있는 사람 접어','이름에 ㅇ이 있는 사람 접어','오늘 아침을 먹은 사람 접어','겨울을 좋아하는 사람 접어','오늘 버스를 탄 사람 접어','강아지를 좋아하는 사람 접어','지금 웃고 있는 사람 접어'],
    truth:['하루만 투명해진다면 뭘 해 보고 싶어요?','최근 가장 많이 웃었던 일은?','다시 가고 싶은 여행지는?','어떤 초능력을 갖고 싶어요?','내가 제일 잘 만드는 음식은?','요즘 가장 자주 듣는 노래는?','나를 동물에 비유한다면?','꼭 배우고 싶은 한 가지는?','시간을 멈출 수 있다면 뭘 할까요?','어릴 때 꿈꾸던 직업은?','친구에게 받은 가장 기억나는 칭찬은?','실패해도 꼭 도전해 보고 싶은 일은?','한 달 동안 한 음식만 먹는다면?','지금 가장 만나고 싶은 사람은?','내 인생을 영화로 만든다면 제목은?','내가 가장 아끼는 물건은?','첫눈이 오면 뭘 하고 싶어요?','어떤 게임에서 제일 자신 있어요?','오늘 가장 기대되는 일은?','최근 새롭게 알게 된 사실은?']
  };
  window.DrinkingPrompts={
    managed:kind=>Object.hasOwn(bank,kind),refresh:async kind=>Object.hasOwn(bank,kind),
    list:kind=>bank[kind],fingerBank:()=>bank.fingers,truth:()=>({mild:bank.truth,spicy:[]})
  };
  window.PartyTruthCards={deck:cards=>cards,sideName:i=>i?'오른쪽 카드':'왼쪽 카드',cardLabel:()=>''};
  function picker(form,load,apply){
    const select=form.querySelector('[data-choice]');
    function refresh(){
      const items=load();
      select.replaceChildren(...items.map((item,i)=>new Option(Array.isArray(item)?item.join(' / '):item,String(i))));
      select.selectedIndex=Math.floor(Math.random()*items.length);
      form.onsubmit=e=>{e.preventDefault();apply(items[select.selectedIndex],false);};
      form.querySelector('[data-next]').onclick=()=>{select.selectedIndex=(select.selectedIndex+1)%items.length;};
      form.querySelector('[type=submit]').disabled=false;
    }
    refresh();
    return refresh;
  }
  const choice='<label>목록에서 선택<select class="field" data-choice></select></label><button type="button" class="quiet" data-next>다른 항목 보기</button>';
  window.DrinkingQuestionMenu={
    markup:(_,label)=>'<div class="question-picker">'+choice+'<button type="submit" class="start">'+label+'</button></div>',
    mount:(form,{load,apply})=>picker(form,load,apply),kingMission:text=>text,
    catalog:(kind,pair)=>bank[pair?'duo':kind]
  };
  window.FingerConditions={markup:()=>choice,draft:()=>({}),mount:(form,_,load,apply)=>picker(form,load,apply)};
})();
