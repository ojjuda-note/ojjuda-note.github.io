# night-039 · 눈 내리는 밤숲 — 출처와 가공 기록

## 결과 파일
| 파일 | 규격 | 길이 | 용량 |
|---|---|---|---|
| `video.mp4` | MP4 · H.264 High@L5.1 · yuv420p(bt709/tv) · **3840×2160** · 24 fps · 무음 1트랙 · faststart | 40.000초 (960프레임, 120프레임 1주기×8) | 63,466,829 B (60.5 MiB) · **12.69 Mbps** |
| `audio.m4a` | M4A · AAC-LC · 48 kHz 스테레오 · 320 kbps급(실측 320.7 kbps) · faststart | 150.000초 | 6,043,101 B (5.76 MiB) |

> 서빙: 4K Pages 직접 서빙 규격(`3840×2160`, High@L5.1, 12~15 Mbps, 30~45초 루프, 64 MiB 이하)으로 같은 `https://ojjuda.kr/sleep/media/night-039/video.mp4`·`audio.m4a` 경로에서 배포한다(GitHub Releases 에셋은 302 리다이렉트·`application/octet-stream`·CORS 부재로 채택하지 않음, 2026-12-21 확인).

## 원본 영상 (실사 고정 컷 · 진짜 4K)
- 제목: **Serene Night Snowfall in Pine Forest** — "Experience the tranquil beauty of snowflakes falling gently in a moonlit pine forest."
- 작성자: **m.emre_celik** (Pexels)
- 페이지: https://www.pexels.com/video/serene-night-snowfall-in-pine-forest-29627163/
- 내려받은 원본: https://videos.pexels.com/video-files/29627163/12748892_3840_2160_24fps.mp4
  (3840×2160 · 24 fps · 146프레임 · 6.083초)
