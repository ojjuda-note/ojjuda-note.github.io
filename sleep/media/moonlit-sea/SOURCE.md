# moonlit-sea · 달빛 밤바다 — 출처와 가공 기록

## 결과 파일
| 파일 | 규격 | 길이 | 용량 |
|---|---|---|---|
| `video.mp4` | MP4 · H.264 High@L4.1 · yuv420p(bt709/tv) · 1920×1080 · 25 fps · 무음 1트랙 · faststart | 124.320초 (3108프레임) | 61,524,075 B (58.7 MiB) · 3.96 Mbps |
| `audio.m4a` | M4A · AAC-LC · 48 kHz 스테레오 · 256 kbps · faststart | 157.000초 | 5,058,880 B (4.82 MiB) |

## 원본 영상 (실사 고정 컷)
- 제목: **Serene Moonlit Ocean Waves at Night** — "Relaxing moon reflections on ocean waves, calming nighttime scene."
- 작성자: **Melike** (Pexels)
- 페이지: https://www.pexels.com/video/serene-moonlit-ocean-waves-at-night-39293076/
- 내려받은 파일: https://videos.pexels.com/video-files/39293076/16719990_1920_1080_25fps.mp4
  (1920×1080 · 25 fps · 270프레임 · 10.88초 · H.264 High · yuvj420p 전체범위 · 34.4 MB)
