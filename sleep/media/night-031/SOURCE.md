# night-031 · 갈대밭 바람 — 출처와 가공 기록

## 결과 파일
| 파일 | 규격 | 길이 | 용량 |
|---|---|---|---|
| `video.mp4` | MP4 · H.264 High@L5.1 · yuv420p(bt709/tv) · **3840×2160** · 29.97 fps · 무음 1트랙 · faststart | 36.036초 (1080프레임, 540프레임 1주기×2) | 56,597,016 B (54.0 MiB) · **12.56 Mbps** |
| `audio.m4a` | M4A · AAC-LC · 48 kHz 스테레오 · 320 kbps급(실측 321.0 kbps) · faststart | 150.000초 | 6,047,938 B (5.77 MiB) |

> 서빙: 4K Pages 직접 서빙 규격(`3840×2160`, High@L5.1, 12~15 Mbps, 30~45초 루프, 64 MiB 이하)으로 같은 `https://ojjuda.kr/sleep/media/night-031/video.mp4`·`audio.m4a` 경로에서 배포한다(GitHub Releases 에셋은 302 리다이렉트·`application/octet-stream`·CORS 부재로 채택하지 않음, 2026-12-21 확인).

## 원본 영상 (실사 고정 컷 · 진짜 4K)
- 제목: **Serene Meadow with Swaying Reeds at Dusk** — "Calm field of reeds gently swaying under a cloudy sky at dusk."
- 작성자: **frank minjarez** (Pexels)
- 페이지: https://www.pexels.com/video/serene-meadow-with-swaying-reeds-at-dusk-31351290/
- 내려받은 원본: https://videos.pexels.com/video-files/31351290/13380384_3840_2160_30fps.mp4
  (3840×2160 · 29.97 fps · 900프레임 · 30.030초)
