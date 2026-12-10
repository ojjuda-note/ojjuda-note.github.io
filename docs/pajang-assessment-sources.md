# 파장 성향검사: 원문과 사용 조건

확인일: 2026-12-01. 이 문서는 `features/pajang/assessments/catalog-personality.json`의 여섯 비임상 척도, `catalog-clinical.json`의 두 마음 건강 선별검사, `catalog-types.json`의 16유형 검사, `catalog-adult.json`의 SMCL 검사에 대한 기록이다. 총 10개 검사이며, 기존 8개의 문항·채점 기준은 유지한다.

## 도입한 기존 척도

| 카탈로그 ID | 원척도 | 문항 | 결과 척도 | 원문 및 채점 키 |
| --- | --- | ---: | ---: | --- |
| `ipip_big_five_50` | IPIP Big-Five Factor Markers, 50-item form | 50 | 5 | [IPIP Big-Five key](https://ipip.ori.org/newBigFive5broadKey.htm) |
| `ipip_love` | IPIP-VIA Capacity for Love, revised scale | 9 | 1 | [IPIP-VIA key](https://ipip.ori.org/newVIAKey.htm) |
| `ipip_forgiveness` | IPIP-VIA Forgiveness/Mercy, revised scale | 9 | 1 | [IPIP-VIA key](https://ipip.ori.org/newVIAKey.htm) |
| `ipip_positive_expressivity` | IPIP Positive Expressivity, Barchard (2001) | 9 | 1 | [IPIP Emotional Intelligence key](https://ipip.ori.org/newEmotionalIntelligenceKey.htm) |
| `ipip_emotion_awareness` | IPIP Attending to Emotions, Barchard (2001) | 10 | 1 | [IPIP Emotional Intelligence key](https://ipip.ori.org/newEmotionalIntelligenceKey.htm) |
| `ipip_emotion_decisions` | IPIP Emotion-based Decision-making, Barchard (2001) | 9 | 1 | [IPIP Emotional Intelligence key](https://ipip.ori.org/newEmotionalIntelligenceKey.htm) |

합계는 6개 검사, 96개 문항, 10개 결과 척도다. 전체 VIA 검사나 임의로 만든 단축판으로 표시하지 않는다. VIA 두 검사는 게시된 각각의 완결된 하위척도이며, 원자료의 `Omitted` 문항은 포함하지 않는다. Barchard 두 9문항 척도 역시 게시된 수정 키를 따른다.

## 사용 조건과 표시

[IPIP 사용 허가](https://ipip.ori.org/newPermission.htm)는 IPIP 문항·척도·검사를 상업·비상업 목적에 사용할 수 있는 퍼블릭 도메인 자료로 명시한다. 카탈로그는 각 문항의 영어 원문을 `original`에 보존하고, 출처 이름·URL·사용 조건·번역 설명을 포함한다.

IPIP의 VIA 표기는 현재 VIA Institute의 독점 검사 전체를 뜻하지 않는다. 원자료는 2001년 초기 VIA 자료를 IPIP 형식으로 정리한 별도 척도임을 설명한다. 카탈로그의 출처명에도 `IPIP-VIA`를 사용한다. 공식 MBTI, HEXACO-PI-R, ECR-R, 사랑의 언어 검사라고 표시하지 않는다.

## 한국어 문항

빅파이브는 IPIP 사이트에 공개된 [In-Sue Oh의 한국어 100문항 대조표](https://ipip.ori.org/KoreanBig-FiveFactorMarkers.htm)에서 50문항판의 정확한 원문에 대응하는 기존 번역을 가져왔다. 각 요인의 10문항 키를 기준으로 대응했으며, 100문항을 앞에서 50개 잘라 사용한 것이 아니다. 게시된 한국어 문장은 바꾸지 않았다.

나머지 다섯 척도의 한국어는 원문을 보존한 파장의 번역이다. 새로운 문항을 작성하거나 기존 문항을 생략하지 않았다. 원문 뜻과 역문항 방향을 유지하며, 번역은 원저자의 검증을 받았거나 한국 표본으로 표준화한 번역이라고 주장하지 않는다. [IPIP 번역 안내](https://ipip.ori.org/newItemTranslations.htm)도 사이트에 올라온 번역의 정확성을 IPIP가 별도로 검증하지 않았다고 밝힌다.

## 채점과 해석

[IPIP 원 채점법](https://ipip.ori.org/newScoringInstructions.htm)을 사용한다.

1. 각 문장이 평소 자신에게 얼마나 맞는지를 1–5로 응답한다.
2. 정방향 문항은 원 응답을, 역문항은 `6 - 응답`을 사용한다.
3. 척도에 속한 문항의 점수를 합산한다. 문항별 가중치·추가 상수는 없다.

| 결과 척도 | 정방향/역방향 | 원점수 범위 |
| --- | --- | --- |
| Big Five 외향성 | 5 / 5 | 10–50 |
| Big Five 원만성 | 6 / 4 | 10–50 |
| Big Five 성실성 | 6 / 4 | 10–50 |
| Big Five 정서적 안정성 | 2 / 8 | 10–50 |
| Big Five 지성·상상력 | 7 / 3 | 10–50 |
| Capacity for Love | 6 / 3 | 9–45 |
| Forgiveness/Mercy | 7 / 2 | 9–45 |
| Positive Expressivity | 6 / 3 | 9–45 |
| Attending to Emotions | 5 / 5 | 10–50 |
| Emotion-based Decision-making | 5 / 4 | 9–45 |

빅파이브 4요인은 **정서적 안정성**이다. 높은 점수가 정서적 안정성 방향으로 계산되어야 한다. Mini-IPIP 등 다른 도구의 신경성 점수와 방향을 혼용하지 않는다. 5요인은 원자료의 **지성·상상력**이며 지능 점수라고 표시하지 않는다.

[IPIP 규준 안내](https://ipip.ori.org/newNorms.htm)는 보편적인 규준을 제공하지 않고 집단이 다른 규준을 무조건 적용하는 것을 경계한다. 따라서 이 카탈로그는 백분위·정상/이상·좋은/나쁜 성격이나 임의의 낮음/보통/높음 절단점을 제공하지 않는다. `interpretation.bands`는 빈 배열이다. 원점수와 범위를 보여주고, 시각적으로 환산한 막대를 쓰면 원점수 범위의 위치임을 밝혀야 한다.

결과의 한국어 설명은 원척도의 구성개념과 문항 방향을 쉽게 풀어 쓴 파장의 설명이다. 원저자의 공식 개인별 판정문이나 새 임상 진단이 아니다. 저점·고점 설명은 축의 양 끝을 이해하는 설명이며 임의의 경계값으로 사용하지 않는다. 관계 비교는 서로 공개에 동의한 같은 척도의 응답 경향만 비교할 수 있다. 이 자료에는 검증된 연애 성공률이나 궁합 점수 산식이 없다.

## 마음 건강 선별검사

| ID | 원도구 | 채점 문항과 범위 | 한국어 원문 |
| --- | --- | --- | --- |
| `phq9` | Patient Health Questionnaire-9 | 9문항, 각 0–3점, 합계 0–27점 | [INfORM 한국어 평가도구 PDF 50쪽](https://inform-iadr.com/wp-content/uploads/2024/03/DC-TMD-Korean-Assessment-Instruments_2019_10_27.pdf#page=50) |
| `gad7` | Generalized Anxiety Disorder-7 | 7문항, 각 0–3점, 합계 0–21점 | [같은 PDF 52쪽](https://inform-iadr.com/wp-content/uploads/2024/03/DC-TMD-Korean-Assessment-Instruments_2019_10_27.pdf#page=52) |

한국어 자료는 Jin-Woo Chung·Ji-Woon Park 및 협력자들의 번역으로, PDF 표지는 Consortium의 2019-10-27 승인을 표시한다. 두 설문 페이지에는 번역자의 이름과 소속, 복제·번역·표시·배포에 별도 허가가 필요하지 않다는 안내가 직접 실려 있다. [PHQ/GAD 사용 설명서 8쪽](https://www.phqscreeners.com/images/sites/g/files/g10016261/f/201412/instructions.pdf#page=8)도 해당 도구들을 퍼블릭 도메인으로 안내한다. 이는 이 도구의 자료 사용 근거이며, 한국 이용자를 대상으로 한 새 표준화 연구를 수행했다는 뜻이 아니다.

두 검사는 원문의 지난 2주라는 기간과 0–3 응답 선택지를 유지한다. 생활에 미치는 어려움을 묻는 보충문항은 원문에 있으므로 선택 문항으로 포함하되 총점에서는 제외한다. PHQ-9의 구간은 0–4, 5–9, 10–14, 15–19, 20–27이고 GAD-7은 0–4, 5–9, 10–14, 15–21이다. 구간은 원 사용 설명서의 증상 정도 설명이며 확정 진단으로 제시하지 않는다. PHQ-9의 9번 문항은 총점과 관계없이 별도의 안전 안내에 연결한다.

건강정보 저장에 별도로 동의한 경우에만 저장하며, 이 두 검사의 문항별 응답과 결과는 본인만 볼 수 있다. 공개·궁합 비교·성향 추천에서는 서버에서도 제외한다.

## 추가한 16유형 검사: `ipip_type_40`

공식 출처는 [B5 Holding의 Four-letter personality type 설명](https://bigfive-test.com/tests/personality-type/about)과 [IPIP 영어 문항 목록](https://ipip.ori.org/AlphabeticalItemList.htm)이다. B5 Holding은 해당 검사 자료를 퍼블릭 도메인으로 명시하며, 원 영어 문항은 [IPIP 사용 허가](https://ipip.ori.org/newPermission.htm)에 따라 상업적 이용·번역이 가능하다. 기존 40문항 구성과 채점 방향을 따르되 다른 사이트의 번역·유형별 창작 해설·구현 코드를 복제하지 않았다. 빅파이브 50문항에서 임의로 10문항을 뺀 검사가 아니다.

40개 영어 원문은 `original`에 보존했다. 한국어 8문항은 [IPIP에 게시된 In-Sue Oh 번역](https://ipip.ori.org/KoreanBig-FiveFactorMarkers.htm)을 사용하고, 나머지 32문항과 결과 설명은 파장이 번역·작성했다. 별도 한국어 표준화나 이 구성의 타당화 검증을 수행하지 않았다.

- E/I, S/N, T/F, J/P의 네 축에 각각 10문항을 사용한다. 축마다 정방향 5개·역방향 5개이며 응답은 1–5, 역채점은 `6 - 응답`, 축별 합계는 10–50점이다.
- 높은 점수의 방향은 각각 E, N, F, J다. 원점수 범위의 위치를 `(원점수 - 10) / 40 × 100`으로 환산하며 인구 백분위가 아니다.
- 환산 위치 50을 기준으로 양쪽 글자를 요약하고, 45–55는 출처의 설명에 따라 중간에 가까운 응답으로 표시한다. 정확히 50인 축에 `X`를 쓰는 것은 어느 쪽으로도 강제 분류하지 않기 위한 **파장의 표시 규칙**이다.

표시 이름은 「16유형 성격검사」지만 **정식 MBTI 또는 검증된 MBTI 변환 검사로 표시하지 않는다**. 네 글자는 연속적인 응답 경향의 요약이며 확정적인 성격 판정이 아니다.

## 추가한 성인 취향 검사: `smcl_48`

원자료는 Roland Weierstall·Gilda Giebel의 [Sadomasochism Checklist(SMCL) 논문](https://link.springer.com/article/10.1007/s10508-016-0789-0), *Archives of Sexual Behavior* 46, 735–745 (2017), DOI `10.1007/s10508-016-0789-0`이다. 논문은 © The Author(s) 2016, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)으로 공개되어 저작자·출처·라이선스와 변경 사항을 표시하면 상업적 이용과 번역이 가능하다.

부록 1·2의 24+24개 영어 문항을 오탈자까지 `original`에 보존하고 한국어는 파장이 번역했다. 검증된 한국어 표준화판은 아니다. 사용 범위와 변경 사항은 다음과 같다.

- **48문항의 즐거움(`pleasure gain`) 응답 부분만** 사용한다. 경험 여부(`prior experience`) 열은 수집하거나 합산하지 않는다.
- 응답은 원문과 같이 0–4이며 중간 선택지 1·2·3에는 임의의 언어 척도를 붙이지 않는다. 역문항 없이 주도 역할 24개와 받는 역할 24개를 각각 합산해 **두 점수 모두 0–96점**을 제공한다. 세부 영역 점수·임의 절단점·질환 판정은 만들지 않는다.
- 성인·합의·위험에 관한 안내는 파장이 추가했다. 문항의 표현이나 점수는 특정 행위를 권하거나 실제 행동에 동의한다는 뜻이 아니다.
- 양쪽 회원이 결과 공개와 추천 이용에 동의한 경우, **나의 주도 역할 ↔ 상대의 받는 역할**, **나의 받는 역할 ↔ 상대의 주도 역할**을 교차 비교한다. 이는 파장이 추가한 참고 계산이며, 원저자가 검증한 궁합 산식이나 관계 성공률이 아니다. 두 원점수 자체는 바꾸지 않는다.

## 기본 비공개와 별도 동의

모든 검사 결과는 처음 저장할 때 **나만 보기**가 기본이다. 비임상 결과를 공개하고 추천에 사용하려면 이용자가 별도로 동의해야 하며 공개 기간은 365일이다. SMCL은 성생활·성인 취향 정보를 다루므로 **저장 동의**와 **공개·추천 이용 동의**를 각각 받는다. 공개에는 파장의 성인 서비스 이용 연령 조건을 적용한다. 상대에게 문항별 응답은 보내지 않고, 허용된 결과·척도·출처만 제공한다.

비공개 전환·삭제·공개 만료·검사 비활성화 후에는 공개 결과와 성향 비교에서 제외한다. PHQ-9·GAD-7은 저장 동의가 있어도 공개하거나 매칭에 사용하지 않는다.

## 통합 매칭: 답변·성향 50%, 거리 30%, 나이 20%

최종 점수는 `0.5 × (0.6 × 답변 일치율 + 0.4 × 성향 비교 점수) + 0.3 × 거리 점수 + 0.2 × 나이 점수`다. 답변·성향 묶음의 비중은 50%, 거리 30%, 나이 20%이며, 전체 기준으로 풀면 답변 30%·성향 20%·거리 30%·나이 20%다. 각 항목은 0–100이며 최종값을 소수 넷째 자리까지 계산하고 화면에서는 정수로 표시한다. 원척도의 채점법과 구분되는 파장의 추천 정렬 기준이며, 목록과 프로필이 같은 계산을 사용한다.

1. **답변 일치율:** 양쪽이 현재 공개하고 있는 동일 질문의 유효 답변 중 같은 답변의 비율이다. 선택 질문은 `day + slot + question_index`와 선택값을 비교한다. 일반 질문은 `day + slot + question_prompt`가 같을 때 본문의 앞뒤·반복 공백만 정리한 뒤 완전 일치 여부를 비교한다. 자유 문장의 뜻·감정·유사성을 추정하지 않는다. 두 저장 종류는 별도로 계산해 같은 창의 서로 다른 질문이 섞이지 않게 한다. 관리자 숨김, 공개하지 않은 과거 답변, 만료·미래 답변, 빈 본문과 금칙어 마스킹 토큰이 포함된 본문은 공통 수와 일치 수에서 제외한다.
2. **성향 비교 점수:** 양쪽이 별도로 공개에 동의한 동일 검사·동일 버전의 비임상 결과만 사용한다. 원점수 범위의 위치를 0–100으로 맞춘 뒤 대응하는 축 간 절대 차이를 검사별로 평균하고, 공통 검사들의 평균 차이를 100에서 뺀다. 일반 검사는 같은 축, SMCL은 교차 역할을 비교한다. 축 수가 많은 검사에 자동으로 더 큰 비중을 주지 않는다. 임상 결과와 동의·유효기간 조건을 만족하지 않는 민감 결과는 제외한다.
3. **거리 점수:** 근사거리 2km 이하는 100점, 100km 이상은 0점이다. 그 사이는 `100 × (100 - 근사거리km) / 98`로 선형 감소한다. 51km는 50점이다. 양쪽이 위치 사용을 켠 경우에만 한국 날짜 기준 당일의 0.01도 정수 위치 셀로 Haversine 근사거리를 계산한다. 정확한 기기 좌표, 공원 카드의 위치, 활동 지역명으로 보충하지 않는다. 위치 없음·동의 해제·과거 또는 미래 위치는 거리 0km로 바꾸지 않는다. 위도·경도 값 0은 정상 좌표다.
4. **나이 점수:** 동갑은 100점, 20살 이상 차이는 0점이다. 그 사이는 `100 - 5 × 만 나이 차이`로 선형 감소한다. 10살 차이는 50점이다. 가입정보의 생년월일로 한국 날짜 기준 만 나이를 계산하며 오래된 프로필 나이 값이나 가입 당시 나이를 사용하지 않는다. 성인 여부·차단·탈퇴·이용 정지 조건은 그대로 적용한다.
5. **고정 비중과 결측:** 답변·검사 자료가 없는 부분은 해당 60% 또는 40%의 기여도를 0으로 두고 API의 기존 구성요소 값은 `null`로 유지한다. 비교할 위치·나이가 없으면 그 항목의 합산 기여도도 0이다. 정해진 50%·30%·20% 비중을 유지하며, 없는 항목 때문에 나머지 비중을 확대하지 않는다. 위치·나이만으로 새 후보를 만들지 않고 기존에 비교할 공개 답변 또는 공개 검사 결과가 있는 회원을 정렬한다.

| 답변 일치율 | 성향 비교 | 근사거리 | 나이 차이 | 최종 점수 |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 100 | 같은 셀 | 0살 | 100 |
| 80 | 100 | 51km | 10살 | 69 |
| 80 | 100 | 위치 없음 | 10살 | 54 |
| 100 | 100 | 100km 이상 | 20살 이상 | 50 |
| 80 | 검사 없음 | 위치 없음 | 0살 | 44 |
| 답변 없음 | 75 | 위치 없음 | 0살 | 35 |

거리·나이는 서버 안에서 종합 점수 계산에만 반영한다. API에 생년월일·만 나이·나이 차이·좌표·정확한 거리·개별 거리/나이 점수를 추가하지 않는다. 프로필 교환 수락과 `show_age` 공개 선택을 변경하지 않는다. 공통 답변 개수는 추천 목록·프로필·배지·툴팁에 표시하지 않는다. 위치 저장이나 위치 설정 변경이 완료되면 목록과 열린 프로필 점수를 다시 조회한다.

점수는 파장의 고정 추천 기준이며, 진단·연애 성공 확률·행동에 대한 동의·관계의 적합성 보증이 아니다.

## 이번 카탈로그에서 제외한 도구

| 도구 | 확인한 조건 |
| --- | --- |
| [정식 MBTI 검사](https://www.myersbriggs.org/using-type-as-a-professional/mbti-permission-trademarks/) | 권리자 안내는 문항의 복제·수정·번역에 출판사의 서면 허가를 요구한다. |
| [OEJTS 1.2](https://openpsychometrics.org/tests/OJTS/development/OEJTS1.2.pdf) | 원저자 PDF 1쪽은 문항의 CC BY-NC-SA 4.0 조건을 명시한다. 관련 구현 코드가 MIT여도 문항의 비상업 조건이 사라지는 것은 아니다. |
| [ECR-R](https://labs.psychology.illinois.edu/~rcfraley/measures/ecrr.htm) | 저자 FAQ에 비상업 연구는 허가 불필요, 상업적 이용은 허가 필요라고 명시한다. |
| [HEXACO-PI-R](https://hexaco.org/hexaco-inventory) | 무료 배포는 비영리 학술 연구 목적이며, 비학술적 이용에는 저자 문의를 요구한다. |
| [IIP RIASEC Markers](https://jrounds.weebly.com/riasec-markers-scalesitems.html) | 현재 원저자 페이지는 비상업 용도에 한해 무료 사용 허가를 명시한다. |
| [O*NET Interest Profiler](https://www.onetcenter.org/license_tools.html) | 원문 그대로는 CC BY-ND 4.0. 번역·수정은 Developer License와 제품 검증 조건을 확인해야 한다. |

이 목록은 모든 관련 검사의 영구 제외 결정이 아니다. 허가나 적절한 사용 조건이 확보되면 기존 카탈로그 버전을 유지하면서 별도 검사를 추가할 수 있다.
