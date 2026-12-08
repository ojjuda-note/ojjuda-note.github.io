// 오늘의 운세 계산 엔진 (생년월일·띠·별자리 기반, 한국시간 기준 결정론적 생성)

export const ZODIAC_ANIMALS = Object.freeze([
  { id: 'rat', name: '쥐띠', emoji: '🐭', branch: '자(子)', years: [1960, 1972, 1984, 1996, 2008] },
  { id: 'ox', name: '소띠', emoji: '🐮', branch: '축(丑)', years: [1961, 1973, 1985, 1997, 2009] },
  { id: 'tiger', name: '호랑이띠', emoji: '🐯', branch: '인(寅)', years: [1962, 1974, 1986, 1998, 2010] },
  { id: 'rabbit', name: '토끼띠', emoji: '🐰', branch: '묘(卯)', years: [1963, 1975, 1987, 1999, 2011] },
  { id: 'dragon', name: '용띠', emoji: '🐲', branch: '진(辰)', years: [1964, 1976, 1988, 2000, 2012] },
  { id: 'snake', name: '뱀띠', emoji: '🐍', branch: '사(巳)', years: [1965, 1977, 1989, 2001, 2013] },
  { id: 'horse', name: '말띠', emoji: '🐴', branch: '오(午)', years: [1966, 1978, 1990, 2002, 2014] },
  { id: 'sheep', name: '양띠', emoji: '🐑', branch: '미(未)', years: [1967, 1979, 1991, 2003, 2015] },
  { id: 'monkey', name: '원숭이띠', emoji: '🐵', branch: '신(申)', years: [1968, 1980, 1992, 2004, 2016] },
  { id: 'rooster', name: '닭띠', emoji: '🐔', branch: '유(酉)', years: [1969, 1981, 1993, 2005, 2017] },
  { id: 'dog', name: '개띠', emoji: '🐶', branch: '술(戌)', years: [1970, 1982, 1994, 2006, 2018] },
  { id: 'pig', name: '돼지띠', emoji: '🐷', branch: '해(亥)', years: [1971, 1983, 1995, 2007, 2019] },
]);

export const STAR_SIGNS = Object.freeze([
  { id: 'aquarius', name: '물병자리', symbol: '♒', range: '1.20 ~ 2.18', element: '바람' },
  { id: 'pisces', name: '물고기자리', symbol: '♓', range: '2.19 ~ 3.20', element: '물' },
  { id: 'aries', name: '양자리', symbol: '♈', range: '3.21 ~ 4.19', element: '불' },
  { id: 'taurus', name: '황소자리', symbol: '♉', range: '4.20 ~ 5.20', element: '흙' },
  { id: 'gemini', name: '쌍둥이자리', symbol: '♊', range: '5.21 ~ 6.21', element: '바람' },
  { id: 'cancer', name: '게자리', symbol: '♋', range: '6.22 ~ 7.22', element: '물' },
  { id: 'leo', name: '사자자리', symbol: '♌', range: '7.23 ~ 8.22', element: '불' },
  { id: 'virgo', name: '처녀자리', symbol: '♍', range: '8.23 ~ 9.22', element: '흙' },
  { id: 'libra', name: '천칭자리', symbol: '♎', range: '9.23 ~ 10.22', element: '바람' },
  { id: 'scorpio', name: '전갈자리', symbol: '♏', range: '10.23 ~ 11.22', element: '물' },
  { id: 'sagittarius', name: '사수자리', symbol: '♐', range: '11.23 ~ 12.21', element: '불' },
  { id: 'capricorn', name: '염소자리', symbol: '♑', range: '12.22 ~ 1.19', element: '흙' },
]);

