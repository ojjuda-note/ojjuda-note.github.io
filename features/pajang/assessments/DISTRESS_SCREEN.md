# K10 심리적 고통 선별척도

2026-12-10 확인. `catalog-distress.json`의 `kessler_k10@1`은 지난 4주를
묻는 NSW Health 공식 한국어 K10 배포본의 첫 10문항을 사용한다.

## 원문·이용 허가

- 원개발자 안내와 자유 이용·번역본 이용 허가:
  https://rckessler.scholars.harvard.edu/k10-and-k6-scales
- NSW Health 한국어 배포 페이지:
  https://www.nsw.gov.au/departments-and-agencies/transcultural-mental-health-centre/document-library/kessler-10-korean-%ED%95%9C%EA%B5%AD%EC%96%B4
- 해당 한국어 원문 PDF, SMR060.979 / 101014, 1쪽:
  https://www.nsw.gov.au/sites/default/files/noindex/resources/KOREAN.pdf
- 원개발자의 채점 설명:
  https://rckessler.scholars.harvard.edu/sites/g/files/omnuum8166/files/2026-03/Scoring_K6_K10.pdf
- 1–5점 방식과 표시 구간의 근거:
  https://comorbidityguidelines.org.au/general-mental-health-instruments/kessler-psychological-distress-scale-k10

Copyright © Ronald C. Kessler, PhD. All rights reserved.
Kessler et al. (2003), Screening for serious mental illness in the general population,
Archives of General Psychiatry 60(2), 184–189.

개발자는 별도 허가 없이 무료 이용할 수 있으며 저작권·원논문을 표시하도록 안내한다.
번역본도 같은 조건으로 제한 없이 사용할 수 있다고 명시한다. 개발자 사이트에서
추가 번역 경로로 연결하는 Transcultural Mental Health Centre의 한국어본을 사용했다.
PDF의 한글 문자 매핑이 깨져 보여 첫 페이지를 렌더링한 뒤 10문항과 다섯 선택지를
육안 대조했다. 문항의 줄바꿈만 정리했으며 9번 `되지않을`도 원문대로 보존했다.
인적 사항, 서명, 두 번째 페이지의 LM 추가 문항은 수집하지 않는다. 개발자는
추가 기능손상 문항이 K10 점수 계산에 필요하지 않다고 밝힌다.

## 채점·해석 범위

모든 10문항에 응답해야 한다. NSW·호주 방식의 1–5점을 합산하여 10–50점을
계산한다. 역채점·임의 가중치·누락 응답 대체는 없다. 개발자 문서에 나오는
다른 0–40점 방식이나 K6의 13점 경계와 혼용하지 않는다.

화면의 10–15 / 16–21 / 22–29 / 30–50 구간은 위 지침의 Andrews·Slade
기반 호주 연구 참고 분류다. 낮음·중간·높음·매우 높음은 **보고한 심리적 고통**의
정도만 나타낸다. 한국인 전체의 진단 기준·백분위·질환 확률이 아니다.
NSW 한국어본과 국내의 별도 타당화 연구가 같은 번역판이라고 주장하지 않는다.

## 개인정보·통합

`clinical:true`, `sensitive:true`, `recommendationEligible:false`다.
기존 서버의 민감정보 저장 동의, 본인 확인, 기본 비공개 규칙을 적용한다.
공개 RPC에서도 공유를 거절하며, 상대에게 세부 결과를 제공하지 않는다.
현재 결과의 별도 궁합 이용은 [검사 관리 안내](README.md)의 명시적 동의 정책을 따른다.
기존 저장 동의나 비공개 결과를 자동으로 궁합에 이용하지 않는다.
기존 PHQ-9·GAD-7의 문항·점수·기록은 변경하지 않는다.
