const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, '../features/pajang/assessments/catalog-research-facets.json'), 'utf8'));

// Independently transcribed from the complete A1/C1 source keys and the paired
// Korean IPIP-NEO-300 table, verified 2026-12-10. These are not shortened scales.
const sourcePairs = {
  ipip_neo_trust_10: [
    ['Trust others.', '나는 다른 사람을 잘 믿는다.'],
    ['Believe that others have good intentions.', '나는 다른 사람들이 좋은 의도를 가지고 있다고 믿는다.'],
    ['Trust what people say.', '나는 사람들이 말하는 것을 신뢰한다.'],
    ['Believe that people are basically moral.', '나는 사람은 본래 도덕적이라고 믿는다.'],
    ['Believe in human goodness.', '나는 인간의 선함을 믿는다.'],
    ['Think that all will be well.', '나는 모든 것이 잘되리라 생각한다.'],
    ['Distrust people.', '나는 사람을 믿지 않는다.'],
    ['Suspect hidden motives in others.', '나는 다른 사람들에게 숨겨진 의도가 있을 것이라 생각한다.'],
    ['Am wary of others.', '나는 다른 사람들을 경계한다.'],
    ['Believe that people are essentially evil.', '나는 사람들이 본질적으로 악하다고 믿는다.'],
  ],
  ipip_neo_self_efficacy_10: [
    ['Complete tasks successfully.', '나는 일을 성공적으로 잘 끝맺는다.'],
    ['Excel in what I do.', '나는 내가 하는 일에 뛰어나다.'],
    ['Handle tasks smoothly.', '나는 일을 매끄럽게 처리한다.'],
    ['Am sure of my ground.', '나는 나의 입장이나 주장을 확신한다.'],
    ['Come up with good solutions.', '나는 좋은 해결책을 생각해 낸다.'],
    ['Know how to get things done.', '나는 일을 어떻게 해야할지 알고 있다.'],
    ['Misjudge situations.', '나는 상황을 잘못 판단하는 경우가 많다.'],
    ["Don't understand things.", '나는 주위 상황을 잘 고려하지 못하는 편이다.'],
    ['Have little to contribute.', '나는 기여하는 바가 거의 없다.'],
    ["Don't see the consequences of things.", '나는 일의 결과들을 예측하지 못한다.'],
  ],
};

function scoreFromCatalog(definition, vector) {
  const answers = new Map(definition.questions.map((question, index) => [question.id, vector[index]]));
  return definition.dimensions[0].items.reduce((sum, item) => {
    const value = answers.get(item.id);
    assert.ok(Number.isInteger(value) && value >= definition.scale.min && value <= definition.scale.max);
    return sum + (item.reverse ? definition.scale.min + definition.scale.max - value : value);
  }, 0);
}

test('two complete published IPIP facets are separate from clinical screening and matching', () => {
  assert.deepEqual(catalog.map(entry => entry.id), Object.keys(sourcePairs));
  for (const entry of catalog) {
    assert.equal(entry.version, 1);
    assert.notEqual(entry.enabled, false);
    assert.equal(entry.clinical, false);
    assert.equal(entry.recommendationEligible, false);
    assert.equal(entry.typeProfile, undefined);
    assert.equal(entry.matching, undefined);
    assert.equal(entry.evidence.kind, 'research');
    assert.equal(entry.evidence.label, '연구 기반 척도 · 공개 한국어 번역');
    assert.match(entry.evidence.note, /국내 독립 타당화·규준은 확인되지 않았습니다/);
    assert.match(entry.source.translationNote, /정확성을 별도로 검증하지 않았다고/);
    assert.deepEqual(entry.interpretation.bands, []);
    assert.match(entry.interpretation.note, /백분위·정상 여부/);
  }
});

test('every English item keeps the developer-hosted Korean translation and correct source', () => {
  for (const entry of catalog) {
    assert.deepEqual(entry.questions.map(question => [question.original, question.text]), sourcePairs[entry.id]);
    assert.equal(entry.questions.length, 10);
    assert.equal(new Set(entry.questions.map(question => question.id)).size, 10);
    assert.ok(entry.questions.every(question => question.required !== false));
    assert.equal(entry.source.url, 'https://ipip.ori.org/newNEOKey.htm');
    assert.equal(entry.source.translationUrl, 'https://ipip.ori.org/KoreanIPIP-NEO-300.htm');
    assert.equal(entry.source.licenseUrl, 'https://ipip.ori.org/newPermission.htm');
    assert.match(entry.source.license, /Public domain.*상업·비상업 이용 허용/);
    assert.match(entry.source.translationNote, /Jong-bum Kim/);
    assert.equal(entry.interpretation.sourceUrl, 'https://ipip.ori.org/newScoringInstructions.htm');
  }
});

test('A1 and C1 retain the full six-positive/four-negative sum keys', () => {
  for (const entry of catalog) {
    assert.deepEqual(entry.scale, {
      min: 1, max: 5,
      labels: ['전혀 맞지 않음', '대체로 맞지 않음', '어느 쪽도 아님', '대체로 맞음', '매우 잘 맞음'],
    });
    assert.equal(entry.dimensions.length, 1);
    const dimension = entry.dimensions[0];
    assert.equal(dimension.method, 'sum');
    assert.deepEqual(dimension.items.map(item => item.id), entry.questions.map(question => question.id));
    assert.equal(dimension.items.map(item => item.reverse ? '-' : '+').join(''), '++++++----');
    assert.ok(dimension.items.every(item => item.weight === undefined || item.weight === 1));
  }
});

for (const id of Object.keys(sourcePairs)) {
  test(`${id}: independent raw-score vectors preserve the 10–50 range and reverse direction`, () => {
    const entry = catalog.find(item => item.id === id);
    const vectors = [
      {answers: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1], expected: 26},
      {answers: [3, 3, 3, 3, 3, 3, 3, 3, 3, 3], expected: 30},
      {answers: [5, 5, 5, 5, 5, 5, 5, 5, 5, 5], expected: 34},
      {answers: [5, 5, 5, 5, 5, 5, 1, 1, 1, 1], expected: 50},
      {answers: [1, 1, 1, 1, 1, 1, 5, 5, 5, 5], expected: 10},
      {answers: [1, 2, 3, 4, 5, 1, 2, 3, 4, 5], expected: 26},
      {answers: [5, 4, 3, 2, 1, 5, 1, 2, 3, 4], expected: 34},
    ];
    for (const vector of vectors) assert.equal(scoreFromCatalog(entry, vector.answers), vector.expected);
    const neutral = Array(10).fill(3);
    for (let index = 0; index < 10; index++) {
      const changed = [...neutral];
      changed[index] = 5;
      assert.equal(scoreFromCatalog(entry, changed), index < 6 ? 32 : 28, `item ${index + 1} polarity`);
    }
  });
}