export const LUCKY_COLORS = Object.freeze([
  { name: '세이지 민트', hex: '#7FB39D', note: '마음을 차분하게 가라앉혀 주는 색' },
  { name: '라일락', hex: '#B9A4DE', note: '새로운 대화와 인연이 부드럽게 열려요' },
  { name: '버터 옐로우', hex: '#F2D16B', note: '작은 일에서도 밝은 기운이 돌아요' },
  { name: '코랄 피치', hex: '#EC8F7D', note: '표현력과 호감도가 올라가는 날이에요' },
  { name: '스카이 블루', hex: '#7DB5E8', note: '복잡한 생각이 맑게 정리돼요' },
  { name: '웜 아이보리', hex: '#EFE7D4', note: '무리하지 않고 안정감을 챙기기 좋아요' },
  { name: '포레스트 그린', hex: '#2D6A5B', note: '집중력과 꾸준함이 빛을 발해요' },
  { name: '로즈 쿼츠', hex: '#E4A8B8', note: '가까운 사람과 따뜻한 시간이 생겨요' },
  { name: '테라코타', hex: '#C9755A', note: '실행력과 추진력이 살아나는 색이에요' },
  { name: '네이비', hex: '#344B6E', note: '차분한 판단과 신뢰를 더해 줘요' },
]);

export const LUCKY_DIRECTIONS = Object.freeze([
  { name: '동쪽', arrow: '→', tip: '아침에 시작한 일이 순조롭게 풀려요.' },
  { name: '서쪽', arrow: '←', tip: '오후 늦게 반가운 소식이나 마무리가 좋아요.' },
  { name: '남쪽', arrow: '↓', tip: '사람들과 어울리는 자리에서 기운이 살아나요.' },
  { name: '북쪽', arrow: '↑', tip: '조용히 혼자 정리할 때 좋은 아이디어가 떠올라요.' },
  { name: '동남쪽', arrow: '↘', tip: '이동이나 가벼운 외출에 작은 행운이 따라요.' },
  { name: '동북쪽', arrow: '↗', tip: '새로운 시도나 첫 연락을 보내기 좋은 방향이에요.' },
  { name: '서남쪽', arrow: '↙', tip: '익숙한 곳을 다시 들르면 기분 좋은 발견이 있어요.' },
  { name: '서북쪽', arrow: '↖', tip: '금전이나 약속을 차분히 점검하기 좋아요.' },
]);

export const LUCKY_ITEMS = Object.freeze([
  '따뜻한 차 한 잔', '손목시계나 작은 액세서리', '메모지 한 장', '무선 이어폰',
  '가벼운 산책화', '향기 좋은 핸드크림', '동전이나 작은 파우치', '달콤한 디저트',
  '하얀 셔츠나 밝은 상의', '맑은 물 한 병', '좋아하는 음악 플레이리스트', '포근한 담요나 머플러',
]);

export const LUCKY_TIMES = Object.freeze([
  '오전 8시 ~ 10시', '오전 10시 ~ 12시', '오후 1시 ~ 3시',
  '오후 3시 ~ 5시', '오후 6시 ~ 8시', '밤 9시 ~ 11시',
]);

const OVERALL_HEADLINES = Object.freeze([
  '작은 배려가 예상 밖의 좋은 흐름으로 돌아오는 날이에요.',
  '서두르기보다 내 속도를 지키면 모든 일이 제자리를 찾아요.',
  '반가운 연락이나 가벼운 웃음이 하루의 분위기를 바꿔 줘요.',
  '막혀 있던 일이 조금씩 풀리며 숨통이 트이는 기분 좋은 날이에요.',
  '평소 미뤄뒀던 사소한 일 하나만 정리해도 하루가 훨씬 가벼워져요.',
  '직감이 꽤 잘 맞는 날이라 첫인상과 느낌을 믿어 봐도 좋아요.',
  '주변 사람과의 호흡이 잘 맞아 함께하는 일에서 성과가 나요.',
  '잠깐의 휴식과 여유가 오히려 더 좋은 선택으로 이어져요.',
  '작은 행운들이 이어지며 기분 좋게 하루를 마무리할 수 있어요.',
  '새로운 시도가 부담보다 설렘으로 다가오는 산뜻한 흐름이에요.',
]);

const ZODIAC_OPENINGS = Object.freeze([
  '마음먹은 일을 차근차근 옮기기에 딱 좋은 에너지가 흐릅니다.',
  '주변의 작은 신호를 놓치지 않으면 좋은 기회를 잡을 수 있어요.',
  '혼자 끙끙대기보다 가볍게 물어보면 의외로 금방 해결돼요.',
  '무리한 약속보다는 꼭 필요한 일에 집중할수록 만족감이 커져요.',
  '평소보다 말투와 표정이 부드러워 상대에게 좋은 인상을 남겨요.',
  '뜻밖의 칭찬이나 고마운 한마디를 들을 수 있는 따뜻한 날이에요.',
  '작은 지출이나 일정만 꼼꼼히 살피면 하루 전체가 매끄러워요.',
  '예전부터 해 보고 싶던 일이 있다면 오늘 가볍게 첫 발을 떼 보세요.',
]);

