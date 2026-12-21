# night-048 · 작은 촛불 — 출처와 가공 기록

## 결과 파일
| 파일 | 규격 | 길이 | 용량 |
|---|---|---|---|
| `video.mp4` | MP4 · H.264 High@L5.1 · yuv420p(bt709/tv) · **3840×2160** · 23.976 fps · 무음 1트랙 · faststart | 39.039초 (936프레임, 312프레임 1주기×3) | 60,129,160 B (57.34 MiB) · **12.32 Mbps** |
| `audio.m4a` | M4A · AAC-LC · 48 kHz 스테레오 · 320 kbps급(실측 322.2 kbps) · faststart | 150.000초 | 6,070,941 B (5.79 MiB) |

> 서빙: 4K Pages 직접 서빙 규격(`3840×2160`, High@L5.1, 12~15 Mbps, 30~45초 루프, 64 MiB 이하)으로 `https://ojjuda.kr/sleep/media/night-048/video.mp4?v=4k`·`audio.m4a` 경로에서 배포한다.

## 원본 영상 (실사 고정 컷 · 진짜 4K)
- 제목: **Burning Candle in Darkness** — "A solitary candle flame flickers in the dark, creating a warm and serene atmosphere."
- 작성자: **Florencio Rojas** (Pexels)
- 페이지: https://www.pexels.com/video/burning-candle-in-darkness-12550702/
- 내려받은 원본: https://videos.pexels.com/video-files/12550702/12550702-uhd_3840_2160_24fps.mp4
  (3840×2160 · 23.976 fps(24000/1001) · 456프레임 · 19.028초 · 10,253,443 B · 4.05 Mbps · H.264 High · yuv420p · bt709/tv)
