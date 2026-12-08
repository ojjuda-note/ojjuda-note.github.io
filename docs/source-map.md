# 소스 위치 안내

## 공개 짧은 주소

사이트맵의 메뉴는 `/arcade/`, `/pajang/`, `/truth/` 같은 한 단계 주소를 사용합니다.
`shared/navigation/short-links.json`에서 주소와 기존 화면을 연결하고, Pages 배포 때
`scripts/build-short-links.mjs`가 연결용 `index.html`을 생성합니다. 기존 `/park/`와
`/groups/`는 그대로 사용하며 기존 게임·로그인 화면과 검색용 대표 주소도 유지합니다.
생성된 폴더를 수동으로 관리하지 않습니다. 술게임의 기본 주소는 한 대로 플레이,
`-multi` 주소는 해당 게임을 선택한 멀티 입구입니다. 모양 맞추기는 한 대로만 제공합니다.

화면·게임·관리 기능과 점검 순서는 [서비스 운영 목록](qa/service-inventory.md)에서 확인합니다.

2026-11-06 정리: 독립 실행 파일 166개를 게임·기능별 폴더로 이동했습니다. 최상위 JS/CSS는 126개에서 2개로 줄였습니다.

## 게임과 서버

| 게임·기능 | 프런트 소스 | 서버 함수 |
| --- | --- | --- |
| 오늘의 바이오리듬 | `features/biorhythm/` (`payment.mjs`, `saved-birthdays.mjs`) | 생일과 기준일로 브라우저에서 23·28·33일 곡선을 계산하는 재미용 기능. `biorhythm_buy_v1`·`biorhythm_status_v1`로 생년월일별 5쭈, 해당 결제 시점부터 24시간 재조회·날짜 이동 무료. 입력한 생일은 회원별로 이 기기의 목록에 저장하며 선택·삭제는 무차감. 이용권은 생일 해시로 확인하고 원본 출생 정보·계산 결과는 서버로 보내지 않음 |
| 별빛 사주팔자 | `games/starlit-saju/` | 브라우저 내 원국·세운·월운 계산, `saju_reading_buy_v2` / `saju_reading_status_v2`로 평생운·연간운·월별운 각각 10쭈 이용 확인. 출생 정보 원문은 저장하지 않음 |
| 바람의 궁수 | `games/forest-archer/` | `game-action` |
| 나사 풀기 | `games/screw/` | `flat-drill-clear* (운영 보정 도구)` |
| 막고 | `games/matgo/` | `matgo` |
| 원카드 | `games/onecard/` | `onecard` Edge Function + 비공개 `ojjuda_onecard_internal` 방·결과 저장소. 파스텔 캠핑장 배경과 방향 바꾸기 8장을 포함한 4색 전용 카드 58장, 항상 5명. `orbit.mjs` 큼직한 아이보리 빛띠 두 개가 현재 진행 방향을 따라 플레이어 바깥 둘레를 도는 모션(위치를 유지해 반전, 화면 숨김·메뉴·동작 줄이기 시 정지). `hand.mjs` 손패 가로 드래그·숫자순/색상순 정렬, `campsite-pastel.webp`·`campsite-pastel-portrait.webp` 가로·세로 전용 정적 장면. 로그인 컴퓨터 대전·온라인 대전의 월 최고 연승을 공통 게임순위에 연결. 비로그인·기존 로컬 저장은 연습. 함께하는 플레이·공통 대전방·3D 그림 `assets/design/games/onecard.webp`·`guide.html#game-onecard` 사용법 연동 |
| 탱크 | `games/tank/` | `tank` |
| 뱅 | `games/bang/` | `bang` |
| 오쭈다 투어 | `games/ojjuda-tour/` | `marble` |
| 솔리테어 | `games/solitaire/` | `DB RPC` |
| 사천성 | `games/sacheonseong/` | `DB RPC` |
| 지뢰찾기 | `games/mines/` | `game-action / DB RPC` |
| 새별 | `games/saetbyeol/` | `game-action / DB RPC` |
| 틀린그림찾기 | `games/spot-difference/` | `DB RPC` |
| 땅따먹기 | `games/ttang/` | `game-action / DB RPC` |
| 사진 땅따먹기 | `games/photo-ttang/` | `DB RPC` |
| 개미 사냥 | `games/ant-hunter/` | 서버 기록 없이 이 기기에 저장(계정별 `localStorage`). 화면·시뮬레이션을 `src/world.mjs`·`src/balance.mjs`로 분리해 Node 시뮬레이션(`sim/run-season.mjs`, 100회)이 같은 규칙을 검증. 개미 5종·여왕개미, 12단계 무기, 조수 2명, 장애물, 시즌 1~4 확장 구조 |
| 두더지 | `games/mole/` | `game-action` |
| 달리기 | `games/runner/` | `game-action` |
| 벽돌깨기 | `games/breakout/` | `game-action` |
| 축제·스포츠·공연 | `games/festival-schedule/` | `정적 자료 / DB RPC` |
| 맛집·추천 | `games/certified-restaurants/` | `DB RPC` |
| 데이트 | `date/index.html`, `features/date-guide/` | 공식 출처 기반 카페·산책·드라이브·이색 체험. 맛집·축제 중복 제외, 기기 저장, 둘이 코스 연결. 갱신 절차는 `features/date-guide/MAINTENANCE.md` |
| 그룹 | `groups/app.js`, `app/world/world-group-tab.js` | `group_board / group_invitation / group_home / group_covers / group_cover RPC`. 화면은 `/world.html?tab=group` 하나로 통합. `/groups/`와 옛 standalone 주소는 그룹·초대·추천인 정보를 보존해 통합 화면으로 이동 |
| 팬페이지 (리센느·아이돌) | `features/fanpages/` | `정적 공식 출처 링크` |
| 별천지 빈방 (2026-11-10 운영 종료) | `byeolcheonji/`, `star/` 종료 안내 화면 | `byeolcheonji` 서버·기록은 보관, 정기 작업은 중단 |
| 통합 게임 순위 화면 | `features/arcade/monthly-ranking.html`, `.css`, `.js` | 전체 게임 1위·게임별 TOP10·내 순위·지난 월 기록을 한 화면에서 선택. 월 경계는 한국시간 오전 1시. 지난 모든 월은 원래 `archives.winners`를 사용하며 임의 운영자 표시나 지급자 대체 없음. 지급 여부는 순위표에 표시하지 않음. 보상도 같은 월간 보관 결과를 기준으로 선정. 11월 지급 정정은 비공개 감사표에 원본과 함께 보존. 옛 `all-rankings.html`은 게임·월 선택을 보존하는 이동용 페이지 |
| 공개 조직도 | `features/organization/` (`index.html`, `page.js`, `chart.js`, `style.css`, `organization.json`) | 파장 설정 → 도움말에서 로그인 없이 보는 AI 업무 조직. 아지트·공원 일반 메뉴에서는 제외. 공개 JSON에는 이름·등급·일반 역할·조직 구조만 포함하며 내부 점검·평가·실적·자동화 자료는 제외 |
| 운영본부 내부 조직도 | `admin/operations.html`, `operations.js` 및 `features/organization/chart.js`, `style.css` | 관리자 전용 `admin_organization_read` RPC와 `admin_organization_documents`의 RLS 유지. AI 배정 기능 없이 운영본부 조직과 담당 업무를 관리자 화면에서 조회 |
| 공통 게임 입장·결과 순위 링크 | `shared/games/game-results.js`, `.css` | 게임별 최고 기록은 기존 RPC 유지 |
| 회원 정지·영구정지 | `admin/` | `admin-ban` |
| 계정 복구 | `shared/auth/` | `member-recovery` |
| 오류 신고 | `shared/diagnostics/` | `feedback-codex` |
| 운세·리듬 구매내역 관리 | `admin/fortune-purchases.js`, `.css` | 관리자 전용 `admin_fortune_purchases`로 바이오리듬·타로·사주의 실제 결제 항목·사용 쭈 조회 |
| 운세·리듬 방문 집계 | `shared/analytics/site-usage.js`, `admin/visitors.js` | 실제 페이지 진입 시 `record_site_usage`, 관리자 `admin_site_usage_stats`의 `fortune_visits` 30일 합계를 ‘많이 선택한 기능’ 그래프에 함께 표시. 바이오리듬 집계 시작일을 별도 보존 |

