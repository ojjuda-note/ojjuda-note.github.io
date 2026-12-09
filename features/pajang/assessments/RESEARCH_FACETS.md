# IPIP 대인 신뢰·자기효능감 하위척도

확인일: 2026-12-10

## 도입 범위

`catalog-research-facets.json`은 IPIP가 공개한 **A1 Trust**와 **C1 Self-Efficacy**의 완전한 10문항 하위척도 두 개를 제공한다. 영어 문항과 채점 방향은 원문 키를 따르며, 한국어 문항은 IPIP 사이트에 게시된 Jong-bum Kim의 IPIP-NEO-300 번역과 대조했다. 문항을 새로 만들거나 축약하지 않았다.

| 서비스 ID | 표시 이름 | 원척도 | 문항 수 | 원점수 |
| --- | --- | --- | ---: | ---: |
| `ipip_neo_trust_10` | 대인 신뢰 | IPIP A1 Trust | 10 | 10–50 |
| `ipip_neo_self_efficacy_10` | 자기효능감 | IPIP C1 Self-Efficacy | 10 | 10–50 |

기존 IPIP Big-Five 50은 넓은 성격 요인을 보여 준다. 이번 두 척도는 대인 신뢰와 주관적인 일 처리 자신감이라는 세부 성향을 살펴본다. 이 자료는 NEO-PI-R와 유사한 구성개념을 측정하도록 만든 **IPIP 척도**이며, 상용 NEO-PI-R 검사 자체가 아니다. C1 Self-Efficacy는 일반적 자기효능감 척도(GSE)와도 다르다.

## 출처와 사용 허용

- [IPIP 원문과 정·역방향 키](https://ipip.ori.org/newNEOKey.htm): A1 Trust와 C1 Self-Efficacy의 전체 10문항을 제공한다.
- [IPIP 사이트가 제공하는 한국어 300문항 대조표](https://ipip.ori.org/KoreanIPIP-NEO-300.htm): 번역 제공자는 Jong-bum Kim이다. 문항의 어휘·문장부호를 그대로 보존했다.
- [IPIP 사용 허가](https://ipip.ori.org/newPermission.htm): IPIP 문항·척도·검사지는 public domain이며 상업·비상업 목적 모두 별도 허가 없이 사용할 수 있다고 밝힌다.
- [IPIP 채점 지침](https://ipip.ori.org/newScoringInstructions.htm): 정방향 문항은 1–5점, 역방향 문항은 5–1점으로 바꿔 합산한다.
- [번역에 대한 IPIP의 안내](https://ipip.ori.org/newtranslations.htm): 게시된 번역의 정확성을 IPIP 관계자가 검증한 것은 아니라고 명시한다.

표시 등급은 **“연구 기반 척도 · 공개 한국어 번역”**이다. 개발자 사이트에 공개되었다는 사실을 한국어 임상 표준화 또는 국내 타당화로 바꾸어 표현하지 않는다. 이 정확한 한국어 번역과 각 10문항의 단독 시행에 대한 국내 독립 타당화 연구·규준은 이번 검토에서 확인하지 못했다. 원문 키 페이지의 신뢰도 수치를 한국어판 성능으로 표시하지 않는다.

## 문항과 채점

두 척도 모두 각 문항에 1–5점으로 응답한다. 1–6번은 정방향, 7–10번은 역방향이며 역문항은 `6 - 응답값`으로 변환한다. 변환한 10개 값을 합산하며 모든 문항이 필요하다. 생략 응답에 0점이나 평균을 임의로 넣지 않는다.

| 순서 | A1 Trust 영어 문항 | C1 Self-Efficacy 영어 문항 | 방향 |
| ---: | --- | --- | :---: |
| 1 | Trust others. | Complete tasks successfully. | + |
| 2 | Believe that others have good intentions. | Excel in what I do. | + |
| 3 | Trust what people say. | Handle tasks smoothly. | + |
| 4 | Believe that people are basically moral. | Am sure of my ground. | + |
| 5 | Believe in human goodness. | Come up with good solutions. | + |
| 6 | Think that all will be well. | Know how to get things done. | + |
| 7 | Distrust people. | Misjudge situations. | − |
| 8 | Suspect hidden motives in others. | Don't understand things. | − |
| 9 | Am wary of others. | Have little to contribute. | − |
| 10 | Believe that people are essentially evil. | Don't see the consequences of things. | − |

서비스 안내와 결과 설명은 원점수 방향을 풀어 쓴 파장의 설명이다. 응답 선택지의 한국어 표현은 기존 IPIP 검사와 일치시키며, 정·역방향 1–5점 규칙을 유지한다. `interpretation.bands`는 빈 배열로 두어 검증되지 않은 높음·낮음 구간, 정상·비정상 판정 또는 백분위를 만들지 않는다.

대인 신뢰는 다른 사람을 신뢰한다고 응답한 정도이며 특정 상대의 신뢰성이나 응답자의 도덕성을 평가하지 않는다. 자기효능감은 일 처리에 대해 느끼는 자신감이며 지능·객관적인 능력·채용 적합성·미래 성과를 측정했다고 설명하지 않는다. 두 척도는 임상 선별검사가 아니며 원본의 `clinical: false`, `recommendationEligible: false`를 보존한다. 현재 서비스의 별도 궁합 이용은 [검사 관리 안내](README.md)를 따르며, 과거 공개 동의만으로 새 궁합 이용에 편입하지 않는다.

## 검증

`node --test tests/pajang-research-facets-content.test.cjs`는 공개 원문과 한국어 번역의 대응, 전체 문항 유지, 역채점 방향, 사용 허용 출처, 근거 수준 표시와 판정 구간 부재를 확인한다. 독립 기대값을 둔 벡터로 극값·중립값·동일 응답·혼합 응답과 각 문항의 방향을 검증한다.

| 응답 패턴 | 기대 원점수 |
| --- | ---: |
| 전부 1 | 26 |
| 전부 3 | 30 |
| 전부 5 | 34 |
| 정방향 5, 역방향 1 | 50 |
| 정방향 1, 역방향 5 | 10 |
| 1, 2, 3, 4, 5, 1, 2, 3, 4, 5 | 26 |
| 5, 4, 3, 2, 1, 5, 1, 2, 3, 4 | 34 |

카탈로그의 전역 등록과 데이터베이스 연결은 별도 통합 단계다. 이 파일 세트는 기존 검사 정의, 채점 엔진, 데이터베이스 또는 사용자 응답을 변경하지 않는다.