- 라이선스: **Pexels License** — 무료 상업·비상업 이용 가능, 출처 표기 의무 없음, 개작 허용(수정 가능). 금지: 원본 그대로 재판매, 다른 스톡·배경지 플랫폼 재배포, 제품 보증 암시, 상표 사용. (https://www.pexels.com/license/, 2026-12-21 확인)
- 내용: **카메라 고정** — 30.03초 구간 ECC 이동량: 스케일 0.9996, 이동 (8.8, −14.4) px. 갈대 이삭의 실제 흔들림으로 프레임 차이 평균 6.3~8.8/255.
- Pexels 4K 필터 검색 후보 중 #40454301(한낮 파란 하늘·고휘도, 1.25% 줌), #40432508·#19901462·#10418238(카메라 이동·줌 큼, ECC 0.25~0.85)은 제외했다.

## 원본 음원 (실녹음 · 손실 없는 CC0 원본 · 2겹 구성)

2026-12-21 2겹 리마스터에서는 주인공인 **갈대잎이 스치며 바스락거리는 바람 소리**와 보조인 **들판의 부드러운 밤바람** 두 겹으로 정돈했다.

모든 레이어는 기존 마스터와 같은 **BigSoundBank**(작성자 Joseph SARDIN, https://bigsoundbank.com)의 손실 없는 원본 파일을 그대로 재사용했다. 각 음원 페이지의 라이선스 표기는 `CC0 (public domain): Free and royalty-free`이며, 라이선스 안내 페이지(https://bigsoundbank.com/licenses.html)에서 **Creative Commons CC0 1.0 Universal (Public Domain Dedication)** — 상업 이용·개작·재배포 자유, 출처 표기 비의무(권장 문구: `Additional sounds: Joseph SARDIN - BigSoundBank.com`)를 2026-12-21 확인했다. 유상 스톡·유료 API·계정 로그인은 사용하지 않았다.

| 레이어 | 원본 (BigSoundBank ID · 형식) | 사용 구간 | 역할 |
|---|---|---|---|
| 갈대잎이 스치며 바스락거리는 바람 소리 (주인공) | #1816 [Miscanthus sinensis #6](https://bigsoundbank.com/miscanthus-sinensis-6-s1816.html) — 48 kHz·24-bit·모노 FLAC, 47.0초 | 전체(150초 루프) | 억새/갈대 잎이 서로 스치는 잔잔한 잎 소리 |
| 들판의 부드러운 밤바람 (보조) | #0908 [Wind in Tall Grass](https://bigsoundbank.com/wind-in-tall-grass-s0908.html) — 48 kHz·16-bit·스테레오 AIFF, 85.1초 / #0907 [Wind in shrub](https://bigsoundbank.com/wind-in-shrub-s0907.html) — 48 kHz·16-bit·스테레오 AIFF, 180.1초 | #0908 전체, #0907 전체(2.4 kHz 이하로 부드럽게) | 키 큰 풀밭을 지나는 넓은 바람과 들판 너머에서 낮게 이는 먼 바람결 |

## 가공 내역

### 영상
1. **원본 픽셀 그대로(업스케일 없음)**: 원본 30.03초(900프레임) 앞부분에서 2.0초(60프레임) 크로스페이드 루프 1주기 540프레임(18.018초)을 만들고 2회 반복해 1080프레임(36.036초)으로 맞췄다.
2. **색감**: 색보정 필터 없음(노을 갈대밭의 원본 색감 그대로).
3. **심리스 크로스페이드 루프**: 루프 1주기 P=540프레임, 겹침 D=60프레임(2.00초)을 `xfade=transition=fade`로 겹쳐 만들고, 같은 주기를 `-c copy`로 2회 이어 붙여 1080프레임(36.036초)으로 맞췄다.
4. **인코딩**: libx264 2-pass, preset medium(threads 3, `rc-lookahead=10:sync-lookahead=0:bframes=3:ref=2`), **High@L5.1**, yuv420p(bt709/tv), **12.5 Mbps**(실측 12.56 Mbps, 상한 19 Mbps, 버퍼 25 Mb), GOP 60, `-an`(무음 1트랙), `-movflags +faststart`.
5. **검수**: 4K 1:1 크롭(갈대 이삭)에서 블록 노이즈 없이 잔가닥이 또렷함을 눈으로 확인했다. 압축 후 루프 이음새(540프레임) 인접 프레임 차이(160×90) 0.55/255로 연속 구간 평균 0.36 안이다. 1%·50%·99% 위치 프레임과 포스터(10.0초 프레임, 1280×720 WebP)·미리보기(5초 루프, 640×360)를 새 4K 영상에 맞춰 제작했다. `node --test tests/sleep-media.test.mjs` 통과.

### 음원 (2026-12-21 2겹 위주 리마스터)
1. **레이어별 다듬기(6 kHz 저역통과 없음)**: #1816 `highpass=f=55:poles=2,highshelf=f=8000:g=-1.5:t=q:w=0.7`(바스락임의 날선 고역만 −1.5 dB 부드럽게), 6초 이동평균 레벨 평탄화(±4 dB), 0.8 ms 원형 Haas 디코릴레이션(g 0.35). #0908 `highpass=f=35:poles=2`, 10초 평탄화(±3 dB), M/S 측 1.6배. #0907 `highpass=f=40:poles=2,lowpass=f=2400:poles=2`(거친 풍절음의 상단을 부드럽게 정리), 12초 평탄화(±4 dB), 측 1.5배. 마지막 믹스 `highshelf=f=11000:g=1.0`.
2. **2겹 믹스**: 주인공 갈대잎 바스락 −28.0 dBFS RMS, 보조 들판의 부드러운 밤바람 −29.0 dBFS RMS(#0908 −30.5, #0907 −34.5). 기존 3겹(#1816 −29.0, #0908 −29.5, #0907 −33.0)을 갈대잎(주인공)·들판 바람(보조) 두 겹으로 묶고, 갈대잎을 +1 dB 끌어올렸다.
3. **스테레오 공간감**: 최종 좌우 상관도 0.60(M/S −6.0 dB).
4. **심리스 루프**: 각 레이어를 3.0초 등파워(cos/sin) 크로스페이드로 150.000초 루프로 만든 뒤 합쳤다. #1816(47초)·#0908(85초)은 3초 크로스페이드 루프로 만든 뒤 150초로 이어 붙였다. 리미터 지연 콜드 스타트를 막기 위해 확장 버퍼에서 마스터한 뒤 정렬해 잘랐다.
5. **마스터링**: 통합 라우드니스 **−22.3 LUFS**, LRA 6.7 LU, True Peak **−5.5 dBFS**, RMS −27.7 dBFS. 클리핑 샘플 0개.
6. **인코딩**: AAC-LC, 48 kHz 스테레오, `-b:a 320k`(실측 평균 321.0 kbps), `-movflags +faststart`, 150.000초·6,047,938 B(5.77 MiB).
7. **검증**:
   - 스펙트럼(AAC 디코딩 후): 6 kHz 이상 에너지 **−3.7 dB**(6–10 kHz 30.02%, 10–16 kHz 14.51%, 16–20 kHz 1.03%, 20 kHz 이상 0.40%), 16 kHz+ 공기감 **−14.9 dB**, 99.9% 롤오프 22,822 Hz — 6 kHz 롤오프 없음(테스트 기준 −20 dB / −35 dB 통과).
   - 루프 이음새(AAC 디코딩 후): 마지막→처음 샘플 점프 0.0173(일반 샘플 점프 99백분위 0.1297 이내), 2차 차분 0.0612(99.99백분위 0.435) → 틱/팝 0.
   - 클리핑 0, DC 오프셋 ±2×10⁻⁶ 이내. 100 ms 창 최저 RMS −35.9 dBFS, 최고 −20.7 dBFS.
8. **영상-음원 관계**: 영상(36.04초)과 음원(150.00초)은 독립적으로 반복된다.

## 확인 날짜
원본 페이지·라이선스 확인 및 가공·검수: 2026-12-21 (Asia/Seoul). 2겹 위주 음원 리마스터·검수: 2026-12-21 (Asia/Seoul).