## 유지하는 경계

- `world.html`은 아지트 진입점이며, 기존 장기·체스·당구 등의 통합 초기화 코드도 포함합니다. 공유 상태가 있는 이 코드는 경로 정리만으로 임의 분해하지 않습니다. 독립 파일은 모두 게임별 폴더로 모았습니다.
- 기존 공개 HTML 주소와 회원·게임 기록·업로드 파일의 위치는 유지합니다. CSS·JS 참조와 테스트·워크플로 경로는 새 위치를 사용합니다.
- `supabase/migrations/`는 이력을 재실행할 수 있도록 파일명과 순서를 유지합니다.
- 서버 함수는 Supabase 배포 규칙에 맞게 함수명별 폴더를 유지합니다. 서로 다른 게임의 권한이나 서버 상태를 합치지 않습니다.
- 막고의 `engine-v*.mjs`, `verify-v*.mjs`는 진행 중이던 이전 게임 정산에 사용하므로 보존합니다.
- 운영에만 있던 `matgo-release-transfer`의 현재 소스를 복원했습니다. 이전 작업 완료 후 410을 반환하는 비활성 응답이며 재가동하지 않습니다.

## 검사

`node scripts/check-source-layout.mjs`는 이전 경로 잔존, 새 소스 누락, 최상위 코드 재혼입, 로컬 리소스 연결, 운영 함수 17개의 소스 누락을 검사합니다. 이동 대응표는 `docs/source-layout.json`에 있습니다.

## 2026-11-08 월간 순위 추가 원칙

- 매월 1일 **오전 1시(한국시간)**에 새로 시작하는 기존 집계·아카이브를 그대로 사용합니다. 일정이나 게임 점수 원본을 삭제하지 않습니다.
- `features/arcade/`의 독립 화면이 게임별 상위 10명과 10위 밖 이용자 본인 기록을 한 번의 RPC로 읽습니다. 게임별 UI에는 이 화면으로 가는 링크만 두어 집계 로직 충돌을 막습니다.
- 10위 밖 이용자가 없으면 추가 정렬을 하지 않습니다. 자기 기록이 있는 경우에만 앞선 사람 수를 계산합니다.
- Supabase의 보호된 내부 원본 테이블과 사용 중인 게임·계정·게시판 기능은 검증 없이 삭제하지 않습니다. 비활성 소스 후보는 테스트·운영 참조가 없는 것을 확인한 뒤 별도 작업으로 정리합니다.


## 공원 짧은 영상

- 작성·피드·재생: `note/preview.js`, `note/card-video.js`, `note/card-video-worker.js`, `note/card-video-upload.js`
- 검증·비공개 저장소: `supabase/functions/park-video/`, 공원 영상 마이그레이션
- 영상 라이브러리: `note/vendor/package-lock.json`과 `note/vendor/build.mjs`로 고정 버전을 빌드합니다. 생성 모듈은 Git에 넣지 않고 Pages·검증 워크플로에서 만들며, `note/vendor/manifest.json`의 크기·해시로 확인합니다.
