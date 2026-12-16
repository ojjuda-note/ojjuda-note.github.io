# 오쭈다 오락실 순차 업그레이드 작업대장

## 기준과 확인 범위

- 기준일: 2026-12-15, 한국 시간.
- 기준 소스: `main` 커밋 `9d9de8fbc4e138ce1e5b49f6c68dafe5cb6633fc`.
- 실제 비회원 오락실 화면과 코드 등록값을 대조한 결과: **메인 메뉴 25개**. 파티게임은 한 메뉴 안에 로컬 16개, 온라인 15개 하위 게임을 갖는다.
- 이 목록은 코드와 메뉴의 인벤토리다. 모든 게임의 한 판 완료, 실회원 멀티, 기록 저장, Android 실기기 성능을 검증한 결과가 아니다.
- **현재 AAA 품질 완료로 판정한 게임은 없다.** 목표는 게임마다 조작감·아트·연출·재미·성능의 근거 있는 개선이며, 아래의 기존 버전·기능 수를 완료율로 사용하지 않는다.
- 이용량·재방문·유료 전환 지표는 이번 조사에서 조회하지 않았다. 아래 순서는 사용자 지시, 과거 재현 문제, 검수 의존성으로 정한 작업 순서이며 인기순이 아니다.
- 게임·오락실 경로에 별도 `AGENTS.md`는 없고 루트 `AGENTS.md`가 적용된다. `docs/source-map.md`, `docs/source-layout.json`의 경로 체계를 유지한다.

