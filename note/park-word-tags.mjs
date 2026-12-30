// Garu uses the Sejong tag set. Suggest distinct nouns in reading order.
// 조사 없이 홀로 남는 의존명사 등 의미가 약한 후보를 걸러 낸다.
// 직접 쓴 #태그는 사용자의 선택이므로 그대로 남긴다.
const STOPWORDS = new Set([
  '거', '것', '수', '번', '때', '중', '등', '데', '줄', '뿐', '듯', '척', '체', '지', '바', '따위', '나름', '아무것', '무엇',
  '하다', '나다', '되다', '있다', '없다', '아니다', '이다', '보다', '주다', '싶다', '버리다', '오다', '가다', '다니다', '다녀오다', '틀리다', '묻다', '널다', '팔다',
]);
export function parkWordTags(body, analyzer) {
  const explicit = new Map(), nouns = new Map();
  const add = (map, value) => {
    if (value && !map.has(value.toLowerCase())) map.set(value.toLowerCase(), value);
  };
  for (const match of String(body).matchAll(/#[\p{L}\p{N}_]+|[^#]+/gu)) {
    const part = match[0];
    if (part.startsWith('#')) {
      add(explicit, part.slice(1));
      continue;
    }
    for (const token of analyzer.analyze(part).tokens) {
      if (!/^(NNG|NNP|SL|SH)$/.test(token.pos)) continue;
      if ([...token.text].length < 2 || STOPWORDS.has(token.text.toLowerCase())) continue;
      add(nouns, token.text);
    }
  }
  return [...explicit.values(), ...[...nouns].filter(([key]) => !explicit.has(key)).slice(0, 3).map(([, value]) => value)];
}
