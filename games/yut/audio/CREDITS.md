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

## 이전 착지·특수 동작 소리

이전 버전은 `/games/drinking/audio/table-foley-v1.wav`의 짧은 구간을 사용했다. 아래 전용 효과음을 적용하면서 윷놀이에서는 이 공용 음원을 더 이상 요청하지 않는다. 원본 파일과 해당 폴더의 `README.md` 출처 기록은 변경하지 않았다. 카드·칩, 유리·나무, 금속의 원본은 Kenney의 [Casino Audio](https://kenney.nl/assets/casino-audio), [Impact Sounds](https://kenney.nl/assets/impact-sounds), [RPG Audio](https://kenney.nl/assets/rpg-audio)이며 모두 CC0다.

## 전용 동작 효과음 — presentation-v2, 2026-12-15

아래 여섯 파일은 **새 현장 녹음 없이**, 위의 CC0 목재 바닥 녹음 두 파일을 재편집하고 이 저장소를 위해 직접 만든 절차적 합성을 더한 효과음이다. 원본 두 파일은 바이트 변경 없이 보존한다. 외부 음원 모델·유료 API·추가 음악 또는 음성 샘플은 사용하지 않았다. 원본 제작자의 Freesound 페이지에서도 CC0 표시를 다시 확인했다.

- 착지: 실제 타격음의 짧은 재생 구간과 빠르게 감쇠하는 목재 공명.
- 잡기: 두 번의 목재 접촉과 짧은 필터 잡음 바람.
- 업기: 높이가 다른 두 접촉을 맞물리게 배치한 밝은 목재 소리.
- 귀환: 점점 낮고 약해지는 타격·구름·바람. 한 칸 뒤로 가기는 이 음원을 조금 빠르고 작게 재생한다.
- 골인: 짧은 목재 착지 뒤에 D–E–G–A–B–D로 직접 배열한 오음계 현악 질감. 잡음으로 한 번 자극한 줄의 감쇠를 Karplus–Strong 방식으로 합성했다. 실제 가야금 연주 녹음이나 특정 전통 악기의 복원 음원은 아니다.
- 던지기: 기존 목재 타격에 짧은 바람을 더한 손에서 놓는 소리. 각 윷의 실제 착지·튀김 시점에는 보존된 원본 목재 타격음을 계속 쓴다.

재제작 스크립트: `scripts/generate-yut-presentation-audio.py` — Python 3, NumPy, SciPy. 고정 난수 시드를 사용하며 네트워크 접근 없이 저장소의 원본 두 파일에서 생성한다. 원본 Git blob SHA-1을 먼저 검증한다. 선택 인수 `--evidence-dir`는 게임 폴더 밖에 여섯 효과음을 0.5초 간격으로 모은 시청용 WAV와 측정 JSON을 만든다.

모두 **32 kHz·모노·16-bit PCM WAV**이며 여섯 파일의 합은 **175,624 bytes (171.51 KiB)**다. 아래 수치는 양자화된 배포 파일 자체의 측정값이다. 런타임에서는 추가로 음량을 낮추고 시작·종료 페이드를 적용한다.

| 파일 | 길이 | 용량(bytes) | Peak(dBFS) | RMS(dBFS) |
| --- | ---: | ---: | ---: | ---: |
| `presentation-v2-step.wav` | 0.18초 | 11,564 | -7.00 | -26.06 |
| `presentation-v2-capture.wav` | 0.33초 | 21,164 | -5.50 | -25.47 |
| `presentation-v2-carry.wav` | 0.32초 | 20,524 | -6.50 | -25.81 |
| `presentation-v2-return.wav` | 0.46초 | 29,484 | -7.50 | -27.30 |
| `presentation-v2-finish.wav` | 1.22초 | 78,124 | -8.00 | -24.30 |
| `presentation-v2-throw.wav` | 0.23초 | 14,764 | -8.00 | -26.68 |

전체 파일의 클리핑 샘플은 0개이고 시작·끝 샘플은 0이다. 반복 재생 루프는 사용하지 않는다. 실제 윷 물리 계획 48개를 사용한 오프라인 선형 믹스 추정의 최대 peak는 0.3793 (-8.42 dBFS)였다. 이 수치는 파일·스케줄 검사이며 휴대전화 스피커의 청음·출력 지연·실기기 음압 측정을 대신하지 않는다.

## 박수

`bonus-applause.mp3`은 [Versilian Community Sample Library](https://github.com/sgossner/VCSL)의 Hand claps 녹음을 사용한다. 이용 조건은 CC0다.
