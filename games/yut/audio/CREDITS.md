# 윷놀이 효과음 출처

## 나무 타격음과 구르는 소리

`wood-ball-impact-clean.wav`와 `wood-ball-roll-clean.wav`는 삭제되었던 룰렛 게임의 편집 원본을 바이트 변경 없이 복구한 파일이다. 윷놀이가 자체 경로에서 읽도록 옮겼으며, 녹음·편집·재생 구간은 바꾸지 않았다.

- 제작자: **KaleidacousticsAudio**
- 녹음명: **Marbles_Rolling on wooden floor 2.wav**
- 원본: https://freesound.org/people/KaleidacousticsAudio/sounds/629002/
- 이용 조건: **CC0 1.0 Universal** — https://creativecommons.org/publicdomain/zero/1.0/
- 녹음 내용: 나무 바닥에서 구슬이 구르고 벽에 부딪히는 소리. Zoom H5로 X/Y 스테레오 녹음.
- 기존 다운로드 날짜: 2026-10-30.

두 파일은 44.1 kHz, 모노, 16-bit PCM WAV다. 기존 편집에서 DC를 제거하고 80 Hz 고역 통과·3.8 kHz 저역 통과 처리를 했다. 타격음은 원본 15.020–15.210초 구간에 2 ms 시작·20 ms 끝 페이드를 적용한 0.19초 파일이다. 구르는 소리는 원본 29.50–32.20초 구간을 80 ms 코사인 교차 페이드로 연결한 2.62초 파일이다.

복구 기준 커밋: `e0f96772270e5b3c3f7fc6bd7ed93c7a190507f5`의 `games/roulette/audio/`. 당시 출처 기록은 같은 폴더의 `CREDITS.md`에 있다.

| 파일 | 검증한 원본 Git blob SHA-1 |
| --- | --- |
| `wood-ball-impact-clean.wav` | `cdd312c77a6e1386bf18a728565d28bd3e80c45c` |
| `wood-ball-roll-clean.wav` | `15883319aa2c6a0bb1a3389b8ebdf4ebd53446f5` |
| 원래 `CREDITS.md` | `45e39997eb197b0a588744bc31b30a81c177bfad` |

## 기존 착지·특수 동작 소리

`/games/drinking/audio/table-foley-v1.wav`의 짧은 구간을 계속 사용한다. 출처는 해당 폴더의 `README.md`에 보존되어 있다. 카드·칩, 유리·나무, 금속의 원본은 Kenney의 [Casino Audio](https://kenney.nl/assets/casino-audio), [Impact Sounds](https://kenney.nl/assets/impact-sounds), [RPG Audio](https://kenney.nl/assets/rpg-audio)이며 모두 CC0다.

## 박수

`bonus-applause.mp3`은 [Versilian Community Sample Library](https://github.com/sgossner/VCSL)의 Hand claps 녹음을 사용한다. 이용 조건은 CC0다.