- 라이선스: **Pexels License** — 무료 상업·비상업 이용 가능, 출처 표기 의무 없음, 개작 허용. 금지: 원본 그대로 재판매, 스톡·배경지 플랫폼 재배포, 제품 보증 암시, 상표 사용. (https://www.pexels.com/license/, 2026-12-21 확인)
- 내용: 밤 바다 수면에 달빛이 반짝이는 띠를 이루며 파도결이 계속 흐르는 장면. **카메라 고정** — 10.5초 동안 수면 밝은 띠의 위치·기하가 그대로(그리드 대조, 배경 이동·확대 없음). 원본 자체에 물결·반짝임의 실제 움직임이 강하게 있음(프레임 차이 평균 12/255).
- 후보 비교에서 제외한 원본들: Pexels 12178173(달은 있으나 파도 움직임 미미), 39104549(거의 검정으로 너무 어두움), 9342081(수면 대비 낮아 파도 안 보임), 29125229·9342283(황혼의 밝은 하늘), 12310913(사람 등장), 4940651(모래사장·차량 자국, 줌 있음), 32864351(수면 근접 추상 컷으로 달빛 띠가 없음).

## 원본 음원 (실녹음)
- 제목: **Wave on the beach in Thailand, at 20 meters form the water, during the night** (Sound Ref: TH-181019T03, Klong Muang Beach)
- 작성자: **felix.blume** (Freesound #510236)
- 페이지: https://freesound.org/people/felix.blume/sounds/510236/
- 라이선스: **CC0 1.0 Universal (Public Domain Dedication)** — https://creativecommons.org/publicdomain/zero/1.0/ — 출처 표기 없이 상업·비상업 자유 이용·개작 가능 (2026-12-21 확인)
- 내려받은 파일: Freesound 공개 HQ 미리보기 `https://cdn.freesound.org/previews/510/510236_1661766-hq.mp3` (48 kHz 스테레오 · 약 184 kbps · 180.22초). 원본은 ORTF 슈어(Schoeps CCM4x2) + Sound Devices 633, 96 kHz 24비트 무손실이며 Freesound 로그인 후 내려받는 파일임을 기록.
- 내용: 밤 해변, 물가에서 20 m 떨어진 곳에서 녹음한 실제 파도 소리. 약 6–8초 주기로 밀려왔다 빠지는 너울의 파형이 뚜렷하고(레벨 −21 ~ −38 dBFS), 좌우 상관도 0.23의 넓은 스테레오, 120 Hz–2 kHz 중심의 부드러운 파도 소리.

## 가공 내역
### 영상
1. 원본은 전체범위(yuvj420p)이므로 `scale=1920:1080:in_range=full:out_range=limited:flags=lanczos`로 스튜디오 범위 yuv420p로 정확히 변환.
2. **1.92초(48프레임) 크로스페이드 심리스 루프**: 마지막 48프레임(222–269)을 처음 48프레임(0–47)에 `xfade=transition=fade`로 겹쳐 `cross`(48프레임) + 본체(48–221, 174프레임)로 1주기 P=222프레임(8.88초)을 만든 뒤 14회 반복 → 3108프레임(124.320초). 루프 이음새 프레임 차이 12.52/255로 연속 구간(10.8–12.2)과 같은 수준.
   - 3108프레임 인코딩은 셸 CPU 시간 제한(프로세스당 300초)을 넘지 않도록 7주기(1554프레임)를 2-pass로 인코딩한 뒤 같은 스트림을 `-c copy`로 2번 이어 붙여 14주기(3108프레임)로 만들고 `+faststart` 리먹스함. 연결 지점(1553→1554)은 정확한 주기 경계다.
3. **자연 색감 재가공(2026-12-21 오전)**: 이전 2700 K 색온도·딥 블랙 `curves` 색보정을 완전히 제거하고, 원본의 은빛 달빛 물결을 살려 `eq=gamma=1.25:saturation=1.15`로 어두운 수면의 디테일만 부드럽게 올렸다. 인위적인 색조 이동이나 암부 압축이 없고, 웜 앰버 색보정은 재생 30~60분에 플레이어 오버레이(`warmth(t)`, `MAX_WARM_ALPHA = 0.16`)로 서서히 들어간다. 시작 화면 밝기 `START_BRIGHTNESS = 0.95`.
4. **인코딩**: libx264 2-pass, preset medium, High@L4.1, yuv420p, bt709/tv, 3.96 Mbps(상한 8.5 Mbps, 버퍼 13 Mb), GOP 50, `-an`(무음 1트랙), `-movflags +faststart`. 61,524,075 B(58.7 MiB)로 GitHub 푸시 크기 제한(약 64 MiB) 안에 든다.
5. **검수**: 1%, 50%, 99% 위치와 루프(222프레임)·연결(1554프레임) 이음새 전후 프레임을 추출해 눈으로 확인했다. 자연스러운 은빛 달빛 반짝임과 물결 움직임이 유지되고 블록 노이즈가 없다. 압축 후 인접 프레임 차이 평균(160×90)은 이음새 8.11/255·연결 9.47/255로 연속 구간(7.9–9.2)과 같은 수준이다. `node --test tests/sleep-media.test.mjs` 통과.

### 음원
1. 원본에서 0.0초–160.0초(160.0초) 구간 사용. 서브소닉 제거용 `highpass=f=30:poles=2`만 적용.
2. **라우드니스 맞춤**: 구간 통합 라우드니스 −22.7 LUFS, 피크 −3.3 dBFS → +0.7 dB 선형 게인 → −22.0 LUFS, 피크 −2.6 dBFS.
3. **3.0초 등파워 크로스페이드 루프**: 마지막 3초(테일)를 페이드아웃(cos)하면서 처음 3초(헤드)를 페이드인(sin)해 겹치고 본체(3초–157초)를 이어 157.0초 완성. 이음새 샘플 점프 0.0118(일반 샘플 점프 99백분위 0.041)로 클릭·팝 없음. AAC 디코딩 후 이음새 점프 0.062는 파도 소리의 일반 샘플 점프 분포(99.99백분위 0.053, 최대 0.111) 안쪽이며 파형이 부드럽게 이어짐(이음매 앞뒤 20 ms RMS −32.3 / −32.5 dB).
4. **6 kHz 위 부드러운 고주파 롤오프**: `lowpass=f=6000:poles=2,highshelf=f=5000:g=-6:t=q:w=0.7`. 최종 스펙트럼에서 6 kHz 이상 에너지 약 0.1%.
5. **인코딩**: AAC-LC, 48 kHz 스테레오, 256 kbps, `-movflags +faststart`. 최종 실측 −22.3 LUFS, 피크 −2.9 dBFS.

## 확인 날짜
원본 페이지·라이선스 확인 및 가공·검수: 2026-12-21 (Asia/Seoul)