const ZODIAC_ADVICES = Object.freeze([
  '점심 이후 짧은 산책이나 스트레칭이 컨디션을 확 올려 줍니다.',
  '답장을 미루던 메시지가 있다면 오늘 먼저 가볍게 인사해 보세요.',
  '중요한 결정은 한 번 더 확인하고 저녁 전에 정리하는 편이 좋아요.',
  '새로운 물건보다 지금 가진 것을 정돈할 때 기분이 상쾌해져요.',
  '가까운 가족이나 친구에게 작은 안부를 건네면 좋은 기운이 돌아요.',
  '완벽하려 애쓰기보다 80%만 채워도 충분하다고 마음을 놓아 보세요.',
]);

const STAR_OPENINGS = Object.freeze([
  '머리가 맑아지고 우선순위가 또렷해지는 흐름입니다.',
  '감정의 폭이 잔잔해지면서 상대방의 마음을 잘 읽을 수 있어요.',
  '새로운 정보나 재미있는 이야기가 자연스럽게 귀에 들어옵니다.',
  '당신만의 개성과 센스가 돋보여 주변 시선이 모이는 날이에요.',
  '조용한 집중력이 빛을 발해 밀린 일을 깔끔하게 해치울 수 있어요.',
  '가벼운 대화 속에서 생각지 못한 힌트나 영감을 얻게 됩니다.',
  '스스로를 조금 더 아껴 주고 맛있는 한 끼를 챙기면 운이 살아나요.',
  '오래 고민하던 선택지에서 마음이 편한 쪽으로 자연히 기울어요.',
]);

const STAR_LOVE_NOTES = Object.freeze([
  '솔직하고 담백한 표현이 상대의 마음을 편안하게 열어요.',
  '작은 농담이나 공감이 어색한 공기를 금세 따뜻하게 바꿉니다.',
  '기다리기보다 먼저 가벼운 안부나 질문을 건네 보기 좋아요.',
  '서로의 다름을 있는 그대로 인정할 때 관계가 한결 깊어져요.',
  '함께 좋아하는 음식이나 취향을 나누면 기분이 한껏 좋아져요.',
  '혼자 있는 시간도 소중히 여기면 내일의 만남이 더 반가워집니다.',
]);

const DAILY_QUOTES = Object.freeze([
  '오늘의 작은 친절이 내일의 큰 행운을 불러옵니다.',
  '완벽한 하루보다 기분 좋은 순간 하나가 남는 하루를 보내세요.',
  '내가 나를 믿어 주는 만큼 세상도 부드럽게 응답해 줍니다.',
  '조금 늦어도 괜찮아요. 방향만 맞으면 결국 도착하니까요.',
  '가벼운 마음으로 웃을 때 가장 좋은 일이 찾아옵니다.',
  '오늘 할 수 있는 만큼만 하고, 나머지는 내일의 나에게 맡겨요.',
]);