- 라이선스: **Pexels License** — 무료 상업·비상업 이용 가능, 출처 표기 의무 없음, 개작 허용(수정 가능). 금지: 원본 그대로 재판매, 다른 스톡·배경지 플랫폼 재배포, 제품 보증 암시, 상표 사용. (https://www.pexels.com/license/, 2026-12-21 확인)
- 내용: **카메라 고정** — 6.08초 구간 ECC 이동량: 스케일 1.0002, 이동 (0.6, −6.9) px. 눈송이 흐름으로 프레임 차이 평균 8.0~12.0/255.
- Pexels 4K 필터 검색 후보 중 #30148659(밤 폭설 폭풍, 카메라 흔들림 ECC 0.115), #19642634·#19887145·#19886712(낮·푸른빛이 강하거나 패닝·줌 있음)은 제외했다.

## 원본 음원 (실녹음 · 손실 없는 CC0 원본)

모든 레이어는 **BigSoundBank**(작성자 Joseph SARDIN, https://bigsoundbank.com)의 손실 없는 원본 파일을 내려받았다. 각 음원 페이지의 라이선스 표기는 `CC0 (public domain): Free and royalty-free`이며, 라이선스 안내 페이지(https://bigsoundbank.com/licenses.html)에서 **Creative Commons CC0 1.0 Universal (Public Domain Dedication)** — 상업 이용·개작·재배포 자유, 출처 표기 비의무(권장 문구: `Additional sounds: Joseph SARDIN - BigSoundBank.com`)를 2026-12-21 확인했다. 유상 스톡·유료 API·계정 로그인은 사용하지 않았다.

| 레이어 | 원본 (BigSoundBank ID · 형식) | 사용 구간 | 역할 |
|---|---|---|---|
| 눈 쌓인 가지를 스치는 바람 | #0907 [Wind in shrub](https://bigsoundbank.com/wind-in-shrub-s0907.html) — 48 kHz·16-bit·스테레오 AIFF, 180.1초 | 0–153초(150초 루프) | 눈 쌓인 관목·가지에 스치는 잔바람 |
| 숲을 지나는 겨울바람 | #1450 [Strong wind and trees #1](https://bigsoundbank.com/strong-wind-and-trees-1-s1450.html) — 48 kHz·24-bit·스테레오 FLAC, 118.2초 | 전체(150초 루프) | 낮게 울리는 겨울 숲바람(1.6 kHz 이하로 부드럽게) |
| 눈 내리는 밤의 고요한 공기 | #0904 [Wind in the Trees](https://bigsoundbank.com/forest-wind-in-the-trees-s0904.html) — 48 kHz·16-bit·스테레오 AIFF, 218.4초 / #1714 [Wind from inside #1](https://bigsoundbank.com/wind-from-inside-1-s1714.html) — 48 kHz·24-bit·스테레오 FLAC, 112.7초 | 0–153초 | 나뭇잎 바람과 창 너머 먼 밤바람의 공기감 |

## 가공 내역

### 영상
1. **원본 픽셀 그대로(업스케일 없음)**: 원본 6.08초 전체(146프레임)를 사용했다. 1.0초(24프레임) 크로스페이드로 1주기 120프레임(5.000초)을 만든 뒤 8회 반복해 960프레임(40.000초)으로 맞췄다(눈송이는 5초 주기로 이어지며 1주기 자체가 완결된 루프다).
2. **색감**: eq=gamma=1.10:saturation=1.03:contrast=1.01(어두운 밤 숲을 자연스럽게 조금만 끌어올림).
3. **심리스 크로스페이드 루프**: 루프 1주기 P=120프레임, 겹침 D=24프레임(1.00초)을 `xfade=transition=fade`로 겹쳐 만들고, 같은 주기를 `-c copy`로 8회 이어 붙여 960프레임(40.000초)으로 맞췄다.
4. **인코딩**: libx264 2-pass, preset medium(threads 3, `rc-lookahead=10:sync-lookahead=0:bframes=3:ref=2`), **High@L5.1**, yuv420p(bt709/tv), **12.5 Mbps**(실측 12.69 Mbps, 상한 19 Mbps, 버퍼 25 Mb), GOP 48, `-an`(무음 1트랙), `-movflags +faststart`.
5. **검수**: 4K 1:1 크롭(가로등·눈송이)에서 블록 노이즈 없이 눈송이 입자가 또렷함을 눈으로 확인했다. 압축 후 루프 이음새(120프레임) 인접 프레임 차이(160×90) 3.78/255로 연속 구간 평균 3.51 안이다. 1%·50%·99% 위치 프레임과 포스터(10.0초 프레임, 1280×720 WebP)·미리보기(5초 루프, 640×360)를 새 4K 영상에 맞춰 제작했다. `node --test tests/sleep-media.test.mjs` 통과.

### 음원
1. **레이어별 다듬기(공진 피크만 부분 보정, 6 kHz 저역통과 없음)**: #0907 `highpass=f=35`, 레벨 평탄화(12초 이동평균 ±4.5 dB), M/S 측 1.5배. #1450 `highpass=f=28,lowpass=f=1600`, 측 1.2배. #0904 `highpass=f=30`, 측 1.7배. #1714 `highpass=f=30,lowpass=f=700`, 측 1.4배. 6 kHz 이상 급격한 롤오프 없음. 마지막 믹스에 `highshelf=f=11000:g=2.0`으로 공기감만 보강했다.
2. **레벨 설계**: 눈 쌓인 가지 바람 −29.5, 겨울바람 −32.0, 고요한 밤 공기 −33.0 dBFS RMS.
3. **스테레오 공간감**: #0907·#1450·#0904·#1714 모두 스테레오이며 M/S 측 이득을 키워 넓고 포근한 공간감을 유지했다.
4. **심리스 루프**: 각 레이어를 3.0초 등파워(cos/sin) 크로스페이드로 150.000초 루프로 만든 뒤 합쳤다(이벤트 레이어는 루프 경계에 닿지 않게 페이드 인/아웃으로 배치). 리미터 지연이 마스터 첫 샘플을 0으로 만드는 콜드 스타트를 막기 위해, 믹스를 앞뒤 1초씩 원형으로 이어 붙인 확장 버퍼에서 마스터한 뒤 필터 지연만큼 정렬해 잘라 내어 이음새가 끊기지 않는다.
5. **마스터링**: 통합 라우드니스 **−22.1 LUFS**, True Peak **−1.8 dBFS**, 샘플 피크 −3.2 dBFS, RMS −25.3 dBFS. 클리핑 샘플 0개.
6. **인코딩**: AAC-LC, 48 kHz 스테레오, `-b:a 320k`(실측 320.7 kbps), `-movflags +faststart`, 150.000초·5.76 MiB.
7. **검증**:
   - 스펙트럼: 6 kHz+ 대역 에너지 −13.6 dB(전체 대비), 16 kHz+ 공기감 −19.2 dB — 6 kHz 롤오프 없음.
   - 루프 이음새(AAC 디코딩 후): 마지막→처음 샘플 점프가 일반 샘플 점프 99백분위 이내(테스트 통과)로 틱·팝 0. DC 오프셋 ±0.00001 이내.
   - 통합 라우드니스 −24.5~−20.5 LUFS, True Peak ≤ −1.0 dBFS 기준 충족.
8. **영상-음원 관계**: 영상(40.00초)과 음원(150.00초)은 독립적으로 반복된다.

## 확인 날짜
원본 페이지·라이선스 확인 및 가공·검수: 2026-12-21 (Asia/Seoul)
