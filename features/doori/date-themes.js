(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.dooriDateThemes = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const THEMES = [
    {id:'luxury', title:'럭셔리'},
    {id:'dynamic', title:'다이내믹·액티비티'},
    {id:'fishing', title:'낚시'},
    {id:'hiking', title:'등산'},
    {id:'healing', title:'힐링'},
    {id:'art', title:'전시·공연'},
    {id:'craft', title:'공방·만들기'},
    {id:'night', title:'야경'},
    {id:'drive', title:'드라이브'},
    {id:'foodie', title:'미식'},
    {id:'cafe', title:'카페'},
    {id:'festival', title:'축제'}
  ];

  const ACTIVITY_OPTIONS = [
    {id:'fishing',title:'낚시'}, {id:'hiking',title:'등산'}, {id:'rides',title:'놀이기구'},
    {id:'bowling',title:'볼링'}, {id:'arcade',title:'오락실'}, {id:'skating',title:'스케이트'},
    {id:'skiing',title:'스키'}, {id:'sledding',title:'썰매'}, {id:'waterpark',title:'워터파크'},
    {id:'craft',title:'공방'}, {id:'art',title:'전시'}, {id:'walk',title:'가벼운 산책'},
    {id:'drive',title:'드라이브'}, {id:'cafe',title:'카페'}, {id:'foodie',title:'미식'},
    {id:'night',title:'야경'}, {id:'festival',title:'축제'}
  ];

  const active = /레일\s*바이크|루지|짚\s*(?:라인|와이어|코스터)|롤러코스터|놀이공원|놀이기구|클라이밍|암벽등반|패러글라이딩|서핑|래프팅|카약|카누|웨이크보드|스노클링|스쿠버|수상레저|워터파크|스케이트|스키장|스노보드|눈썰매|산악자전거|자전거\s*(?:투어|대여|코스|체험)|볼링장|트램펄린|서바이벌\s*(?:게임|체험)|실내\s*(?:양궁|스포츠)|레이싱\s*카트|고카트|카트장|액티비티|레포츠/;
  const water = /서핑|래프팅|카약|카누|수상레저|워터파크|웨이크보드|스노클링|스쿠버/;
  const making = /공방|물레\s*체험|핸드빌딩|우드카빙|[가-힣]+\s*만들기|(?:공예|염색|도예|도자기|목공|향수|가죽|유리|금속|요리|베이킹|드로잉|페인팅)\s*(?:체험|수업|교실|클래스)|원데이\s*클래스/;
  const gallery = /박물관|미술관|전시관|(?:상설|기획|미술|사진|공예|기록)\s*전시|갤러리|아트센터|미디어\s*아트|과학관|연극|뮤지컬|오페라|음악회|연주회|콘서트|공연장|영화제/;
  const nature = /수목원|식물원|온실|정원|자연휴양림|치유의숲|치유의\s*숲|숲길|숲전망|숲\s*체험|산림욕|산책|올레길|둘레길|공원|수변길|해변|바다\s*전망|호수\s*전망|강\s*전망|북카페|명상|온천욕|족욕/;
  const night = /야경|야간\s*(?:개장|관람|산책|경관|조명|탐방|운영|투어|공연)|야시장|밤바다|밤하늘|밤\s*산책|나이트\s*(?:투어|워크|런)|별빛\s*(?:투어|축제|정원)|달빛\s*(?:기행|산책|축제|투어)|(?:국가|문화)유산\s*야행|(?:빛|등불|랜턴|불꽃)\s*축제|불꽃놀이|일루미네이션|점등식|저녁\s*도시\s*불빛/;
  const clock = /^(?:[01]?\d|2[0-3]):[0-5]\d$/;

  function words(value) {
    if (typeof value === 'string') return value.trim();
    return Array.isArray(value) ? value.filter(item => typeof item === 'string').join(' ') : '';
  }
  function heading(p) {
    return [p.name, p.category, words(p.tags)].join(' ');
  }
  const displayOrShop = /박물관|미술관|전시관|기념관|홍보관|전시회|박람회|용품\s*(?:점|숍|샵|매장|판매)|장비\s*(?:점|숍|샵|매장|판매)|아웃도어\s*(?:매장|스토어)/;
  const fishingSite = /낚시\s*(?:터|공원|체험(?:장)?|교실|아카데미|투어|프로그램|대회|축제|좌대)|(?:선상|얼음|갯바위|방파제|좌대|바다|민물|붕어|송어|산천어|빙어|배)\s*낚시|실내\s*낚시\s*카페/;
  const fishingBan = /낚시(?:\s*(?:행위|체험|활동))?(?:는|가|를|와|·)?\s*(?:전면\s*)?(?:금지|불가|금지구역|할 수 없|하지 않|운영하지 않|미운영)|(?:취사[·ㆍ,\/\s]+낚시|낚시[·ㆍ,\/\s]+취사)[^.!?]{0,12}금지|낚시(?:를|는)?\s*(?:볼|구경|관람)만/;
  const hikeSite = /등산\s*(?:로|코스|프로그램)|산행\s*(?:코스|체험|프로그램)|(?:능선|정상|봉우리)\s*(?:종주|산행|등반|등정)|(?:산악|정상)\s*트레킹/;
  const hikeBan = /(?:등산|산행|등반|입산)(?:은|과|와|는|이|을)?\s*(?:전면\s*)?(?:금지|불가|통제|제한|할 수 없|별도|구분)|(?:산행|등산)(?:을|를)?\s*(?:하지 않|제외)|(?:등산로|탐방로)(?:는|가)?\s*(?:전면\s*)?폐쇄/;
  const arcadePlay = /(?:아케이드\s*게임(?:기)?|고전\s*(?:게임(?:기)?|오락기)|오락실\s*게임(?:기)?|리듬\s*게임|레이싱\s*게임)(?:을|를|에서|로)?\s*(?:직접\s*)?(?:즐길|즐기|해\s*볼|할\s*수|플레이|조작)|(?:직접\s*)?(?:플레이|조작)(?:해\s*볼|할)\s*수\s*있는\s*(?:고전\s*)?(?:아케이드\s*게임|오락기)/;
  // Generic resort names and proximity to a venue do not establish that the activity is part of this stop.
  const venueActivities = {
    bowling: {venue:/볼링\s*(?:장|센터|클럽|라운지|아카데미)|볼링장|bowling\s*(?:alley|center)/i, tag:/^(?:볼링|락볼링)$/,
      offer:/볼링(?:을|도)\s*(?:칠|치|즐길|할 수)|볼링\s*레인(?:을|에서|이)?\s*(?:예약|이용|운영|갖춘|빌려|있어)/,
      reason:'둘이 볼링 한 게임을 즐겨요.'},
    arcade: {venue:/오락실|전자\s*오락장|아케이드\s*(?:게임장|게임센터)|게임\s*(?:센터|랜드)/, tag:/^(?:오락실|전자오락|아케이드게임)$/,
      offer:arcadePlay,
      reason:'둘이 즐길 아케이드 게임을 골라 볼 수 있어요.'},
    skating: {venue:/스케이트\s*(?:장|링크)|스케이팅\s*링크|아이스\s*링크|빙상장|롤러\s*(?:장|링크)/,tag:/^(?:스케이트|스케이팅|아이스스케이팅|롤러스케이트)$/,
      offer:/스케이트(?:를|도)\s*(?:타|탈 수|즐길|대여)|(?:아이스링크|빙상장)(?:에서|을|을 대상으로)?\s*(?:일반\s*개장|운영|이용)/,
      reason:'스케이트를 타며 함께 움직이는 일정이에요.'},
    skiing: {venue:/스키\s*(?:장|슬로프|강습|학교|체험장|아카데미)|스키\s*리조트/, tag:/^(?:스키|스키장|알파인스키)$/,
      offer:/스키(?:를|도)\s*(?:즐길|즐기|탈 수|타는|타요)|스키\s*(?:슬로프|강습)(?:를|을)?\s*(?:운영|개방|이용)/,
      reason:'스키를 타는 시간을 일정에 넣었어요.'},
    sledding: {venue:/썰매\s*(?:장|체험|코스|슬로프)|(?:눈|얼음|사계절|물)\s*썰매/, tag:/^(?:썰매|눈썰매|얼음썰매|물썰매)$/,
      offer:/썰매(?:를|도)\s*(?:탈 수|타|즐길|즐기)|썰매\s*(?:슬로프|코스)(?:를|을)?\s*(?:운영|개방|이용)/,
      reason:'둘이 함께 썰매를 타는 일정이에요.'},
    waterpark: {venue:/워터\s*파크|워터\s*테마파크|아쿠아\s*파크|워터피아|캐리비안\s*베이|오션월드/,tag:/^(?:워터파크|워터테마파크)$/,
      offer:/(?:워터\s*슬라이드|파도풀|유수풀)(?:를|을|에서)?\s*(?:운영|즐길|즐기|탈 수|이용)|워터파크(?:를|에서)\s*(?:이용|물놀이|즐길)/,
      reason:'함께 물놀이할 시간을 잡았어요.'}
  };
  function interactiveGame(p) {
    if (!['unique','event'].includes(p.kind) || !Array.isArray(p.tags)) return '';
    const summary=words(p.summary);
    if (p.tags.includes('VR게임') && /가상현실|헤드셋|VR\s*게임/i.test(summary)) return 'vr';
    if (p.tags.includes('미션게임') && /미션게임|미션에\s*도전|미션을\s*(?:풀|해결)/.test(summary)) return 'missions';
    return '';
  }
  function venueActivity(p,id) {
    const rule=venueActivities[id], name=words(p.name), summary=words(p.summary);
    if (!rule || ['food','cafe','stay'].includes(p.kind) ||
        /(?:앞|옆|근처|인근)\s*(?:식당|카페|쉼터|정류장|포토존)|(?:렌[탈털]|대여)\s*(?:샵|숍|매장)|전망대|맛집|관람석/.test(name) ||
        /(?:체험|탑승|물놀이|일반\s*이용)(?:은|는|이|가)?\s*(?:불가|금지|할 수 없|하지 않)/.test(summary)) return false;
    const tags=Array.isArray(p.tags)?p.tags:[];
    if (id==='arcade' && (interactiveGame(p) || /브이알존|VR\s*(?:존|게임센터)|방탈출|미션\s*게임센터/i.test(name))) return false;
    if (displayOrShop.test(name) || id==='arcade' && /방탈출|미션\s*게임|보드\s*게임|레이저\s*태그/.test(name+' '+summary)) {
      return id==='arcade' && /박물관|전시관/.test(name) && tags.includes('아케이드게임') && arcadePlay.test(summary);
    }
    if ((id==='skating' && /스케이트보드/.test(name)) || (id==='skiing' && /수상\s*스키|제트\s*스키|스키점프/.test(name))) return false;
    return rule.venue.test(name) || tags.some(tag=>rule.tag.test(tag)) || rule.offer.test(summary);
  }
  function indoorWaterpark(p) {
    if (!p || p.indoor!==true || !venueActivity(p,'waterpark')) return false;
    const name=words(p.name), summary=words(p.summary);
    if (/실내\s*(?:외|·\s*외|와\s*야외)|(?:실내.{0,10}(?:와|과|및|,|·|\/|부터)\s*야외|야외.{0,10}(?:와|과|및|,|·|\/)\s*실내)/.test(name)) return false;
    if (/실내\s*(?:존|구역|워터파크|워터존|아쿠아존|물놀이장|풀장)|인도어\s*(?:존|풀|워터파크)/.test(name)) return true;
    if (/실내\s*워터파크(?:예요|입니다|로\s*구성)/.test(summary) && !/실외|야외|실내외/.test(summary)) return true;
    return /(?:전체|모두|전\s*시설|전\s*구역|전용)\s*(?:가|이|는|을|를)?\s*실내|실내\s*(?:전용|시설만|구역만|존만|풀만|코스만|워터파크만)/.test(summary+' '+words(p.tags));
  }
  function isFishing(p) {
    const head = heading(p), summary = words(p.summary);
    const notes = [head,summary,words(p.accessNote),words(p.scheduleNote)].join(' ');
    if (fishingBan.test(notes) || displayOrShop.test(p.name) || /유통|수산\s*시장|어시장|위판장|횟집|수족관|낚시용품|낚시점|낚시가게/.test(head)) return false;
    if (p.kind === 'food' || p.kind === 'stay' || p.kind === 'cafe' && !/낚시\s*카페/.test(p.name)) return false;
    if (fishingSite.test(head) && !/전망대|전망\s*쉼터|풍경|조망지|전망\s*데크/.test(p.name)) return true;
    // A harbour may describe the sight of fishing boats without offering a fishing activity.
    return /낚시(?:\s*(?:체험|프로그램|교실|투어|대회))(?:을|를|에|이|가)?\s*(?:운영|진행|예약|즐|참여|제공|할 수|합니다|하는|열)/.test(summary) ||
      /(?:직접\s*)?낚시(?:를|도)\s*(?:즐기|즐길|해\s*보|할\s*수)|낚싯대(?:를|와)\s*(?:드리우|빌려|빌릴|대여)/.test(summary);
  }
  function isHiking(p) {
    const head = heading(p), summary = words(p.summary);
    if (['food','cafe','stay'].includes(p.kind) || displayOrShop.test(head) ||
        /케이블카|모노레일|곤돌라|산악열차|등산용품|등산복\s*(?:매장|전문점)/.test(head) ||
        hikeBan.test([summary,words(p.accessNote),words(p.scheduleNote)].join(' '))) return false;
    if (hikeSite.test(head) || /(?:^|\s)(?:등산|산행)$/.test(words(p.name)) ||
        /(?:산|봉|능선)\s*(?:등산|산행|종주)|(?:^|\s)(?:등산|산행)\s*(?:체험|여행)/.test(head)) return true;
    return /등산로(?:를|에서|로)\s*(?:따라|오르|올라|걷|걸|산행|이어)|등산로(?:예요|입니다)|산행\s*(?:코스|프로그램)|(?:능선|정상|봉우리)(?:을|를|까지|에|로)\s*(?:걸어\s*)?(?:오르|오를|오르는|등반|등정|향해)|(?:등산|산행)(?:을|도)\s*(?:즐길|하는|할 수|시작)/.test(summary);
  }
  function matchActivity(p, id) {
    if (!p || typeof p !== 'object') return false;
    if (Object.hasOwn(venueActivities,id)) return venueActivity(p,id);
    const head = heading(p), summary = words(p.summary);
    switch (id) {
      case 'fishing': return isFishing(p);
      case 'hiking': return isHiking(p);
      case 'rides':
        if (['food','cafe','stay'].includes(p.kind) || /운휴|휴장|운영\s*종료|운행\s*중단/.test(head) ||
            /놀이기구(?:는|가|를)?\s*(?:없|운영하지 않|볼 수만|탑승 불가)/.test(summary)) return false;
        return /놀이\s*(?:공원|기구)|롤러코스터|바이킹\s*(?:탑승|놀이기구)|회전목마|관람차|범퍼카|어트랙션|서울랜드|에버랜드|롯데월드\s*어드벤처|경주월드/.test(head) ||
          /(?:놀이기구|롤러코스터|회전목마|관람차|범퍼카|어트랙션)(?:를|을|에|가)?\s*(?:이용|탈 수|탑승|즐기|즐길|운행|운영|있는)/.test(summary);
      case 'walk':
        return !['food','cafe','stay'].includes(p.kind) && !isHiking(p) && !/놀이\s*공원/.test(head) &&
          (/산책|둘레길|올레길|숲길|수변길|데크길|보행로|정원|수목원|공원/.test(head) ||
           /산책(?:로|길|을|하며|하기|할 수)|가볍게\s*(?:걸|걷)/.test(summary));
      case 'art':
        return (!['food','stay'].includes(p.kind) &&
            /박물관|미술관|갤러리|전시관|과학관|전시회|기획전|기념관|(?:^|\s)전시(?:\s|$)/.test(head)) ||
          /(?:상설|기획|작품|미술|사진|미디어아트)\s*전시|전시(?:를|와)\s*(?:감상|관람)|작품을\s*(?:전시|감상)/.test(summary);
      case 'craft': case 'drive': case 'cafe': case 'foodie': case 'night': case 'festival':
        return matches(p,id);
      default: return false;
    }
  }
  function starred(p) {
    if ([1,2,3].includes(p.michelinStars)) return true;
    return Array.isArray(p.guides) && p.guides.some(g => g?.provider === 'michelin' &&
      g.status === 'current_listing' && /^https:\/\/guide\.michelin\.com\//i.test(g.sourceUrl || '') &&
      /^[1-3]\s*스타(?:$|\s|·)/.test(g.label || ''));
  }
  function matches(p, id) {
    if (!p || typeof p !== 'object') return false;
    const head = heading(p), summary = words(p.summary), menu = words(p.menu);
    // Dining venues often take their names from a nearby park or attraction.
    const topics = ['food','cafe','stay'].includes(p.kind) ? [p.category, words(p.tags)].join(' ') : head;
    switch (id) {
      case 'fishing': return isFishing(p);
      case 'hiking': return isHiking(p);
      case 'luxury': {
        if (p.kind === 'stay') return /(?:5|오)\s*성급\s*호텔|특급\s*호텔/.test(summary);
        const dining = p.kind === 'food' || p.kind === 'cafe';
        if (!dining) return false;
        if (starred(p)) return true;
        if (/파인\s*다이닝|fine\s*dining|셰프[스의]?\s*테이블|셰프\s*카운터|오마카세|테이스팅\s*(?:메뉴|코스)/i.test([head, menu, summary].join(' '))) return true;
        return /호텔\s*(?:라운지|로비)|호텔[^.]{1,20}라운지/.test(head + ' ' + summary) &&
          /애프터눈\s*티/.test(menu + ' ' + summary);
      }
      case 'dynamic':
        if (interactiveGame(p)) return true;
        if (Object.keys(venueActivities).some(id => venueActivity(p,id))) return true;
        // For these venues rely on the actual facility, program or verified activity tag.
        const other = value => value.replace(/볼링장|워터파크|스케이트|스키장|눈썰매/g,'');
        return active.test(other(topics)) || (['unique','event'].includes(p.kind) && active.test(other(summary)) &&
          /체험|페달을|탈 수|타고|즐길 수|직접/.test(summary));
      case 'healing':
        return p.kind === 'walk' || (!active.test(topics) && (nature.test(topics) ||
          /(?:정원|숲길|산책로|수목원|식물원)(?:에서|을|를)\s*(?:걷|걸|산책|둘러|쉬)/.test(summary)));
      case 'art':
        return gallery.test(topics) || /(?:^|\s)(?:전시|공연)(?:$|\s)/.test(topics) ||
          (p.section === 'performance' && ['local','film'].includes(p.category)) ||
          /(?:전시|공연)(?:를|을|와|과)\s*(?:관람|감상|즐기|즐길|여는)|작품을\s*(?:전시|감상)/.test(summary);
      case 'craft':
        return making.test(topics) || /(?:^|\s)만들기(?:$|\s)/.test(topics) || (['unique','cafe','event'].includes(p.kind) &&
          /직접\s*(?:향수|도자기|반지|소품|작품|도마|가죽|유리)|(?:도자기|도예|목공|공예|향수|요리)\s*체험/.test(summary));
      case 'night':
        return night.test(topics) || (night.test(summary) && !/야간[^.]{0,18}(?:금지|제한|불가|휴장|미운영|하지 않)/.test(summary));
      case 'drive':
        return p.kind === 'drive' || p.category === 'drive' || /드라이브(?!\s*(?:스루|쓰루))|해안도로|호반도로/.test(topics);
      case 'foodie':
        return p.kind === 'food' || /미식\s*(?:여행|축제|투어)|음식\s*(?:축제|문화제)|푸드\s*페스티벌/.test(head);
      case 'cafe':
        return p.kind === 'cafe' || /^(?:cafe|카페|커피|디저트|베이커리)$/.test(p.category || '') ||
          (p.kind === 'food' && /북카페|로스터리|커피\s*전문점/.test(head));
      case 'festival':
        return p.kind === 'event' && (p.section === 'festival' || p.category === 'festival' || /축제|문화제|페스티벌|영화제|음악제/.test(head));
      default:
        return false;
    }
  }

  const weatherTips = {
    rain:'비 예보가 있어 접는 우산을 챙기면 좋아요.',
    snow:'눈 예보가 있어 바닥이 잘 미끄러지지 않는 신발을 추천해요.',
    hot:'더위가 예상돼 통풍이 잘되는 소재가 좋아요.',
    cold:'추위가 예상돼 따뜻한 겉옷을 챙기면 좋아요.'
  };
  function activityReason(p, theme) {
    const clues = heading(p);
    const at = p.name + '에서 ';
    if (Object.hasOwn(venueActivities,theme)) return at + venueActivities[theme].reason;
    switch (theme) {
      case 'fishing':
        return at + (/얼음\s*낚시/.test(clues) ? '얼음낚시를 해 보는 일정이에요.' :
          /선상\s*낚시|배\s*낚시/.test(clues) ? '배를 타고 낚시하는 일정이에요.' : '둘이 함께 낚시할 시간을 잡았어요.');
      case 'hiking':
        return at + '둘이 속도를 맞춰 산길을 오르는 일정이에요.';
      case 'rides':
        return at + '함께 놀이기구를 타는 일정이에요.';
      case 'craft':
        if (/도자기|도예|물레/.test(clues)) return at + '도자기 작업을 해 볼 수 있어요.';
        if (/목공|우드카빙/.test(clues)) return at + '나무를 다루는 체험을 해 볼 수 있어요.';
        if (/향수/.test(clues)) return at + '향을 골라 나만의 향수를 만들어 볼 수 있어요.';
        return at + '손으로 만드는 체험을 해 볼 수 있어요.';
      case 'dynamic':
        if (interactiveGame(p)==='vr') return at + '가상현실 게임을 체험해 볼 수 있어요.';
        if (interactiveGame(p)==='missions') return at + '함께 움직이며 미션에 도전하는 일정이에요.';
        for (const [id,rule] of Object.entries(venueActivities)) if (venueActivity(p,id)) return at + rule.reason;
        if (/레일\s*바이크/.test(clues)) return at + '철길을 따라 레일바이크를 탈 수 있어요.';
        if (/루지/.test(clues)) return at + '직접 루지를 조종해 내려올 수 있어요.';
        if (/놀이공원|놀이기구|롤러코스터/.test(clues)) return at + '함께 놀이기구를 탈 수 있어요.';
        return at + '몸을 움직이는 체험을 즐길 수 있어요.';
      case 'art':
        if (/영화제|영화\s*상영/.test(clues)) return at + '영화를 함께 감상하는 일정이에요.';
        if (/박물관|미술관|전시|갤러리|과학관|미디어아트|작품/.test(clues + ' ' + words(p.summary))) return at + '전시를 둘러보며 각자 눈길이 간 것을 이야기할 수 있어요.';
        if (p.section === 'performance' || /공연|연극|뮤지컬|오페라|음악회|콘서트/.test(clues)) return at + '함께 공연을 관람하는 일정이에요.';
        return at + '문화 프로그램을 함께 즐길 수 있어요.';
      case 'walk': case 'healing':
        if (/수목원|식물원|온실|정원/.test(clues)) return at + '식물과 정원 풍경을 천천히 둘러볼 수 있어요.';
        if (/전망대|바다\s*전망|호수\s*전망/.test(clues)) return at + '주변 풍경을 바라보며 쉬어 갈 수 있어요.';
        if (p.kind === 'walk' || /산책|올레길|둘레길/.test(clues)) return at + '둘이 속도를 맞춰 걸을 수 있어요.';
        if (/북카페/.test(clues)) return at + '책을 고르며 쉬어 갈 수 있어요.';
        return at + '잠시 쉬어 가는 일정이에요.';
      case 'night':
        if (p.kind === 'event') return at + '저녁 행사에 함께할 수 있어요.';
        return at + '저녁 풍경을 감상하는 일정이에요.';
      case 'drive':
        return p.driveName ? '‘' + p.driveName + '’ 코스의 정차 지점인 ' + p.name + '에 들러요.' :
          p.name + '에 들르는 드라이브 일정이에요.';
      case 'luxury':
        if (starred(p)) return '미쉐린 스타를 받은 ' + p.name + '에서 식사를 즐기는 일정이에요.';
        break;
      case 'festival':
        return p.name + '의 행사 프로그램을 함께 둘러볼 수 있어요.';
      case 'cafe':
        if (/베이커리|구움과자|디저트/.test(clues)) return at + '디저트를 고르며 쉬어 갈 수 있어요.';
        return at + '잠시 앉아 이야기를 나눌 수 있어요.';
    }
    const menu = Array.isArray(p.menu) ? p.menu.find(item => typeof item === 'string' && item.trim()) : words(p.menu);
    if ((p.kind === 'food' || p.kind === 'cafe') && menu) return at + '‘' + menu + '’ 메뉴를 맛볼 수 있어요.';
    if (p.kind === 'food') return at + '둘이 식사할 시간을 따로 잡았어요.';
    if (p.kind === 'event') return p.name + '의 행사 일정에 맞춰 방문해요.';
    if (p.kind === 'stay') return p.name + '에 머물며 쉬는 일정이에요.';
    return p.name + '에 머물며 둘러볼 시간을 두었어요.';
  }
  function indoorReason(forecast, visits, focus) {
    if (!forecast || !visits.length) return '';
    const coldAlert = forecast.alertStatus === 'checked' && Array.isArray(forecast.alerts) &&
      forecast.alerts.some(label => /한파/.test(label));
    const conditions = {rain:'비가 올 수 있어', snow:'눈이 올 수 있어', cold:'추위가 예상돼', hot:'더위가 예상돼', storm:'폭풍우가 예상돼'};
    const weather = coldAlert ? '한파특보가 있어' : forecast.severeCold ? '강추위가 예상돼' :
      Object.hasOwn(conditions, forecast.condition) ? conditions[forecast.condition] :
      forecast.outdoorRisk === 'severe' ? '야외 활동 위험이 높아' : '';
    if (!weather) return '';
    const inside = p => p.indoor === true || (p.indoor !== false && (p.category === '실내' ||
      (p.kind === 'unique' && /(?:박물관|미술관|전시관|수족관|아쿠아리움)(?:\s*\([^)]*\))?$/.test(p.name))));
    if (inside(focus)) return weather + ' 실내에서 즐길 수 있는 곳을 골랐어요.';
    const other = visits.find(inside);
    return other ? weather + ' ' + other.name + '에서는 실내에 머물 수 있어요.' : '';
  }
  function dayReason(course, day, stops, visit, evening, forecast) {
    const order = [course.theme,'fishing','hiking','craft','dynamic','luxury','art','night','drive','healing','festival','foodie','cafe'];
    let focus = visit[0] || stops[0], theme;
    const likes = Array.isArray(course.likes) ? course.likes : [];
    for (const id of new Set([...(likes.includes(course.theme) ? [course.theme] : []),...likes,...order])) {
      const check = likes.includes(id) ? matchActivity : matches;
      const stop = id === 'night' ? evening : visit.find(p => check(p,id));
      if (stop) { focus = stop; theme = id; break; }
    }
    const reason = activityReason(focus, theme);
    const shelter = indoorReason(forecast, visit, focus);
    if (shelter) return reason + ' ' + shelter;
    const cafe = visit.slice(visit.indexOf(focus) + 1).find(p => p.kind === 'cafe');
    if (cafe && focus.kind !== 'cafe') return reason + ' 그 뒤 ' + cafe.name + '에서 쉬어 갈 수 있어요.';
    if (course.transport === 'walk' && visit.length > 1 && day.walkingDistanceIsPartial === false &&
        Number.isFinite(day.walkingDistanceEstimateKm) && day.walkingDistanceEstimateKm >= 0.1) {
      return reason + ' 예상 도보 거리는 약 ' + day.walkingDistanceEstimateKm.toFixed(1) + 'km예요.';
    }
    if (visit.length > 1 && focus.city && focus.region && visit.every(p => p.city === focus.city && p.region === focus.region)) {
      return reason + ' 이날 방문지는 모두 ' + focus.city + ' 안에 있어요.';
    }
    return reason;
  }
  function styleAdvice(course, dayIndex = 0) {
    const day = course?.days?.[dayIndex];
    const stops = (Array.isArray(day?.stops) ? day.stops : []).filter(p => words(p?.name));
    if (!stops.length) return {reason:'이날은 아직 정해진 방문 장소가 없어요.', outfit:'장소를 정하면 일정에 맞는 옷차림을 볼 수 있어요.'};

    const visit = stops.filter(p => p.kind !== 'stay');
    const craft = visit.find(p => matches(p, 'craft'));
    const fishing = visit.some(p => isFishing(p));
    const hiking = visit.some(p => isHiking(p));
    const activity = visit.find(p => matches(p, 'dynamic'));
    const trail = visit.find(p => p.kind === 'walk' || /산책로|산책길|올레길|둘레길|트레킹/.test(heading(p)));
    const dinner = visit.find(p => p.kind === 'food' && matches(p, 'luxury'));
    const evening = visit.find(p => clock.test(p.time) && Number(p.time.split(':')[0]) >= 17 && matches(p, 'night'));
    const driving = course.transport === 'car' || visit.some(p => p.kind === 'drive');
    const onFoot = course.transport === 'walk' && (visit.length > 1 || day.walkingDistanceEstimateKm > 0);
    const forecast = day.forecast?.date && day.forecast.date === day.date && /^https?:\/\//.test(day.forecast.sourceUrl || '') ? day.forecast : null;

    const tips = [];
    if (craft) tips.push('손으로 작업할 때 편하도록 소매를 걷을 수 있는 상의가 좋아요.');
    if (fishing) tips.push('낚시할 때는 물이 튀어도 금방 마르는 바지와 바닥이 미끄럽지 않은 신발이 편해요.');
    if (hiking) tips.push('산길에서는 발에 익은 등산화와 땀이 마르는 상의가 편해요.');
    if (activity && venueActivity(activity,'bowling')) tips.push('볼링화로 갈아 신기 편한 신발과 양말을 챙겨요.');
    else if (activity && venueActivity(activity,'skating')) tips.push('스케이트를 탈 때 움직이기 편한 긴 바지와 장갑을 챙겨요.');
    else if (activity && venueActivity(activity,'skiing')) tips.push('스키를 탈 때는 눈이 스며들지 않는 방수 겉옷과 장갑이 편해요.');
    else if (activity && venueActivity(activity,'sledding') && /눈|얼음|겨울/.test(heading(activity)+' '+words(activity.summary))) tips.push('눈썰매를 탈 때는 젖지 않는 바지와 장갑을 챙겨요.');
    else if (activity && (venueActivity(activity,'waterpark') || water.test(heading(activity) + ' ' + words(activity.summary)))) tips.push('물놀이를 한다면 젖어도 되는 옷과 갈아입을 옷을 챙겨요.');
    else if (activity) tips.push('움직이기 편한 바지와 발에 잘 맞는 운동화를 추천해요.');
    else if ((trail || onFoot) && !hiking && !fishing) tips.push('걷는 구간에는 발에 익은 운동화가 편해요.');
    else if (driving) tips.push('운전한다면 발을 잘 잡아 주는 굽 낮은 신발이 편해요.');
    else if (evening && evening.indoor !== true) tips.push('저녁에 움직이기 편한 굽 낮은 신발과 양손이 자유로운 가방을 추천해요.');
    if (dinner && !craft) tips.push('식사 자리에는 단정한 셔츠나 니트를 곁들여 보세요.');
    if (!tips.length) {
      if (visit.some(p => matches(p, 'art') || /식물원|수목원|실내정원|온실/.test(heading(p)))) tips.push('천천히 둘러보기 좋은 편한 신발과 가벼운 가방을 추천해요.');
      else tips.push('오래 앉아도 편한 상의와 평소 즐겨 신는 신발이 좋아요.');
    }
    if (forecast?.severeCold) tips.push('강추위에 대비해 따뜻한 겉옷을 챙기면 좋아요.');
    else if (forecast && Object.hasOwn(weatherTips, forecast.condition)) tips.push(weatherTips[forecast.condition]);
    return {reason:dayReason(course, day, stops, visit, evening, forecast), outfit:tips.join(' ')};
  }

  return {THEMES, ACTIVITY_OPTIONS, matches, matchActivity, indoorWaterpark, styleAdvice};
});