작업 중 추가된 [PR #2058](https://github.com/ojjuda-note/ojjuda-note.github.io/pull/2058)의 항아리 2.2초 연출·소리·화면 복귀 처리를 현재 작업에 통합했다. 이번 변경과 검증의 상세는 `ops/arcade-yut-upgrade-20261215.md`를 기준으로 이어간다.

후속 배포 지시에 따라 [PR #2059](https://github.com/ojjuda-note/ojjuda-note.github.io/pull/2059), 커밋 `f89bdcf9ac9c6784110399412ec57d978ac7330c`를 운영에 반영했다. [Pages 49563649058](https://github.com/ojjuda-note/ojjuda-note.github.io/actions/runs/49563649058) 성공 및 윷놀이 `1.24.0` 공개 파일·실제 비회원 한 판의 승패를 확인했다. 웹 배포 완료와 AAA 완료 조건은 구분한다.

## 현재 상태와 다음 행동

| 대상 | 상태 | 확인된 내용 | 남은 완료 조건 |
| --- | --- | --- | --- |
| 막고 | 기존 복구 반영 / 이번 실행 검수 | [PR #2053](https://github.com/ojjuda-note/ojjuda-note.github.io/pull/2053)이 2026-12-15에 병합됨. 서버 이용 자격이 확인된 회원의 앱 멀티 진입·대전방 표시를 복구한 코드가 기준 main에 존재한다. | 이번 실행에서 허용 회원의 독립 실세션 두 개로 입장·진행·정산·재접속을 재검증해야 한다. 비회원 연습 화면만으로 멀티 누락을 판정하지 않는다. |
| 윷놀이 | 검수 | 1.24.3 금빛 기둥·접지 음영·작은 행동 표시 웹 배포 및 실제 입구 확인 완료. 1.25.0 태극기 판·대한/민국/만세/아자 이름·업기 2→3/3→4 수정도 웹 배포했고 공개 입구와 원화 로딩을 확인했다. 항아리 좌우 추첨 검수도 통과했다. 추가 보고된 컴퓨터 꽝 선택은 1.25.1로 수정·웹 배포했고 실제 입구의 새 revision을 확인했다. 규칙 62개·브라우저 28상황이 통과했다. 상세 기록: `ops/arcade-yut-carry-20261216.md`, `ops/arcade-yut-ai-20261216.md`. | 실제 회원 두 세션·Android·운영 회원 저장/정산·재경기는 미검증이다. 비회원은 기존 한 판 종료 후 로그인 정책을 유지한다. |
| 포토땅따먹기 | 검수 | 1.12.1 사진·회원 진입 복구. 기본 40장과 운영 등록 11개의 현재 존재를 확인했고 인증·Play·로컬 브라우저 회귀 검사를 통과했다. 상세: `ops/arcade-photo-recovery-20261216.md`. | 운영 회원 실제 이미지 로딩·기록 저장·Android 앱은 미검증. |
| 나머지 22개 메뉴 | 대기 | 목록·모드·기록 기준을 코드로 분류했다. | 아래 순서로 한 게임씩 진단부터 배포 확인까지 수행한다. |

### 막고의 진입 상태를 구분할 것

`worldArcadeAdultMarkup()`은 `D.online && D.user?.id && OjjudaMatgoAccess.visible() === true`이면 `worldMatgoButton()`의 **1~2명** 진입을 제공한다. 그 밖에는 `/games/makgo-practice.html`의 **1명 연습**을 제공한다. 대전방의 막고 선택지도 이용 자격에 따라 달라진다. 비회원, 로그인 직후 확인 중, 허용 회원, 자격 없는 회원, 계정 변경, 앱 복귀를 따로 검수한다. 기존 로그인·생년월일·서버 이용 자격 확인을 제거하지 않는다. [S1, S2, S5]

## 메인 메뉴 25개

인원은 **실제 사람 수**다. 컴퓨터 자리는 제외한다. 아래 모드·하위 기능과 순위 기준은 코드 확인이며, 실제 성공 여부는 별도 검증 대상이다.

| 번호 | 화면 이름 / key | 사람 수와 모드 | 확인한 하위 모드·기록 기준 | 주요 소스·진입 |
| --- | --- | --- | --- | --- |
| 1 | 개미 사냥 / `ant` | 1명, 싱글 | 4개 시즌·21단계 도구. 월간 한 판 최고 포인트. | `games/ant-hunter/world-ant-game.js` → `games/ant-hunter/index.html`, `src/main.mjs` |
| 2 | 원카드 / `onecard` | 1~5명, 컴퓨터·온라인 | 항상 5자리이며 빈자리는 컴퓨터. 로그인한 컴퓨터·온라인 대전의 월 최고 연승. | `games/onecard/index.html`, `app.mjs`, `online.mjs` |
| 3 | 윷놀이 / `yut` | 1~8명, 컴퓨터·같은 기기·온라인 | 개인전·2대2, 단판·3판 2선승, 캐릭터 24종·게임판 7종(태극기 포함). 3판 2선승은 2인 또는 2대2. 월간 연승과 팀 수 조건. | `games/yut/play.mjs`, `rules.mjs`, `room.mjs`, `lobby.mjs` |
| 4 | 차차 러시! / `chacha_rush` | 메뉴 표시 1명 | 월간 점수 항목은 등록되어 있다. 외부 게임의 현재 모드·점수 전송 성공은 미검증. | 카드의 외부 `chacharush-arcade-2611.mj830417686850.chatgpt.site` 주소. `games/chacha-rush/index.html`은 안내 페이지. |
| 5 | 솔리테어 / `solitaire` | 1명, 싱글 | 초보 1장·보통 3장. 난이도 우선, 같은 난이도에서 완료 시간. | `games/solitaire/index.html`, `app.js`, `rules.js`, `world-solitaire-game.js` |
| 6 | 바람의 궁수 / `archery` | 1명, 싱글 | 단계·장비·이벤트 사격. 통과 단계 → 최고 점수 → 달성 시각. 이벤트 사격 기록 제외. | `games/forest-archer/index.html`, `game.mjs`, `world-archery-game.js` |
| 7 | 사천성 / `sacheonseong` | 1명, 싱글 | 200단계. 최고 완료 단계 우선, 같은 단계는 완료 시간. | `games/sacheonseong/app.js`, `engine.js`, `ranking.js`, `world-sacheonseong-game.js` |
| 8 | 지뢰찾기 / `mines` | 1명, 싱글 | 입문·초보·기본·하급·중급·고급·천재·외계인·커스텀. 기본 8개만 월간 순위, 커스텀은 기기 개인 기록. | `games/mines/index.html`, `entry.js`, `rules.js`, `world-mines-game.js` |
| 9 | 샛별키우기 / `saetbyeol` | 1명, 싱글 | 진화·강화·기억 수집. 월 최고 성장 점수. | `games/saetbyeol/world-saetbyeol-game.js` |
| 10 | 두더지 잡기 / `mole` | 1명, 싱글 | 3×3·4×4·5×5·6×6, 친구 기록 도전. 큰 판 우선 → 같은 판 최고 점수. | `games/mole/mole-game.js`, `ranking.js`, `world.html` 진입 |
| 11 | 쭈달리기 / `runner` | 1명, 싱글 | 친구 점수를 목표로 하는 비동기 도전 포함. 월간 최고 점수. 친구 도전을 실시간 멀티로 세지 않는다. | `games/runner/runner-game.js`, `world.html`의 `runnerTarget` |
| 12 | 탑 쌓기 / `stacker` | 1명, 싱글 | 월간 최고 층수. 주간 대회는 해당 운영 연결을 별도 검수한다. | `world.html`의 게임 구현, `games/stacker/index.html` 안내 |
| 13 | 벽돌깨기 / `breakout` | 1명, 싱글 | 단계 진행·친구 단계 도전·개인 이어하기. 월간 최고 점수. | `games/breakout/breakout-game.js`, `world.html` |
| 14 | 틀린그림찾기 / `spot` | 1명, 싱글 | 그림별 6개 또는 10개 찾기. 월간 서로 다른 완료 그림 수, 같은 그림 중복 집계 제외. | `games/spot-difference/app.js`, `game-core.js`, `world-spot-game.js` |
| 15 | 나사 풀기 / `screw` | 1명, 싱글 | 박스형 `screw_box`·평면형 `screw_flat`. 박스는 저장 누적 점수의 월간 최댓값, 평면은 월 최고 점수. | `games/screw/screw-loader.js`, `screw3d.js`, `screw-flat.js` |
| 16 | 뱅! / `bang` | 1명 컴퓨터 / 4~7명 온라인 | 컴퓨터 연습·로그인 순위 대전·온라인 대전. 월간 최고 연승과 인원 조건. | `games/bang/app.js`, `online.js`, `world-bang-game.js` |
| 17 | 탱크게임 / `tank` | 1명 컴퓨터 / 2~12명 같은 기기·온라인 | 개인전·두 팀전, 전차 선택. 상대 수 우선 → 같은 상대 수에서 월 최고 연승. 팀전은 상대 팀만 집계. | `games/tank/index.html`, `engine.mjs`, `online.mjs`, `world-tank-game.js` |
| 18 | 마블 / `tour` | 1~8명, 컴퓨터·같은 기기·온라인 | 컴퓨터 포함 2~8자리. 온라인 15·25라운드·무제한 선택. 월간 연승과 참가 인원 조건. | `games/ojjuda-tour/index.html`, `tour-entry.js`, `marble-online.js` |
| 19 | 월드땅따먹기 / `ttang` | 1~2명, 혼자·상대와 | 혼자 하기와 상대 대전의 월 최고 연승. | `games/ttang.html`, `games/ttang/ttang-bridge.js` |
| 20 | 장기 / `janggi` | 1~2명, 컴퓨터·같은 기기·온라인 | 쉬움·보통·어려움·프로·마스터·그랜드마스터, 상마 배치, 복기. 회원 대결·난이도 우선 → 월 최고 연승. | `world.html`, `games/janggi/`의 AI·힌트·복기 모듈 |
| 21 | 체스 / `chess` | 1~2명, 컴퓨터·같은 기기·온라인 | 쉬움·보통·어려움. 회원 대결 → 난이도 → 월 최고 연승. | `world.html`의 체스 엔진·진입·대전 |
| 22 | 당구 / 메뉴 `carom4`, 버전·순위 `billiards` | 1~2명, 컴퓨터·같은 기기·온라인 | 4구·3구(3쿠션)·포켓볼, 3개 난이도. 통합 순위 표시이며 종목별 연승을 더하지 않는다. | `world.html`의 당구 엔진·진입·대전 |
| 23 | 막고 / `matgo` | 비회원 연습 1명 / 이용 자격 확인 회원 1~2명 | 컴퓨터·온라인. 월간 한 판 실제 획득 골드(순이익) 최댓값. 연습과 회원 대전의 기록 경로를 구분한다. | `games/makgo-practice.html`, `games/matgo.html`, `games/matgo-online.html`, `games/matgo/` |
| 24 | 포토땅따먹기 / `photo_ttang` | 1명, 기본 사진 체험·회원 본게임 | 기본 체험과 이용 자격이 필요한 사진을 구분. 본게임은 월간 서로 다른 완료 사진 수. 기본 체험의 순위 반영은 별도 확인. | `photo-ttang.html`, `features/arcade/basic.js`(기존 주소 연결), `games/photo-ttang.html`, `games/photo-ttang/` |
| 25 | 파티게임 / `drinking` | 2~12명, 한 대로·각자 기기로 | 공개 로컬 16개 / 회원 온라인 15개. 공통 월간 순위 카탈로그에는 파티게임 항목이 없다. 라운드 결과와 참가자 저장은 별도 기능. | `features/arcade/party.html`, `games/drinking/local/app.js`, `table-view.js`, `hub.js` |

메뉴 인원 근거는 `features/arcade/library.js`와 각 게임 설정 화면이다. 순위는 `features/arcade/monthly-ranking.js`, `shared/games/world-game-rankings.js`의 등록·설명 기준이다. **등록된 순위가 실제로 정상 저장되는지는 이번 표만으로 확인되지 않는다.** [S1–S4]

### 순위 구조에서 유지할 것

- 월간 순위 등록 key는 25개다. 메인 메뉴 25개와 개수만 같고 구성은 다르다. 파티게임은 제외되고 나사 박스·평면이 각각 들어간다.
- 당구의 메뉴·대전 key는 `carom4 / carom3 / pool8`, 출시 버전·통합 순위 key는 `billiards`다. 나사 출시 버전은 `screw` 하나, 기록은 `screw_box / screw_flat` 두 개다.
- 뱅·마블·윷놀이의 표시 기준에는 2026년 12월과 2027년 1월 이후의 경기 조건 우선순위가 따로 정의돼 있다. 업그레이드 시 점수 체계를 임의로 합치거나 과거 기록을 재해석하지 않는다.
- 현재 순위 화면에는 그룹명 `혼자 하는 플레이 / 함께하는 플레이 / 어른들 플레이`가 남아 있다. 메인 메뉴 정리와 별개이므로 후속 UX 검수에서 기존 사용자 명칭 지시와 대조한다.

## 파티게임 하위 목록

`games/drinking/table-view.js`의 `localGames`는 16개, `games`는 15개다. 온라인 `hub.js`는 왕게임의 최소 인원을 별도로 3명으로 올린다. **온라인 모드를 로컬 폰 돌려 쓰기와 혼동하지 않는다.**

| key | 공개 로컬 이름 | 한 대로 | 온라인 | 전용 구현·보조 경로 |
| --- | --- | --- | --- | --- |
| `croc` | 악어 이빨 | 2~12명 | 2~12명 | `games/croc/` |
| `bottle` | 병 돌리기 | 2~12명 | 2~12명, 이름은 술병 나침반 | `games/bottle/`, `games/party-live/` |
| `bomb` | 시간폭탄 | 2~12명 | 2~12명 | `games/bomb/`, `games/party-live/` |
| `stopwatch` | 감각 스톱워치 | 2~12명 | 2~12명 | `games/stopwatch/`, `games/party-live/` |
| `liar` | 라이어 찾기 | 3~12명 | 3~12명 | `games/liar/` |
| `king` | 왕게임 | 2~12명 | **3~12명** | `games/king/` |
| `truth` | 진실게임 | 2~12명 | 2~12명 | `games/truth/`, `games/party-live/` |
| `initial` | 초성 대결 | 2~12명 | 2~12명 | `games/initial/`, `games/party-live/` |
| `minority` | 소수파 찾기 | 3~12명 | 3~12명 | `games/minority/`, `games/party-vote/` |
| `mission` | 한 명만 다른 미션 | 3~12명 | 3~12명 | `games/mission/`, `games/party-vote/` |
| `fingers` | 손병호 게임 | 2~12명 | 2~12명 | `games/fingers/` |
| `imagevote` | 이미지 게임 | 2~12명 | 2~12명 | `games/imagevote/` |
| `updown` | 업앤다운 | 2~12명 | 2~12명 | `games/updown/` |
| `secretcount` | 시크릿 카운트 | 2~12명 | 2~12명 | `games/secretcount/` |
| `partyroulette` | 러시안 룰렛 | 2~12명 | 2~12명 | `games/partyroulette/` |
| `shapematch` | 모양 맞추기 | 2~12명 | 온라인 카탈로그에 없음 | `games/shapematch/` |

공개 파티 페이지는 순한 질문·미션을 사용한다. 별도 회원 파티 진입에는 기존 이용 자격과 콘텐츠 경계가 있다. 기능 복구를 이유로 이 경계를 통째로 제거하지 않는다. 참가자 이름·순서 저장은 `games/drinking/local/app.js`에서 확인했으며, 온라인 방 개설·입장·종료의 실세션 성공은 미검증이다. [S6]

## 순차 진행 순서

아래 순서는 다음 실행에서 신규 장애·사용자 지시·확인된 이용 지표에 따라 조정할 수 있다. **진행 중인 게임은 완료 조건을 통과하거나 구체적인 차단 이유가 기록되기 전까지 다음 게임으로 넘기지 않는다.**

| 순서 | 대상 | 우선 이유 | 현재 상태 |
| --- | --- | --- | --- |
| 0 | 막고 접근·멀티 확인 | 최근 사용자 누락 보고, #2053의 조건부 복구 확인 | 검수 / 이번 실행 실회원 두 세션 미검증 |
| 1 | 윷놀이 | 사용자가 확정한 아트·항아리·캐릭터·판·승부 방식 | 검수 — 1.24.3 빛기둥 보완 배포 / 1.25.0 태극기 판·업기·팀 이름 웹 배포 / 1.25.1 컴퓨터 꽝 회피 웹 배포 / 운영 두 세션·Android 미검증 |
| 2 | 개미 사냥 | 첫 진입 순위·게임 집중 화면의 기존 불편 확인 | 대기 — 읽기 전용 진단 완료, 별도 진단서 참고 |
| 3 | 탑 쌓기 | 기록·주간 대회 연결과 짧은 조작 루프 | 대기 |
| 4 | 원카드 | 카드 가독성·차례 피드백·컴퓨터/온라인 일관성 | 대기 |
| 5 | 뱅! | 인원·숨은 정보·퇴장/대행·멀티 상태 | 대기 |
| 6 | 탱크게임 | 조준·물리·개인/팀·같은 기기/온라인 일관성 | 대기 |
| 7 | 마블 | 긴 경기의 진행·이탈·복귀·자산 상태 | 대기 |
| 8 | 월드땅따먹기 | 조작·충돌 판정·상대 이탈 복구 | 대기 |
| 9 | 당구 | 세 종목의 물리·조준·입력 일관성 | 대기 |
| 10 | 장기 | 판 가독성·여섯 난이도·복기·힌트 | 대기 |
| 11 | 체스 | 기물 선택·가능한 수·종료 판정·재대전 | 대기 |
| 12 | 쭈달리기 | 점프/슬라이드 반응·속도 변화·친구 기록 도전 | 대기 |
| 13 | 벽돌깨기 | 충돌·아이템 피드백·단계 이어하기 | 대기 |
| 14 | 두더지 잡기 | 터치 판정·판 크기·함정·피드백 | 대기 |
| 15 | 나사 풀기 | 두 엔진의 물리·성능·기록 보존 | 대기 |
| 16 | 사천성 | 연결선 가독성·다층 판·난이도·완료 피드백 | 대기 |
| 17 | 솔리테어 | 카드 묶음 이동·터치·난이도별 기록 | 대기 |
| 18 | 지뢰찾기 | 깃발·확대·좁은 화면·커스텀 보존 | 대기 |
| 19 | 틀린그림찾기 | 이미지 품질·확대·오입력·그림별 기록 | 대기 |
| 20 | 바람의 궁수 | 조준·발사·장비·단계별 연출 | 대기 |
| 21 | 샛별키우기 | 성장 피드백·자동 처리·저장 보존 | 대기 |
| 22 | 포토땅따먹기 | 사용자 사진 누락·로그인 오표시 보고로 접근 복구를 우선 수행 | 검수 — 1.12.1 회원 진입·통신 오류 복구, 운영 회원·Android 확인 남음 |
| 23 | 파티게임 하위 16개 | 인원·로컬/온라인 차이·소리·라운드 전환 | 대기; 하위 게임도 하나씩 진행 |
| 24 | 차차 러시! | 외부 실행 소스·배포 연결부터 확인해야 함 | 대기; 외부 소스 접근·수정 경로 미확인 |

막고의 본격적인 아트·조작·연출 고도화는 0번의 접근·실경기 검수가 끝난 뒤 별도 개선 묶음으로 기록한다. 기존 멀티 복구만으로 AAA 고도화 완료라 하지 않는다.

## 실행·승인·배포 경계

- 이번 사용자 지시로 범위 안의 진단·개발·검증·통상 배포를 진행한다. 이미 받은 승인을 반복 요청하지 않는다.
- 기존 기록·승패·보상·계정·쭈를 보존한다. 추가 비용, 되돌릴 수 없는 데이터 삭제, 권한 확대 또는 새로운 정책 결정이 실제로 필요하면 구체적인 변경안과 영향부터 준비한다.
- 기존 자동 개선 작업과 열린 PR을 먼저 대조하며 다른 작업의 변경을 덮어쓰지 않는다. 이 문서를 만들었다는 이유로 새 예약 작업이나 상시 실행이 생기지는 않는다.
- 게임 내부 변경은 게임별 버전과 `game-release.json` 규칙을 적용한다. 오락실 메뉴·순위·로비를 실제 변경하면 `features/arcade/version.json`을 적용한다. 게임 변경만으로 아지트 `version.json`을 올리지 않는다.
- release revision, `shared/games/world-game-assets.js`의 revision, `world.html` 로더의 캐시 키를 맞춘다. 실제 변경된 관련 파일의 캐시도 함께 갱신한다.
- 웹 반영, Android 앱에서의 반영, 앱 패키지 빌드·Play 제출은 서로 다른 상태로 남긴다. 실기기 미검증을 에뮬레이션 결과로 바꾸어 기록하지 않는다.
- 장애가 남거나 필수 검증이 막힌 변경은 완료로 승격하지 않는다. 통과한 변경만 배포하며 해당 커밋만 되돌릴 수 있는 복구 방법을 남긴다.

## 게임별 완료 기록 양식

각 게임의 실제 개선 작업 아래에 다음 항목을 채운다.

1. 기준 커밋·변경 파일·게임 버전·배포 커밋.
2. 핵심 재미 한 문장, 이번 개선 항목, 화면·아트·소리 방향.
3. 세 차례 검수: 재미·사용성 / 그림·모션·소리 / 규칙·성능·멀티·회귀. 발견한 문제와 수정 근거.
4. 시작 → 한 판 → 결과 → 저장 → 재도전 → 나가기의 실행 결과. 멀티는 독립 두 세션 이상과 지연·중복 입력·재접속·정산.
5. 기기·브라우저·네트워크 조건, 변경 전후 로딩·입력·프레임 측정치. 중급 Android 60fps는 목표이며 현재 달성 수치가 아니다.
6. 변경 전후 화면·플레이 영상의 위치, 테스트 결과, 실제 배포 확인 주소.
7. 남은 문제·미검증·차단 이유·재개 조건·다음 작업.

## 근거 파일

- S1: `world.html`의 `_r`, `Df()`, `worldArcadeAdultMarkup()`, 보드·당구 진입 함수. 메인 등록, 기본/허용 회원 분기, 게임 모드.
- S2: `features/arcade/library.js`, `features/arcade/arcade-rooms.js`. 사람 수 표시와 대전방 등록·이용 자격.
- S3: `features/arcade/monthly-ranking.js`, `shared/games/world-game-rankings.js`. 월간 등록 key, 순위 기준·별칭.
- S4: `shared/games/world-game-assets.js`, `docs/source-layout.json`. 버전 key, 실제 로더·소스 경로.
- S5: `games/matgo/matgo-access.js`와 [PR #2053](https://github.com/ojjuda-note/ojjuda-note.github.io/pull/2053). 기존 막고 복구 내용. PR에 적힌 이전 검증 결과와 이번 실행의 검증은 별개다.
- S6: `features/arcade/party.html`, `games/drinking/table-view.js`, `games/drinking/local/app.js`, `games/drinking/hub.js`, `games/drinking/index.html`. 로컬/온라인 목록·인원·저장·진입.
- S7: `games/yut/play.mjs`, `characters.mjs`, `themes.mjs`, `customize.mjs`, `lobby.mjs`. 선택지·보존·대전 설정.
- 개별 게임 행의 세부 모드는 해당 행에 적은 구현 파일·시작 화면 마크업에서 확인했다. 실화면 대조는 이번 실행의 비회원 오락실 메뉴 관찰에 한정한다.
