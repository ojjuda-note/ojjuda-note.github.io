// Garu uses the Sejong tag set. Keep each distinct noun and verb in reading order.
// 조사 없이 홀로 남는 의존명사와 가벼운 동사는 태그로 쓸모가 없어 걸러 낸다.
// 직접 쓴 #태그는 사용자의 선택이므로 그대로 남긴다.
const STOPWORDS = new Set([
  '거', '것', '수', '번', '때', '중', '등', '데', '줄', '뿐', '듯', '척', '체', '지', '바', '따위', '나름', '아무것', '무엇',
  '하다', '나다', '되다', '있다', '없다', '아니다', '이다', '보다', '주다', '싶다', '버리다', '오다', '가다', '다니다', '다녀오다', '틀리다', '묻다', '널다', '팔다',
]);
export function parkWordTags(body, analyzer) {
  const tags = new Map();
  const add = (value, explicit = false) => {
    if (!value) return;
    const key = value.toLowerCase();
    if (!explicit && ([...value].length < 2 || STOPWORDS.has(key))) return;
    if (!tags.has(key)) tags.set(key, value);
  };
  for (const match of String(body).matchAll(/#[\p{L}\p{N}_]+|[^#]+/gu)) {
    const part = match[0];
    if (part.startsWith('#')) {
      add(part.slice(1), true);
      continue;
    }
    let nominal = '', start = -1;
    for (const token of analyzer.analyze(part).tokens) {
      if (token.start !== start) nominal = '';
      start = token.start;
      if (/^(NNG|NNP|NNB|NNBC|SL|SH)$/.test(token.pos)) {
        add(token.text);
        nominal += token.text;
      } else {
        if (token.pos === 'VV' || token.pos === 'VX') add(token.text + '다');
        if (token.pos === 'XSV') add(nominal + token.text + '다');
        nominal = token.pos === 'XR' ? token.text : '';
      }
    }
  }
  return Array.from(tags.values());
}
