# 개미 사냥 — 다음 작업 진단

작성: 2026-12-15 KST · 상태: **대기(코드 진단만 완료, 구현·배포 전)**

기준은 재조회한 main `9d9de8fbc4e138ce1e5b49f6c68dafe5cb6633fc`(#2058)다. 부모 `3078e69`와 비교해 개미 전용 파일·공용 기록 큐는 변경되지 않았고, `world.html` 변경도 윷 경로/캐시뿐임을 확인했다. 루트 `AGENTS.md` 적용, 개미·ops 하위 별도 지침 없음. 아래 짧은 경로는 `games/ant-hunter/` 기준이다.

## 핵심 재미와 현재 구현

**사냥 위치를 옮겨 자동 공격을 집중하고, 도구·조수를 키워 보스를 물리치며 다음 시즌을 여는 성장의 재미.** 1인용이며 시즌 1~4와 기존 강화·저장 구조를 유지한다.

| 항목 | 코드에서 확인한 상태·근거 |
| --- | --- |
| 렌더링 | iframe 안 Canvas 2D. PNG 몸통에 절차적 다리 동작을 합쳐 6프레임을 미리 만들고, 시즌 바닥을 캐시한다(`src/art.mjs` `loadArt/buildFrames/buildFloor`). `src/main.mjs` `resize/frame/render`는 DPR 최대 2, rAF, HUD 약 10Hz. `frameMs`는 작업 시간 평균이며 실제 FPS·입력 지연 측정값은 없다. |
| 터치 | `src/main.mjs` `pointerPos/bindInput`: 좌표 보정, 터치 62px·펜 46px 위 조준, pointer capture, 누른 뒤 자동 공격 유지. `style.css` 캔버스 `touch-action:none`. 현재 상태는 pointerId별 구분 없이 `pointerDown` 하나로 관리한다. |
| 효과·화면 | `src/fx.mjs`에 타격 입자·콤보·충격파·화면 흔들림·섬광, `src/main.mjs` `drainEvents/render`가 소리·진동과 연결한다. `style.css`에는 그라데이션과 장식 그림자가 남아 있어 이번 화면 원칙에 미달한다. |
| 음소거·저장 | `src/audio.mjs` `createAudio/play/apply/startBgm/stopBgm`의 Web Audio 합성음. `src/main.mjs` `renderSheet`에서 음악·효과음·진동을 각각 끈다. `src/storage.mjs` `sanitize/saveProfile`이 계정별 localStorage에 설정과 성장을 저장한다. |
| 동작 줄이기 | `style.css`의 OS 설정 대응은 CSS animation/transition만 줄인다. Canvas 흔들림·섬광에는 연결되지 않았고 게임 내 설정·저장 필드도 없다(`src/main.mjs` `render/renderSheet`, `src/storage.mjs` `sanitize`). |
| 기록·순위 | 한 판 포인트를 `endRun → submitRun → world-ant-game.js record → world.html worldArcadeRound → shared/games/arcade-round-queue.js → submit_arcade_round`로 전송한다. 큐는 roundId별 보관·재전송을 제공한다. 조회는 `requestLadder → ranking → worldMonthlyRanking → community_game_monthly_ranking('ant')`; iframe은 상위 10개를 받고 입구에 상위 3개를 표시한다. |

## 우선 개선 후보 — 최대 3개

1. **공격·성장 속도의 프레임 의존성(높음).** `src/main.mjs` `frame`은 가변 dt를 전달한다. `src/world.mjs` `update/stepHelper`는 공격 후 cooldown을 새 값으로 덮어 남은 시간을 버린다. `README.md`도 dt=0.1 시뮬레이션과 60fps에서 보스 결과가 다름을 기록한다. 고정 시간 단위나 잔여시간 보존 방식 검토가 우선이며, 기존 난이도·확률을 몰래 바꾸지 않도록 호환 기준부터 정해야 한다. 실제 기기별 차이는 **미재현·미측정**이다.

2. **순위 저장 결과와 화면의 불일치(높음).** `submitRun/settleSubmit`은 12초 초과·첫 실패 때 pending을 버리고 재시도 안내만 한다. 등록 재시도 버튼은 없고 입구 버튼은 조회만 재시도한다. 브리지 `record`는 최초 Promise를 캐시하고, `world.html`의 개미 콜백은 큐의 `onSettled`를 연결하지 않는다. 공용 큐가 나중에 성공해도 결과 화면이 실패 안내에 머물 수 있다. 같은 roundId를 유지한 보관 중/완료 표시와 늦은 완료 전달을 검토한다. **기록 유실·중복 지급 발생으로 단정하지 않는다.**

3. **Canvas 연출에 동작 줄이기 연결(요구사항 누락).** `src/fx.mjs` `onBossDown`은 shake=22·flash=1을 설정하고 `src/main.mjs` `render`는 설정과 무관하게 적용한다. OS 설정 및 저장 가능한 게임 설정을 Canvas까지 연결하고, 저효과에서도 타격·승패 정보가 남게 설계한다. 규칙·피해량과 시각 효과는 분리한다.

실행 범위: 개미 소스·커밋 차이 읽기 및 이 문서 작성만. 개미 게임 코드·카탈로그·버전 변경, 테스트 실행, 브라우저 플레이, Android 검증, 배포는 하지 않았다. 실제 로딩·60fps·터치·통신 복구·한 판 전체는 **미검증**이며 AAA 완료로 처리하지 않는다. 후속 실행에서 윷놀이 1.24.0은 PR #2059로 웹 배포했지만 실회원·Android 검증은 남았다. 이 문서는 다음 개미 작업을 위한 진단 자료로만 사용한다.
