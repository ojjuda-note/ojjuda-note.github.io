-- Reviewed copy-only differences in PR #1944. Update matching cells in place.
-- The separately distributed SQL was unavailable, so the patch was reconstructed
-- by comparing the reviewed catalog with its base and the current main catalog.
set local lock_timeout = '5s';

-- Hold the catalog lock through the copy-only patch and restore the guard before commit.
alter table pajang_private.assessment_catalog disable trigger assessment_catalog_immutable;

do $copy$
declare
  edit record;
  current_value jsonb;
begin
  for edit in
    select * from jsonb_to_recordset($catalog_edits$
[
  {
    "test_id": "ipip_big_five_50",
    "version": 1,
    "path": [
      "description"
    ],
    "old": "평소의 나를 떠올리며 다섯 가지 성격 특성을 살펴보세요. IPIP 50문항을 그대로 사용합니다.",
    "next": "평소의 나를 떠올리며 다섯 가지 성격 특성을 살펴보세요. 공개된 50문항을 그대로 써요."
  },
  {
    "test_id": "ipip_big_five_50",
    "version": 1,
    "path": [
      "instructions"
    ],
    "old": "평소의 나를 떠올리며 각 문장이 나에게 얼마나 잘 맞는지 골라 주세요. 특정한 상황에서만의 모습보다 평소의 모습을 기준으로 답해 주세요.",
    "next": "평소의 나를 떠올리며 각 문장이 나에게 얼마나 잘 맞는지 골라 주세요. 특별한 상황보다는 평소의 모습을 기준으로 답해 주세요."
  },
  {
    "test_id": "ipip_big_five_50",
    "version": 1,
    "path": [
      "dimensions",
      "0",
      "lowDescription"
    ],
    "old": "낮은 점수 쪽은 말수가 적거나 주목받는 자리를 덜 편안해하는 응답을 나타냅니다.",
    "next": "낮은 점수 쪽은 말수가 적거나 주목받는 자리를 덜 편안해하는 응답이에요."
  },
  {
    "test_id": "ipip_big_five_50",
    "version": 1,
    "path": [
      "dimensions",
      "0",
      "highDescription"
    ],
    "old": "높은 점수 쪽은 먼저 대화를 시작하고 여러 사람과 어울리는 일이 편안하다는 응답을 나타냅니다.",
    "next": "높은 점수 쪽은 먼저 대화를 시작하고 여러 사람과 어울리는 일이 편안하다는 응답이에요."
  },
  {
    "test_id": "ipip_big_five_50",
    "version": 1,
    "path": [
      "dimensions",
      "1",
      "lowDescription"
    ],
    "old": "낮은 점수 쪽은 다른 사람의 감정이나 문제에 덜 관여한다는 응답을 나타냅니다.",
    "next": "낮은 점수 쪽은 다른 사람의 감정이나 문제에 덜 관여한다는 응답이에요."
  },
  {
    "test_id": "ipip_big_five_50",
    "version": 1,
    "path": [
      "dimensions",
      "1",
      "highDescription"
    ],
    "old": "높은 점수 쪽은 다른 사람의 마음에 관심을 기울이고 공감한다는 응답을 나타냅니다.",
    "next": "높은 점수 쪽은 다른 사람의 마음에 관심을 기울이고 공감한다는 응답이에요."
  },
  {
    "test_id": "ipip_big_five_50",
    "version": 1,
    "path": [
      "dimensions",
      "2",
      "lowDescription"
    ],
    "old": "낮은 점수 쪽은 물건을 정리하거나 해야 할 일을 꾸준히 챙기는 데 어려움이 있다는 응답을 나타냅니다.",
    "next": "낮은 점수 쪽은 물건을 정리하거나 해야 할 일을 꾸준히 챙기는 데 어려움이 있다는 응답이에요."
  },
  {
    "test_id": "ipip_big_five_50",
    "version": 1,
    "path": [
      "dimensions",
      "2",
      "highDescription"
    ],
    "old": "높은 점수 쪽은 세부 사항을 챙기고 정해진 일정과 일을 꾸준히 따른다는 응답을 나타냅니다.",
    "next": "높은 점수 쪽은 세부 사항을 챙기고 정해진 일정과 일을 꾸준히 따른다는 응답이에요."
  },
  {
    "test_id": "ipip_big_five_50",
    "version": 1,
    "path": [
      "dimensions",
      "3",
      "lowDescription"
    ],
    "old": "낮은 점수 쪽은 걱정이나 기분의 변화를 더 자주 경험한다는 응답을 나타냅니다. 정신건강 진단 점수는 아닙니다.",
    "next": "낮은 점수 쪽은 걱정이나 기분의 변화를 더 자주 경험한다는 응답이에요. 정신건강 진단 점수는 아니에요."
  },
  {
    "test_id": "ipip_big_five_50",
    "version": 1,
    "path": [
      "dimensions",
      "3",
      "highDescription"
    ],
    "old": "높은 점수 쪽은 비교적 차분하고 감정의 흔들림을 덜 경험한다는 응답을 나타냅니다. 정신건강 진단 점수는 아닙니다.",
    "next": "높은 점수 쪽은 비교적 차분하고 감정의 흔들림을 덜 경험한다는 응답이에요. 정신건강 진단 점수는 아니에요."
  },
  {
    "test_id": "ipip_big_five_50",
    "version": 1,
    "path": [
      "dimensions",
      "4",
      "lowDescription"
    ],
    "old": "낮은 점수 쪽은 추상적인 생각이나 상상에 덜 관심을 두거나 어려움을 느낀다는 응답을 나타냅니다. 지능을 측정한 결과는 아닙니다.",
    "next": "낮은 점수 쪽은 추상적인 생각이나 상상에 덜 관심을 두거나 어려움을 느낀다는 응답이에요. 지능을 측정한 결과는 아니에요."
  },
  {
    "test_id": "ipip_big_five_50",
    "version": 1,
    "path": [
      "dimensions",
      "4",
      "highDescription"
    ],
    "old": "높은 점수 쪽은 아이디어와 상상, 생각을 깊이 하는 활동에 관심이 있다는 응답을 나타냅니다. 지능을 측정한 결과는 아닙니다.",
    "next": "높은 점수 쪽은 아이디어와 상상, 생각을 깊이 하는 활동에 관심이 있다는 응답이에요. 지능을 측정한 결과는 아니에요."
  },
  {
    "test_id": "ipip_big_five_50",
    "version": 1,
    "path": [
      "interpretation",
      "note"
    ],
    "old": "역문항을 반대로 계산한 뒤 문항 점수를 합산합니다. 각 점수는 응답 경향을 보여 주는 원점수이며, 백분위·정상 여부·성격의 좋고 나쁨을 뜻하지 않습니다. IPIP는 이 검사에 보편적인 규준이나 구간별 판정 기준을 제공하지 않습니다.",
    "next": "역문항은 반대로 계산한 뒤 문항 점수를 더해요. 각 점수는 응답 경향을 보여 주는 원점수이고, 백분위나 정상 여부, 성격의 좋고 나쁨을 뜻하지 않아요. 이 검사에는 널리 합의된 규준이나 구간별 판정 기준이 없어요."
  },
  {
    "test_id": "ipip_love",
    "version": 1,
    "path": [
      "description"
    ],
    "old": "마음을 표현하고 다른 사람의 사랑을 받아들이는 경험을 돌아보세요. IPIP-VIA의 기존 9문항 척도입니다.",
    "next": "마음을 표현하고 다른 사람의 사랑을 받아들이는 경험을 돌아보세요. 공개된 9문항을 그대로 써요."
  },
  {
    "test_id": "ipip_love",
    "version": 1,
    "path": [
      "instructions"
    ],
    "old": "평소의 나를 떠올리며 각 문장이 나에게 얼마나 잘 맞는지 골라 주세요. 특정한 상황에서만의 모습보다 평소의 모습을 기준으로 답해 주세요.",
    "next": "평소의 나를 떠올리며 각 문장이 나에게 얼마나 잘 맞는지 골라 주세요. 특별한 상황보다는 평소의 모습을 기준으로 답해 주세요."
  },
  {
    "test_id": "ipip_love",
    "version": 1,
    "path": [
      "dimensions",
      "0",
      "lowDescription"
    ],
    "old": "낮은 점수 쪽은 감정을 나누거나 사랑을 받아들이는 일이 덜 편안하다는 응답을 나타냅니다. 관계를 맺을 능력이나 사람의 가치를 판정하지 않습니다.",
    "next": "낮은 점수 쪽은 감정을 나누거나 사랑을 받아들이는 일이 덜 편안하다는 응답이에요. 관계를 맺을 능력이나 사람의 가치를 판정하지 않아요."
  },
  {
    "test_id": "ipip_love",
    "version": 1,
    "path": [
      "dimensions",
      "0",
      "highDescription"
    ],
    "old": "높은 점수 쪽은 사랑을 표현하고 가까운 사람의 관심을 느끼는 일이 편안하다는 응답을 나타냅니다.",
    "next": "높은 점수 쪽은 사랑을 표현하고 가까운 사람의 관심을 느끼는 일이 편안하다는 응답이에요."
  },
  {
    "test_id": "ipip_love",
    "version": 1,
    "path": [
      "interpretation",
      "note"
    ],
    "old": "역문항을 반대로 계산한 뒤 문항 점수를 합산합니다. 각 점수는 응답 경향을 보여 주는 원점수이며, 백분위·정상 여부·성격의 좋고 나쁨을 뜻하지 않습니다. IPIP는 이 검사에 보편적인 규준이나 구간별 판정 기준을 제공하지 않습니다.",
    "next": "역문항은 반대로 계산한 뒤 문항 점수를 더해요. 각 점수는 응답 경향을 보여 주는 원점수이고, 백분위나 정상 여부, 성격의 좋고 나쁨을 뜻하지 않아요. 이 검사에는 널리 합의된 규준이나 구간별 판정 기준이 없어요."
  },
  {
    "test_id": "ipip_forgiveness",
    "version": 1,
    "path": [
      "description"
    ],
    "old": "상처받은 일과 상대에게 다시 기회를 주는 일에 대한 태도를 살펴보세요. IPIP-VIA의 기존 9문항 척도입니다.",
    "next": "상처받은 일과 상대에게 다시 기회를 주는 일에 대한 태도를 살펴보세요. 공개된 9문항을 그대로 써요."
  },
  {
    "test_id": "ipip_forgiveness",
    "version": 1,
    "path": [
      "instructions"
    ],
    "old": "평소의 나를 떠올리며 각 문장이 나에게 얼마나 잘 맞는지 골라 주세요. 특정한 상황에서만의 모습보다 평소의 모습을 기준으로 답해 주세요.",
    "next": "평소의 나를 떠올리며 각 문장이 나에게 얼마나 잘 맞는지 골라 주세요. 특별한 상황보다는 평소의 모습을 기준으로 답해 주세요."
  },
  {
    "test_id": "ipip_forgiveness",
    "version": 1,
    "path": [
      "dimensions",
      "0",
      "lowDescription"
    ],
    "old": "낮은 점수 쪽은 상처를 오래 기억하거나 같은 사람에게 다시 기회를 주기 어렵다는 응답을 나타냅니다. 용서하거나 관계를 이어 갈 의무를 뜻하지 않습니다.",
    "next": "낮은 점수 쪽은 상처를 오래 기억하거나 같은 사람에게 다시 기회를 주기 어렵다는 응답이에요. 용서하거나 관계를 이어 갈 의무를 뜻하지 않아요."
  },
  {
    "test_id": "ipip_forgiveness",
    "version": 1,
    "path": [
      "dimensions",
      "0",
      "highDescription"
    ],
    "old": "높은 점수 쪽은 지난 일을 놓아주고 상대에게 새 기회를 주려는 응답을 나타냅니다. 위험한 관계를 유지하라는 뜻은 아닙니다.",
    "next": "높은 점수 쪽은 지난 일을 놓아주고 상대에게 새 기회를 주려는 응답이에요. 위험한 관계를 유지하라는 뜻은 아니에요."
  },
  {
    "test_id": "ipip_forgiveness",
    "version": 1,
    "path": [
      "interpretation",
      "note"
    ],
    "old": "역문항을 반대로 계산한 뒤 문항 점수를 합산합니다. 각 점수는 응답 경향을 보여 주는 원점수이며, 백분위·정상 여부·성격의 좋고 나쁨을 뜻하지 않습니다. IPIP는 이 검사에 보편적인 규준이나 구간별 판정 기준을 제공하지 않습니다.",
    "next": "역문항은 반대로 계산한 뒤 문항 점수를 더해요. 각 점수는 응답 경향을 보여 주는 원점수이고, 백분위나 정상 여부, 성격의 좋고 나쁨을 뜻하지 않아요. 이 검사에는 널리 합의된 규준이나 구간별 판정 기준이 없어요."
  },
  {
    "test_id": "ipip_positive_expressivity",
    "version": 1,
    "path": [
      "description"
    ],
    "old": "기쁨과 애정을 밖으로 드러내는 방식을 살펴보세요. Barchard의 IPIP 기존 9문항 척도입니다.",
    "next": "기쁨과 애정을 밖으로 드러내는 방식을 살펴보세요. 공개된 9문항을 그대로 써요."
  },
  {
    "test_id": "ipip_positive_expressivity",
    "version": 1,
    "path": [
      "instructions"
    ],
    "old": "평소의 나를 떠올리며 각 문장이 나에게 얼마나 잘 맞는지 골라 주세요. 특정한 상황에서만의 모습보다 평소의 모습을 기준으로 답해 주세요.",
    "next": "평소의 나를 떠올리며 각 문장이 나에게 얼마나 잘 맞는지 골라 주세요. 특별한 상황보다는 평소의 모습을 기준으로 답해 주세요."
  },
  {
    "test_id": "ipip_positive_expressivity",
    "version": 1,
    "path": [
      "dimensions",
      "0",
      "lowDescription"
    ],
    "old": "낮은 점수 쪽은 행복이나 애정을 겉으로 드러내는 일이 적거나 어렵다는 응답을 나타냅니다. 느끼는 애정의 양이 적다는 뜻은 아닙니다.",
    "next": "낮은 점수 쪽은 행복이나 애정을 겉으로 드러내는 일이 적거나 어렵다는 응답이에요. 느끼는 애정의 양이 적다는 뜻은 아니에요."
  },
  {
    "test_id": "ipip_positive_expressivity",
    "version": 1,
    "path": [
      "dimensions",
      "0",
      "highDescription"
    ],
    "old": "높은 점수 쪽은 웃음이나 몸짓으로 행복과 애정을 드러낸다는 응답을 나타냅니다.",
    "next": "높은 점수 쪽은 웃음이나 몸짓으로 행복과 애정을 드러낸다는 응답이에요."
  },
  {
    "test_id": "ipip_positive_expressivity",
    "version": 1,
    "path": [
      "interpretation",
      "note"
    ],
    "old": "역문항을 반대로 계산한 뒤 문항 점수를 합산합니다. 각 점수는 응답 경향을 보여 주는 원점수이며, 백분위·정상 여부·성격의 좋고 나쁨을 뜻하지 않습니다. IPIP는 이 검사에 보편적인 규준이나 구간별 판정 기준을 제공하지 않습니다.",
    "next": "역문항은 반대로 계산한 뒤 문항 점수를 더해요. 각 점수는 응답 경향을 보여 주는 원점수이고, 백분위나 정상 여부, 성격의 좋고 나쁨을 뜻하지 않아요. 이 검사에는 널리 합의된 규준이나 구간별 판정 기준이 없어요."
  },
  {
    "test_id": "ipip_emotion_awareness",
    "version": 1,
    "path": [
      "description"
    ],
    "old": "내 기분을 알아차리고 살펴보는 습관을 돌아보세요. Barchard의 IPIP 기존 10문항 척도입니다.",
    "next": "내 기분을 알아차리고 살펴보는 습관을 돌아보세요. 공개된 10문항을 그대로 써요."
  },
  {
    "test_id": "ipip_emotion_awareness",
    "version": 1,
    "path": [
      "instructions"
    ],
    "old": "평소의 나를 떠올리며 각 문장이 나에게 얼마나 잘 맞는지 골라 주세요. 특정한 상황에서만의 모습보다 평소의 모습을 기준으로 답해 주세요.",
    "next": "평소의 나를 떠올리며 각 문장이 나에게 얼마나 잘 맞는지 골라 주세요. 특별한 상황보다는 평소의 모습을 기준으로 답해 주세요."
  },
  {
    "test_id": "ipip_emotion_awareness",
    "version": 1,
    "path": [
      "dimensions",
      "0",
      "lowDescription"
    ],
    "old": "낮은 점수 쪽은 자신의 기분이나 감정 반응을 자세히 살펴보는 일이 적다는 응답을 나타냅니다.",
    "next": "낮은 점수 쪽은 자신의 기분이나 감정 반응을 자세히 살펴보는 일이 적다는 응답이에요."
  },
  {
    "test_id": "ipip_emotion_awareness",
    "version": 1,
    "path": [
      "dimensions",
      "0",
      "highDescription"
    ],
    "old": "높은 점수 쪽은 자신의 감정과 그 이유를 자주 알아차리고 생각한다는 응답을 나타냅니다. 감정을 조절하는 능력 자체를 측정한 결과는 아닙니다.",
    "next": "높은 점수 쪽은 자신의 감정과 그 이유를 자주 알아차리고 생각한다는 응답이에요. 감정을 조절하는 능력 자체를 측정한 결과는 아니에요."
  },
  {
    "test_id": "ipip_emotion_awareness",
    "version": 1,
    "path": [
      "interpretation",
      "note"
    ],
    "old": "역문항을 반대로 계산한 뒤 문항 점수를 합산합니다. 각 점수는 응답 경향을 보여 주는 원점수이며, 백분위·정상 여부·성격의 좋고 나쁨을 뜻하지 않습니다. IPIP는 이 검사에 보편적인 규준이나 구간별 판정 기준을 제공하지 않습니다.",
    "next": "역문항은 반대로 계산한 뒤 문항 점수를 더해요. 각 점수는 응답 경향을 보여 주는 원점수이고, 백분위나 정상 여부, 성격의 좋고 나쁨을 뜻하지 않아요. 이 검사에는 널리 합의된 규준이나 구간별 판정 기준이 없어요."
  },
  {
    "test_id": "ipip_emotion_decisions",
    "version": 1,
    "path": [
      "description"
    ],
    "old": "중요한 선택에서 감정과 논리에 어느 정도 기대는지 살펴보세요. Barchard의 IPIP 기존 9문항 척도입니다.",
    "next": "중요한 선택에서 감정과 논리에 어느 정도 기대는지 살펴보세요. 공개된 9문항을 그대로 써요."
  },
  {
    "test_id": "ipip_emotion_decisions",
    "version": 1,
    "path": [
      "instructions"
    ],
    "old": "평소의 나를 떠올리며 각 문장이 나에게 얼마나 잘 맞는지 골라 주세요. 특정한 상황에서만의 모습보다 평소의 모습을 기준으로 답해 주세요.",
    "next": "평소의 나를 떠올리며 각 문장이 나에게 얼마나 잘 맞는지 골라 주세요. 특별한 상황보다는 평소의 모습을 기준으로 답해 주세요."
  },
  {
    "test_id": "ipip_emotion_decisions",
    "version": 1,
    "path": [
      "dimensions",
      "0",
      "lowDescription"
    ],
    "old": "낮은 점수 쪽은 중요한 결정에서 사실과 논리적 판단에 무게를 둔다는 응답을 나타냅니다.",
    "next": "낮은 점수 쪽은 중요한 결정에서 사실과 논리적 판단에 무게를 둔다는 응답이에요."
  },
  {
    "test_id": "ipip_emotion_decisions",
    "version": 1,
    "path": [
      "dimensions",
      "0",
      "highDescription"
    ],
    "old": "높은 점수 쪽은 중요한 결정과 삶의 방향에서 감정과 영감에 무게를 둔다는 응답을 나타냅니다. 어느 한쪽이 더 좋은 결정 방식이라는 뜻은 아닙니다.",
    "next": "높은 점수 쪽은 중요한 결정과 삶의 방향에서 감정과 영감에 무게를 둔다는 응답이에요. 어느 한쪽이 더 좋은 결정 방식이라는 뜻은 아니에요."
  },
  {
    "test_id": "ipip_emotion_decisions",
    "version": 1,
    "path": [
      "interpretation",
      "note"
    ],
    "old": "역문항을 반대로 계산한 뒤 문항 점수를 합산합니다. 각 점수는 응답 경향을 보여 주는 원점수이며, 백분위·정상 여부·성격의 좋고 나쁨을 뜻하지 않습니다. IPIP는 이 검사에 보편적인 규준이나 구간별 판정 기준을 제공하지 않습니다.",
    "next": "역문항은 반대로 계산한 뒤 문항 점수를 더해요. 각 점수는 응답 경향을 보여 주는 원점수이고, 백분위나 정상 여부, 성격의 좋고 나쁨을 뜻하지 않아요. 이 검사에는 널리 합의된 규준이나 구간별 판정 기준이 없어요."
  },
  {
    "test_id": "phq9",
    "version": 1,
    "path": [
      "instructions"
    ],
    "old": "지난 2주 동안, 다음의 문제로 얼마나 자주 괴로웠습니까? 상자에 표시해주십시오.",
    "next": "지난 2주 동안 아래 문제로 얼마나 자주 힘들었는지 가장 가까운 답을 골라 주세요."
  },
  {
    "test_id": "phq9",
    "version": 1,
    "path": [
      "interpretation",
      "bands",
      "0",
      "description"
    ],
    "old": "PHQ-9의 없음~최소 수준(0~4점) 구간입니다. 이 점수만으로 우울증이 없다고 판단할 수는 없어요.",
    "next": "PHQ-9의 없음~최소 수준(0~4점) 구간이에요. 이 점수만으로 우울증이 없다고 판단할 수는 없어요."
  },
  {
    "test_id": "phq9",
    "version": 1,
    "path": [
      "interpretation",
      "bands",
      "1",
      "description"
    ],
    "old": "PHQ-9의 경도 우울 증상(5~9점) 구간입니다. 증상의 변화와 일상에 미치는 영향을 살펴보세요.",
    "next": "PHQ-9의 경도 우울 증상(5~9점) 구간이에요. 증상의 변화와 일상에 미치는 영향을 살펴보세요."
  },
  {
    "test_id": "phq9",
    "version": 1,
    "path": [
      "interpretation",
      "bands",
      "2",
      "description"
    ],
    "old": "PHQ-9의 중등도 우울 증상(10~14점) 구간입니다. 정신건강 전문가와 상담하여 상태를 더 자세히 확인하는 것이 권장돼요.",
    "next": "PHQ-9의 중등도 우울 증상(10~14점) 구간이에요. 정신건강 전문가와 상담하여 상태를 더 자세히 확인하는 것이 권장돼요."
  },
  {
    "test_id": "phq9",
    "version": 1,
    "path": [
      "interpretation",
      "bands",
      "3",
      "description"
    ],
    "old": "PHQ-9의 중등도~중증 우울 증상(15~19점) 구간입니다. 정신건강 전문가와 상담하여 평가와 도움을 받아보세요.",
    "next": "PHQ-9의 중등도~중증 우울 증상(15~19점) 구간이에요. 정신건강 전문가와 상담하여 평가와 도움을 받아보세요."
  },
  {
    "test_id": "phq9",
    "version": 1,
    "path": [
      "interpretation",
      "bands",
      "4",
      "description"
    ],
    "old": "PHQ-9의 중증 우울 증상(20~27점) 구간입니다. 빠른 시일 안에 정신건강 전문가에게 상태를 평가받는 것이 중요해요.",
    "next": "PHQ-9의 중증 우울 증상(20~27점) 구간이에요. 빠른 시일 안에 정신건강 전문가에게 상태를 평가받는 것이 중요해요."
  },
  {
    "test_id": "phq9",
    "version": 1,
    "path": [
      "interpretation",
      "note"
    ],
    "old": "최근 2주의 응답을 더한 선별검사 결과이며 우울증 진단이 아닙니다. 증상의 원인과 치료 필요 여부는 전문가의 평가로 확인해야 해요. 점수가 낮아도 일상이 어렵거나 힘든 상태가 이어지면 도움을 받아보세요. 마지막 생활 어려움 문항은 총점에 포함하지 않습니다. 9번에 1점 이상으로 응답하면 총점과 관계없이 별도의 도움 안내를 표시합니다.",
    "next": "최근 2주의 응답을 더한 선별검사 결과이고, 우울증 진단이 아니에요. 증상의 원인과 치료 필요 여부는 전문가의 평가로 확인해야 해요. 점수가 낮아도 일상이 어렵거나 힘든 상태가 이어지면 도움을 받아보세요. 마지막 생활 어려움 문항은 총점에 넣지 않아요. 9번에 1점 이상으로 응답하면 총점과 관계없이 별도의 도움 안내를 보여 줘요."
  },
  {
    "test_id": "gad7",
    "version": 1,
    "path": [
      "instructions"
    ],
    "old": "지난 2주 동안, 다음의 문제로 얼마나 자주 괴로웠습니까? 상자에 표시해주십시오.",
    "next": "지난 2주 동안 아래 문제로 얼마나 자주 힘들었는지 가장 가까운 답을 골라 주세요."
  },
  {
    "test_id": "gad7",
    "version": 1,
    "path": [
      "interpretation",
      "bands",
      "0",
      "description"
    ],
    "old": "GAD-7의 경도 불안 증상 기준인 5점보다 낮은 구간입니다. 이 점수만으로 불안장애가 없다고 판단할 수는 없어요.",
    "next": "GAD-7의 경도 불안 증상 기준인 5점보다 낮은 구간이에요. 이 점수만으로 불안장애가 없다고 판단할 수는 없어요."
  },
  {
    "test_id": "gad7",
    "version": 1,
    "path": [
      "interpretation",
      "bands",
      "1",
      "description"
    ],
    "old": "GAD-7의 경도 불안 증상(5~9점) 구간입니다. 증상의 변화와 일상에 미치는 영향을 살펴보세요.",
    "next": "GAD-7의 경도 불안 증상(5~9점) 구간이에요. 증상의 변화와 일상에 미치는 영향을 살펴보세요."
  },
  {
    "test_id": "gad7",
    "version": 1,
    "path": [
      "interpretation",
      "bands",
      "2",
      "description"
    ],
    "old": "GAD-7의 중등도 불안 증상(10~14점) 구간입니다. 10점 이상은 전문가의 추가 평가가 권장되는 범위예요.",
    "next": "GAD-7의 중등도 불안 증상(10~14점) 구간이에요. 10점 이상은 전문가의 추가 평가가 권장되는 범위예요."
  },
  {
    "test_id": "gad7",
    "version": 1,
    "path": [
      "interpretation",
      "bands",
      "3",
      "description"
    ],
    "old": "GAD-7의 중증 불안 증상(15~21점) 구간입니다. 정신건강 전문가와 상담하여 평가와 도움을 받아보세요.",
    "next": "GAD-7의 중증 불안 증상(15~21점) 구간이에요. 정신건강 전문가와 상담하여 평가와 도움을 받아보세요."
  },
  {
    "test_id": "gad7",
    "version": 1,
    "path": [
      "interpretation",
      "note"
    ],
    "old": "최근 2주의 응답을 더한 선별검사 결과이며 불안장애 진단이 아닙니다. 증상의 원인과 치료 필요 여부는 전문가의 평가로 확인해야 해요. 점수가 낮아도 일상이 어렵거나 힘든 상태가 이어지면 도움을 받아보세요. 마지막 생활 어려움 문항은 총점에 포함하지 않습니다.",
    "next": "최근 2주의 응답을 더한 선별검사 결과이고, 불안장애 진단이 아니에요. 증상의 원인과 치료 필요 여부는 전문가의 평가로 확인해야 해요. 점수가 낮아도 일상이 어렵거나 힘든 상태가 이어지면 도움을 받아보세요. 마지막 생활 어려움 문항은 총점에 넣지 않아요."
  },
  {
    "test_id": "ipip_type_40",
    "version": 1,
    "path": [
      "dimensions",
      "0",
      "lowDescription"
    ],
    "old": "내향 쪽은 조용한 환경이나 혼자 보내는 시간을 선호한다는 응답을 나타냅니다.",
    "next": "내향 쪽은 조용한 환경이나 혼자 보내는 시간을 선호한다는 응답이에요."
  },
  {
    "test_id": "ipip_type_40",
    "version": 1,
    "path": [
      "dimensions",
      "0",
      "highDescription"
    ],
    "old": "외향 쪽은 사람들과 어울리거나 여러 사람이 모인 자리를 즐긴다는 응답을 나타냅니다.",
    "next": "외향 쪽은 사람들과 어울리거나 여러 사람이 모인 자리를 즐긴다는 응답이에요."
  },
  {
    "test_id": "ipip_type_40",
    "version": 1,
    "path": [
      "dimensions",
      "1",
      "lowDescription"
    ],
    "old": "감각 쪽은 잘 아는 방식과 익숙한 경험을 선호한다는 응답을 나타냅니다.",
    "next": "감각 쪽은 잘 아는 방식과 익숙한 경험을 선호한다는 응답이에요."
  },
  {
    "test_id": "ipip_type_40",
    "version": 1,
    "path": [
      "dimensions",
      "1",
      "highDescription"
    ],
    "old": "직관 쪽은 상상과 새로운 가능성, 추상적인 생각을 즐긴다는 응답을 나타냅니다.",
    "next": "직관 쪽은 상상과 새로운 가능성, 추상적인 생각을 즐긴다는 응답이에요."
  },
  {
    "test_id": "ipip_type_40",
    "version": 1,
    "path": [
      "dimensions",
      "2",
      "lowDescription"
    ],
    "old": "사고 쪽은 감정에 쉽게 영향을 받지 않고 감정적인 상황과 거리를 둔다는 응답을 나타냅니다.",
    "next": "사고 쪽은 감정에 쉽게 영향을 받지 않고 감정적인 상황과 거리를 둔다는 응답이에요."
  },
  {
    "test_id": "ipip_type_40",
    "version": 1,
    "path": [
      "dimensions",
      "2",
      "highDescription"
    ],
    "old": "감정 쪽은 자신과 다른 사람의 감정을 강하게 느끼고 협력과 조화를 중요하게 여긴다는 응답을 나타냅니다.",
    "next": "감정 쪽은 자신과 다른 사람의 감정을 강하게 느끼고 협력과 조화를 중요하게 여긴다는 응답이에요."
  },
  {
    "test_id": "ipip_type_40",
    "version": 1,
    "path": [
      "dimensions",
      "3",
      "lowDescription"
    ],
    "old": "인식 쪽은 계획을 유연하게 바꾸거나 즉흥적으로 행동한다는 응답을 나타냅니다.",
    "next": "인식 쪽은 계획을 유연하게 바꾸거나 즉흥적으로 행동한다는 응답이에요."
  },
  {
    "test_id": "ipip_type_40",
    "version": 1,
    "path": [
      "dimensions",
      "3",
      "highDescription"
    ],
    "old": "판단 쪽은 질서와 계획을 좋아하고 정한 일을 꾸준히 진행한다는 응답을 나타냅니다.",
    "next": "판단 쪽은 질서와 계획을 좋아하고 정한 일을 꾸준히 진행한다는 응답이에요."
  },
  {
    "test_id": "smcl_48",
    "version": 1,
    "path": [
      "description"
    ],
    "old": "성인 간 합의된 관계에서 주도하는 역할과 받는 역할의 즐거움을 각각 살펴보는 SMCL 연구척도입니다.",
    "next": "성인끼리 서로 동의한 관계에서 내가 주도하는 역할과 받는 역할이 각각 얼마나 성적 즐거움으로 느껴지는지 살펴보는 연구용 검사예요."
  },
  {
    "test_id": "smcl_48",
    "version": 1,
    "path": [
      "instructions"
    ],
    "old": "만 19세 이상 성인 간 합의된 관계를 전제로 답해 주세요. 각 문항의 활동이 현재 나의 성적 즐거움과 얼마나 관련되는지 0(전혀 없음)부터 4(매우 큼)까지 골라 주세요. 구체적인 성인 활동과 위험한 행위에 관한 문항이 포함됩니다. 점수는 동의나 활동 권유를 뜻하지 않으며, 불편하면 언제든 중단할 수 있습니다.",
    "next": "만 19세 이상 성인끼리 서로 동의한 관계를 떠올리며 답해 주세요. 문항은 내가 받는 역할과 주도하는 역할로 나뉘고, 각 행동이 지금의 나에게 얼마나 성적 즐거움을 주는지 0(전혀 아니다)부터 4(매우 그렇다)까지 골라 주세요. 구체적인 성인 활동과 위험한 행동을 묻는 문항도 있어요. 점수는 어떤 행동에 동의했다는 뜻도, 그 행동을 해 보라는 권유도 아니에요. 불편하면 언제든 멈춰도 돼요."
  },
  {
    "test_id": "smcl_48",
    "version": 1,
    "path": [
      "dimensions",
      "0",
      "lowDescription"
    ],
    "old": "낮은 점수는 이 척도의 SM 활동을 주도하는 역할에서 느끼는 즐거움을 적게 표현한 응답입니다.",
    "next": "낮은 점수는 이 척도의 SM 활동을 주도하는 역할에서 느끼는 즐거움을 적게 표현한 응답이에요."
  },
  {
    "test_id": "smcl_48",
    "version": 1,
    "path": [
      "dimensions",
      "0",
      "highDescription"
    ],
    "old": "높은 점수는 이 척도의 SM 활동을 주도하는 역할에서 느끼는 즐거움을 많이 표현한 응답입니다. 일반적인 성격이나 실제 행동을 확정하지 않습니다.",
    "next": "높은 점수는 이 척도의 SM 활동을 주도하는 역할에서 느끼는 즐거움을 많이 표현한 응답이에요. 일반적인 성격이나 실제 행동을 확정하지 않아요."
  },
  {
    "test_id": "smcl_48",
    "version": 1,
    "path": [
      "dimensions",
      "1",
      "lowDescription"
    ],
    "old": "낮은 점수는 이 척도의 SM 활동을 받는 역할에서 느끼는 즐거움을 적게 표현한 응답입니다.",
    "next": "낮은 점수는 이 척도의 SM 활동을 받는 역할에서 느끼는 즐거움을 적게 표현한 응답이에요."
  },
  {
    "test_id": "smcl_48",
    "version": 1,
    "path": [
      "dimensions",
      "1",
      "highDescription"
    ],
    "old": "높은 점수는 이 척도의 SM 활동을 받는 역할에서 느끼는 즐거움을 많이 표현한 응답입니다. 일반적인 성격이나 실제 행동을 확정하지 않습니다.",
    "next": "높은 점수는 이 척도의 SM 활동을 받는 역할에서 느끼는 즐거움을 많이 표현한 응답이에요. 일반적인 성격이나 실제 행동을 확정하지 않아요."
  },
  {
    "test_id": "smcl_48",
    "version": 1,
    "path": [
      "interpretation",
      "note"
    ],
    "old": "두 점수는 각 역할의 24문항을 합산한 0–96점입니다. 원논문이 권하는 즐거움 총점만 제공하며, 경험 점수나 세부 영역 점수는 계산하지 않습니다. 점수로 고정된 유형·질환을 판정하거나 인구 백분위·관계 성공률을 추정하지 않습니다. 모든 활동에는 당사자의 구체적이고 지속적인 동의가 필요합니다. 서로 공개한 결과의 교차 역할 비교는 파장의 별도 참고 계산이며 원척도의 검증된 궁합이 아닙니다.",
    "next": "두 점수는 각 역할의 24문항을 더한 0–96점이에요. 원논문이 권하는 즐거움 총점만 보여 주고, 경험 점수나 세부 영역 점수는 계산하지 않아요. 점수로 고정된 유형이나 질환을 판정하지 않고, 인구 백분위나 관계 성공률도 추정하지 않아요. 모든 활동에는 당사자의 구체적이고 지속적인 동의가 필요해요. 서로 공개한 결과의 교차 역할 비교는 파장이 따로 계산한 참고 값이고, 원척도에서 검증된 궁합은 아니에요."
  }
]
$catalog_edits$::jsonb)
      as e(test_id text, version integer, path text[], old jsonb, next jsonb)
    order by test_id, version, path
  loop
    select definition #> edit.path into current_value
    from pajang_private.assessment_catalog
    where test_id = edit.test_id and version = edit.version
    for update;

    if current_value is not distinct from edit.next then
      continue;
    end if;
    if current_value is distinct from edit.old then
      raise exception 'Unexpected catalog copy for % at %', edit.test_id, edit.path;
    end if;

    update pajang_private.assessment_catalog
    set definition = jsonb_set(definition, edit.path, edit.next, false)
    where test_id = edit.test_id and version = edit.version;
  end loop;
end
$copy$;

alter table pajang_private.assessment_catalog enable trigger assessment_catalog_immutable;