- 라이선스: **Pexels License** — 무료 상업·비상업 이용 가능, 출처 표기 의무 없음, 개작 허용(수정 가능). 금지: 원본 그대로 재판매, 다른 스톡·배경지 플랫폼 재배포, 제품 보증 암시, 상표 사용. (https://www.pexels.com/license/, 2026-12-21 확인)
- 내용: **카메라 고정** — 어둠 속 작은 촛불 하나가 타오른다. 0.4~18.4초 프레임 비교에서 촛불·촛대 위치는 고정이고 불꽃만 일렁인다. 평균 휘도 약 2/255로 검은 배경(OLED에 유리)이며, 화면 대부분을 차지하는 암부 덕에 밤에 눈부시지 않는다. 플리커에 의한 연속 프레임 차이는 1.4~2.3/255.
- Pexels 4K 필터 검색 후보 중 #29324085(알록달록한 여러 향초로 색이 강함), #6213410(멀리 떨어진 작은 초 여러 개 — 화면 대부분이 검정), #7234937(위에서 내려다본 촛농 왁스 클로즈업), #5767251·#7033617(유리잔·흰 초 클로즈업)과 비교해 **혼자 타오르는 작은 촛불**에 가장 맞는 컷을 골랐다.

## 원본 음원 (실녹음 · 손실 없는 CC0 원본 · 2겹 구성)

모든 레이어는 **BigSoundBank**(작성자 Joseph SARDIN, https://bigsoundbank.com)의 손실 없는 원본 파일을 내려받았다. 각 음원 페이지의 라이선스 표기는 `CC0 (public domain): Free and royalty-free`이며, 라이선스 안내 페이지(https://bigsoundbank.com/licenses.html)의 **Creative Commons CC0 1.0 Universal (Public Domain Dedication)** — 상업 이용·개작·재배포 자유, 출처 표기 비의무(권장 문구: `Additional sounds: Joseph SARDIN - BigSoundBank.com`)를 2026-12-21 확인했다. 유상 스톡·유료 API·계정 로그인은 사용하지 않았다.

| 레이어 | 원본 (BigSoundBank ID · 형식) | 사용 구간 | 역할 |
|---|---|---|---|
| 촛불 심지 타닥임 (주인공) | #1278 [Sparkling Candle #1](https://bigsoundbank.com/sparkling-candle-1-s1278.html) — 48 kHz·모노 FLAC, 43.1초 / #1279 [Sparkling Candle #2](https://bigsoundbank.com/sparkling-candle-2-s1279.html) — 48 kHz·모노 FLAC, 40.5초 | 전체(150초 루프) | 작은 촛불 심지가 타며 내는 잔잔한 톡톡·파스스 소리 |
| 고요한 방의 은은한 온기 (보조) | #2856 [Fireplace #4](https://bigsoundbank.com/fireplace-4-s2856.html) — 48 kHz·24-bit·스테레오 FLAC, 79.1초 / #1714 [Wind from inside #1](https://bigsoundbank.com/wind-from-inside-1-s1714.html) — 48 kHz·24-bit·스테레오 FLAC, 112.7초 | 전체(각각 150초 루프) | 520 Hz 이하로 눌러 담은 불길의 낮은 온기와 300 Hz 이하의 조용한 실내 공기 |

## 가공 내역

### 영상
1. **원본 픽셀 그대로(업스케일·크롭·리프레임 없음)**: 원본 19.028초(456프레임)에서 2.002초(48프레임) 크로스페이드 루프 1주기 312프레임(13.013초)을 만들고 3회 반복해 936프레임(39.039초)으로 맞췄다.
2. **색감**: 별도 색보정 필터 없음(검은 배경의 원본 촛불 색감 그대로).
3. **심리스 크로스페이드 루프**: 루프 1주기 P=312프레임, 겹침 D=48프레임(2.002초)을 `xfade=transition=fade`로 겹쳐 만들고, 같은 주기를 `-c copy`로 3회 이어 붙여 936프레임(39.039초)으로 맞췄다.
4. **인코딩**: libx264 2-pass, preset medium(threads 3, `rc-lookahead=10:sync-lookahead=0:bframes=3:ref=2`), **High@L5.1**, yuv420p(bt709/tv), **12.4 Mbps**(실측 12.32 Mbps, 상한 19 Mbps, 버퍼 25 Mb), GOP 52, `-an`(무음 1트랙), `-movflags +faststart`.
5. **검수**: 4K 1:1 크롭(심지·불꽃 경계)에서 블록 노이즈 없이 불꽃 가장자리가 매끄러움을 확인했다. 압축 후 루프 이음새 인접 프레임 차이(160×90) 0.16/255로 연속 구간 평균 0.37(99백분위 1.68) 안이다. 포스터(6.5초 프레임, 1280×720 WebP — 검은 배경 손실을 막기 위해 무손실 WebP 199,518 B)·미리보기(5초 루프, 640×360, 24 fps, 355,135 B)를 새 4K 영상에 맞춰 제작했다. `node --test tests/sleep-media.test.mjs` 통과.

### 음원
1. **2겹 구성**: 작은 촛불 하나의 소리에 맞춰 **① 심지가 타닥거리는 소리(주인공)** 와 **② 고요한 방에 은은히 남는 온기(보조)** 두 겹으로 믹싱했다. `catalog.json`의 `layers`도 2개 항목이다.
2. **레이어별 다듬기(6 kHz 저역통과 없음)**:
   - **촛불 심지(주인공)**: #1278·#1279 `highpass=f=45:poles=2`, 모노 원본을 각각 0.9 ms·0.8 ms Haas 디코릴레이션(g 0.55)으로 좌우 폭을 살렸다. 두 원본은 RMS −28.0 / −29.5 dBFS.
   - **온기(보조)**: #2856 `highpass=f=30,lowpass=f=520,equalizer=f=800:t=q:w=3:g=-2.0`(800 Hz 공진 −2 dB), M/S 측 1.35배, RMS −30.5 dBFS. #1714 `highpass=f=30,lowpass=f=300`, M/S 측 1.4배, RMS −36.5 dBFS.
3. **레벨 설계**: 주인공 −26.2 dBFS RMS(피크 −4.5, 좌우 상관 0.84), 보조 −29.8 dBFS RMS(피크 −5.5, 상관 0.82)로 심지 소리가 +3.6 dB 앞선다. 마지막 믹스에 `highshelf=f=11000:g=1.5`로 공기감만 옅게 보강했다. 6 kHz 이상 롤오프 없음.
4. **심리스 루프**: 각 레이어를 3.0초 등파워(cos/sin) 크로스페이드로 150.000초 루프로 만든 뒤 합쳤다. 리미터 지연이 첫 샘플을 0으로 만드는 콜드 스타트를 막기 위해 믹스를 앞뒤 1초씩 원형으로 이어 붙인 확장 버퍼에서 마스터한 뒤 정렬해 잘랐다.
5. **마스터링**: 목표 −22.1 LUFS, AAC 디코딩 후 ebur128 측정 **−22.3 LUFS**, True Peak **−4.3 dBFS**, 샘플 피크 0.535(−5.4 dBFS), RMS −27.3 dBFS. 클리핑 샘플 0개, DC 오프셋 |3.7e−6|.
6. **인코딩**: AAC-LC, 48 kHz 스테레오, `-b:a 320k`(실측 322.2 kbps), `-movflags +faststart`, 150.000초·6,070,941 B (5.79 MiB).
7. **검증**:
   - 스펙트럼: 6 kHz+ 대역 에너지 −3.5 dB(전체 대비), 16 kHz+ 공기감 −9.1 dB — 6 kHz 롤오프 없음.
   - 루프 이음새(AAC 디코딩 후): 마지막→처음 샘플 점프 0.0386이 일반 샘플 점프 99백분위 0.1681 이내(테스트 통과)로 틱·팝 0.
   - 통합 라우드니스 −24.5~−20.5 LUFS, True Peak ≤ −1.0 dBFS 기준 충족.
8. **영상-음원 관계**: 영상(39.039초)과 음원(150.000초)은 독립적으로 반복된다.

## 확인 날짜
원본 페이지·라이선스 확인 및 가공·검수: 2026-12-21 (Asia/Seoul)