export function todayInSeoul(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = type => parts.find(p => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function addDays(isoDate, days) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// 띠 계산 (양력 기준, 입춘 2월 4일 이전 출생은 직전 해 띠 적용)
export function getZodiacByBirth(birthIso) {
  if (!isValidIsoDate(birthIso)) return ZODIAC_ANIMALS[0];
  const [year, month, day] = birthIso.split('-').map(Number);
  const effectiveYear = (month < 2 || (month === 2 && day < 4)) ? year - 1 : year;
  const idx = ((effectiveYear - 1960) % 12 + 12) % 12;
  return ZODIAC_ANIMALS[idx];
}

// 별자리 계산 (양력 월/일 기준)
export function getStarSignByBirth(birthIso) {
  if (!isValidIsoDate(birthIso)) return STAR_SIGNS[0];
  const [, month, day] = birthIso.split('-').map(Number);
  const md = month * 100 + day;
  if (md >= 120 && md <= 218) return STAR_SIGNS[0];
  if (md >= 219 && md <= 320) return STAR_SIGNS[1];
  if (md >= 321 && md <= 419) return STAR_SIGNS[2];
  if (md >= 420 && md <= 520) return STAR_SIGNS[3];
  if (md >= 521 && md <= 621) return STAR_SIGNS[4];
  if (md >= 622 && md <= 722) return STAR_SIGNS[5];
  if (md >= 723 && md <= 822) return STAR_SIGNS[6];
  if (md >= 823 && md <= 922) return STAR_SIGNS[7];
  if (md >= 923 && md <= 1022) return STAR_SIGNS[8];
  if (md >= 1023 && md <= 1122) return STAR_SIGNS[9];
  if (md >= 1123 && md <= 1221) return STAR_SIGNS[10];
  return STAR_SIGNS[11];
}

function hashString(input) {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pick(list, seed) {
  return list[seed % list.length];
}

export function buildDailyFortune({
  targetDate = todayInSeoul(),
  zodiacId = 'rat',
  starSignId = 'aquarius',
  birthDate = '',
} = {}) {
  const date = isValidIsoDate(targetDate) ? targetDate : todayInSeoul();
  const zodiac = ZODIAC_ANIMALS.find(z => z.id === zodiacId) || ZODIAC_ANIMALS[0];
  const star = STAR_SIGNS.find(s => s.id === starSignId) || STAR_SIGNS[0];

  const baseSeed = hashString(`${date}|${zodiac.id}|${star.id}|${birthDate || 'none'}`);
  const zodiacSeed = hashString(`${date}|zodiac|${zodiac.id}`);
  const starSeed = hashString(`${date}|star|${star.id}`);

  const scoreRange = (s, min = 68, max = 98) => min + (s % (max - min + 1));
  const scores = {
    overall: scoreRange(baseSeed, 72, 98),
    love: scoreRange(hashString(`${baseSeed}|love`), 65, 99),
    money: scoreRange(hashString(`${baseSeed}|money`), 65, 97),
    health: scoreRange(hashString(`${baseSeed}|health`), 68, 98),
    social: scoreRange(hashString(`${baseSeed}|social`), 66, 98),
  };

  const n1 = (baseSeed % 45) + 1;
  let n2 = ((baseSeed >>> 6) % 45) + 1;
  if (n2 === n1) n2 = (n1 % 45) + 1;
  const luckyNumbers = [n1, n2].sort((a, b) => a - b);

  const luckyColor = pick(LUCKY_COLORS, baseSeed >>> 3);
  const luckyDirection = pick(LUCKY_DIRECTIONS, baseSeed >>> 5);
  const luckyItem = pick(LUCKY_ITEMS, baseSeed >>> 7);
  const luckyTime = pick(LUCKY_TIMES, baseSeed >>> 9);

  const matchStar = STAR_SIGNS[(STAR_SIGNS.indexOf(star) + 1 + (starSeed % 11)) % 12];
  const yearHints = zodiac.years.map((yr, idx) => {
    const ySeed = hashString(`${date}|${zodiac.id}|${yr}`);
    const snippets = [
      '작은 성취감이 기분을 북돋아 줘요.',
      '약속이나 일정을 여유 있게 잡으면 좋아요.',
      '주변의 도움으로 일이 한결 수월해져요.',
      '컨디션 관리에 신경 쓰면 오후가 가벼워요.',
      '기분 좋은 소식이나 반가운 대화가 있어요.',
    ];
    return { year: yr, note: snippets[(ySeed + idx) % snippets.length] };
  });

  return {
    date,
    birthDate,
    zodiac,
    star,
    scores,
    headline: pick(OVERALL_HEADLINES, baseSeed >>> 2),
    lucky: {
      numbers: luckyNumbers,
      direction: luckyDirection,
      color: luckyColor,
      item: luckyItem,
      time: luckyTime,
    },
    zodiacReading: {
      summary: `${pick(ZODIAC_OPENINGS, zodiacSeed)} ${pick(ZODIAC_ADVICES, zodiacSeed >>> 4)}`,
      yearHints,
    },
    starReading: {
      summary: `${pick(STAR_OPENINGS, starSeed)} ${pick(STAR_LOVE_NOTES, starSeed >>> 4)}`,
      matchStar,
    },
    quote: pick(DAILY_QUOTES, baseSeed >>> 11),
  };
}
