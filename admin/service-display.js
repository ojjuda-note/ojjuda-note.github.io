// Only for curated launch and organization copy, never for member text or RPC identifiers.
(() => {
  'use strict';
  const names = {
    아지트: '라운지', 공원: '마음', 파장: '소개팅', 포커스: '카메라',
    수명시계: '건강노트', 별보기: '별밤', 수면제: '별밤'
  };
  function label(text) {
    if (typeof text !== 'string') return text;
    return text.replace(/^(?:오쭈다\s*)?(아지트|공원|파장|포커스|수명시계|별보기|수면제)$/, (_, name) =>
      '오쭈다 ' + names[name]);
  }
  function copy(text) {
    if (typeof text !== 'string') return text;
    return text.replace(/내파장(?= ·|·)/g, "내 정보").replace(/(^|[\s·(,]|오늘|내)(아지트|공원|파장|포커스|수명시계|별보기|수면제)(?=$|[\s·),./]|의|에서|디자인팀|개발팀|사업부|운영과|콘텐츠과|카드게시팀|소통과|프로필과|팀|과)/g,
      (match, prefix, name, index) => {
        if (name === '수명시계' && !/^(과|팀| · 별보기|·아지트| 게시)/.test(text.slice(index + match.length))) return match;
        return prefix + names[name];
      });
  }
  window.OjjudaServiceDisplay = Object.freeze({label, copy});
})();
