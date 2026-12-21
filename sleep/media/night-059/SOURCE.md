# night-059 · 밤기차 객실 — 출처와 가공 기록

## 결과 파일
| 파일 | 규격 | 길이 | 용량 |
|---|---|---|---|
| `video.mp4` | MP4 · H.264 High@L5.1 · yuv420p(bt709/tv) · **3840×2160** · 30 fps · 무음 1트랙 · faststart | 36.000초 (1080프레임, 360프레임 1주기×3) | 57,189,611 B (54.5 MiB) · **12.71 Mbps** |
| `audio.m4a` | M4A · AAC-LC · 48 kHz 스테레오 · 320 kbps급(실측 320.6 kbps) · faststart | 150.000초 | 6,041,902 B (5.76 MiB) |

> 서빙: 4K Pages 직접 서빙 규격(`3840×2160`, High@L5.1, 12~15 Mbps, 30~45초 루프, 64 MiB 이하)으로 같은 `https://ojjuda.kr/sleep/media/night-059/video.mp4`·`audio.m4a` 경로에서 배포한다(GitHub Releases 에셋은 302 리다이렉트·`application/octet-stream`·CORS 부재로 채택하지 않음, 2026-12-21 확인).

## 원본 영상 (실사 고정 컷 · 진짜 4K)
- 제목: **Empty Subway Train Interior at Night** — "An empty subway car dimly lit during nighttime travel, showcasing urban transit."
- 작성자: **Kirill Moiseev** (Pexels)
- 페이지: https://www.pexels.com/video/empty-subway-train-interior-at-night-38043907/
- 내려받은 원본: https://videos.pexels.com/video-files/38043907/16147392_3840_2160_30fps.mp4
  (3840×2160 · 30 fps · 458프레임 · 15.267초 (SD 색 태그 bt470bg/smpte170m))
- 라이선스: **Pexels License** — 무료 상업·비상업 이용 가능, 출처 표기 의무 없음, 개작 허용(수정 가능). 금지: 원본 그대로 재판매, 다른 스톡·배경지 플랫폼 재배포, 제품 보증 암시, 상표 사용. (https://www.pexels.com/license/, 2026-12-21 확인)
- 내용: **카메라 고정** — 15.27초 구간 ECC 이동량: 스케일 0.9994, 이동 (24.1, −20.6) px. 창밖으로 스치는 불빛의 실제 움직임으로 프레임 차이 평균 13.2~21.0/255.
- Pexels 4K 필터 검색 후보 중 #39901290(이스탄불 지상역 외부·통근 인파), #18500568(낮 숲 창밖), #36244106(움직이는 전동차의 흐릿한 창), #40844510(식당차 외부 창·사람 이동), #6557047(낮 전동차 내부)은 제외했다.

## 원본 음원 (실녹음 · 손실 없는 CC0 원본)

2026-12-21 v2에서 **물방울·비 소리(#1295·#1290)를 전면 제거**하고(객실 안에서 물 새는 소리처럼 들리던 레이어), 실제 열차 차륜의 레일 이음새 덜컹거림을 중심으로 다시 구성했다.

- **USC Cinema / Sunset Editorial Collection — Red Library: Trains** (Internet Archive, https://archive.org/details/Red_Library_Trains): 컬렉션 메타데이터의 라이선스가 **Creative Commons CC0 1.0 Universal** (`https://creativecommons.org/publicdomain/zero/1.0/`)로 표기되어 있고, 원본이 48 kHz·24-bit WAV로 공개되어 있어 2026-12-21 확인 후 내려받았다. 업로더 Jason Scott(2023-05-19), 원본 테이프는 USC Cinema 및/또는 Sunset Editorial Collection.
- **BigSoundBank** (작성자 Joseph SARDIN, https://bigsoundbank.com): 각 음원 페이지의 라이선스 표기는 `CC0 (public domain): Free and royalty-free`이며, 라이선스 안내 페이지(https://bigsoundbank.com/licenses.html)에서 **Creative Commons CC0 1.0 Universal (Public Domain Dedication)** — 상업 이용·개작·재배포 자유, 출처 표기 비의무(권장 문구: `Additional sounds: Joseph SARDIN - BigSoundBank.com`)를 2026-12-21 확인했다.

유상 스톡·유료 API·계정 로그인은 사용하지 않았다.

| 레이어 | 원본 (출처 · ID · 형식) | 사용 구간 | 역할 |
|---|---|---|---|
| 철길 이음새의 덜컹거림 | Red Library: Trains — **R16-20 Train Wheels Clacking** (USC/Sunset Editorial, CC0 1.0) — 48 kHz·24-bit·모노 WAV, 50.54초 | 전체를 3초 크로스페이드 순환(서로 다른 위상 회전 3종) | 차륜이 레일 이음새를 지날 때마다 반복되는 규칙적인 `덜컹덜컹` 리듬(약 0.39초 주기) |
| 객실을 채우는 낮은 울림 | Red Library: Trains — **R20-47 Interior of Moving Train** (USC/Sunset Editorial, CC0 1.0) — 48 kHz·24-bit·모노 WAV, 24.81초 / BigSoundBank **#2727** [Train car](https://bigsoundbank.com/train-car-s2727.html) — 48 kHz·24-bit·스테레오 FLAC, 250.5초 중 2–47초 주행 구간 / **#0636** [Eurostar car in a tunnel](https://bigsoundbank.com/eurostar-car-in-a-tunnel-s0636.html) — 48 kHz·16-bit·스테레오 AIFF, 215.3초 중 0–160초 | R20-47 끝단 이벤트를 덜어 낸 0–24초, #2727 2–47초, #0636은 110 Hz 이하 대역만 | 달리는 객실 안의 낮고 부드러운 저역 룸톤과 공기(터널 울림은 110 Hz 이하 초저역에만 아주 낮게) |
| 차창에 스치는 밤바람 | BigSoundBank **#0147** [Whistling of the Wind #1](https://bigsoundbank.com/whistling-of-the-wind-1-s0147.html) — 44.1 kHz·16-bit·모노 AIFF, 105.0초 / **#0907** [Wind in shrub](https://bigsoundbank.com/wind-in-shrub-s0907.html) — 48 kHz·16-bit·스테레오 AIFF, 180.1초 | #0147 전체, #0907 0–153초(700 Hz 이상 공기감만) | 반쯤 열린 차창 너머로 스치는 은은한 바람과 고역 공기감 |

## 가공 내역

### 영상
1. **원본 픽셀 그대로(업스케일 없음)**: 원본 15.27초(458프레임)에서 1.5초(45프레임) 크로스페이드 루프 1주기 360프레임(12.000초)을 만들고 3회 반복해 1080프레임(36.000초)으로 맞췄다.
2. **색감**: 원본의 SD 색 태그(bt470bg / smpte170m)를 `zscale`로 BT.709(bt709/tv)으로 변환했다. 그 외 색보정 없음..
3. **심리스 크로스페이드 루프**: 루프 1주기 P=360프레임, 겹침 D=45프레임(1.50초)을 `xfade=transition=fade`로 겹쳐 만들고, 같은 주기를 `-c copy`로 3회 이어 붙여 1080프레임(36.000초)으로 맞췄다.
4. **인코딩**: libx264 2-pass, preset medium(threads 3, `rc-lookahead=10:sync-lookahead=0:bframes=3:ref=2`), **High@L5.1**, yuv420p(bt709/tv), **12.5 Mbps**(실측 12.71 Mbps, 상한 19 Mbps, 버퍼 25 Mb), GOP 60, `-an`(무음 1트랙), `-movflags +faststart`.
5. **검수**: 4K 1:1 크롭(손잡이·의자)에서 블록 노이즈 없이 재질이 또렷함을 눈으로 확인했다. 압축 후 루프 이음새(360프레임) 인접 프레임 차이(160×90) 2.0/255로 연속 구간 평균 2.24 안이다. 1%·50%·99% 위치 프레임과 포스터(10.0초 프레임, 1280×720 WebP)·미리보기(5초 루프, 640×360)를 새 4K 영상에 맞춰 제작했다. `node --test tests/sleep-media.test.mjs` 통과.

### 음원 (2026-12-21 v2 — 물방울·비 레이어 제거 후 전면 리마스터)
1. **레이어별 다듬기(6 kHz 저역통과 없음)**:
   - 철길 이음새 덜컹거림 — R16-20 `highpass=f=45,highshelf=f=2600:g=3.0`. 8 kHz 넘는 낡은 테이프 대역은 자연 상태 그대로 둔다.
   - 객실 낮은 울림 — R20-47(0–24초) `highpass=f=30,lowpass=f=1000`; #2727(2–47초) `highpass=f=45,lowpass=f=8000` + 6초 레벨 평탄화(±4 dB) + M/S 측 1.15배; #0636(0–160초) `highpass=f=22,lowpass=f=110`(초저역 룸톤 전용).
   - 차창 밤바람 — #0147 `highpass=f=110,lowpass=f=11000` + M/S 측 1.35배; #0907(0–153초) `highpass=f=700,lowpass=f=16000` + 10초 레벨 평탄화(±4 dB) + M/S 측 1.5배(고역 공기감 담당).
2. **레벨 설계(전 레이어 RMS, dBFS)**: 레일 덜컹거림 −26.0, 객실 울림 −29.5, 객실 공기 −32.0, 초저역 룸톤 −36.0, 차창 바람 −32.5, 공기감 −28.5. 각 레이어는 목표 RMS로 맞춘 뒤 순환(원형) 리미터로만 피크를 눌러 레벨을 유지했다.
3. **스테레오 공간감**: 모노 원음인 R16-20·R20-47·#0147은 중앙에 두고, 스테레오 원음 #2727·#0907은 M/S 측을 넓혀 차창 쪽 공간감을 만들었다.
4. **심리스 루프**: 150.000초보다 긴 소스를 3.0초 등파워(cos/sin) 크로스페이드로 이어 150.000초 루프를 만들었다. 짧은 원음(R16-20 50.54초, R20-47 24.8초, #2727 45초)은 먼저 3초 크로스페이드 루프로 만든 뒤 **위상을 서로 다르게 회전시킨 3가지 사본**을 번갈아 이어 같은 구간이 짧은 주기로 되풀이되지 않게 했다(덜컹거림은 약 0.39초 주기의 정수배로 회전). 리미터 지연이 첫 샘플을 0으로 만드는 콜드 스타트를 막기 위해, 믹스를 앞뒤 1초씩 원형으로 이어 붙인 확장 버퍼에서 마스터한 뒤 필터 지연만큼 정렬해 잘라 내어 이음새가 끊기지 않는다. 레이어 리미터도 같은 원형 확장으로 처리해 루프 경계에 상태 불일치가 없다.
5. **마스터링**: 통합 라우드니스 **−22.1 LUFS**, True Peak **−7.1 dBFS**, 샘플 피크 −7.3 dBFS, RMS −25.3 dBFS(150초 5초창 RMS −23.6~−21.6으로 평탄). 클리핑 샘플 0개(디코딩 후 피크 0.425).
6. **인코딩**: AAC-LC, 48 kHz 스테레오, `-b:a 320k`(실측 320.6 kbps), `-movflags +faststart`, 150.000초·6,041,902 B(5.76 MiB).
7. **검증**:
   - 스펙트럼(AAC 디코딩 후): 6 kHz+ 대역 에너지 −17.7 dB(전체 대비), 16 kHz+ 공기감 −28.9 dB — 6 kHz 롤오프 없음(테스트 기준 −20 dB / −35 dB 통과).
   - 리듬: 10초 구간 자기상관에서 덜컹거림 주기 0.37~0.42초가 전 구간에서 검출됨(객실 주행 리듬 유지).
   - 루프 이음새(AAC 디코딩 후): 마지막→처음 샘플 점프 0.0127(일반 샘플 점프 99백분위 0.0293 이내, 테스트 통과)로 틱·팝 0. DC 오프셋 ±2×10⁻⁶ 이내.
   - 통합 라우드니스 −24.5~−20.5 LUFS, True Peak ≤ −1.0 dBFS 기준 충족.
8. **영상-음원 관계**: 영상(36.00초)과 음원(150.00초)은 독립적으로 반복된다.
9. **캐시 무효화**: 같은 `audio.m4a` 경로의 내용이 바뀌었으므로 웹 `sleep-recordings-7` → `sleep-recordings-8`(`sleep/media.mjs`, `sleep/offline.js`), Android `sleep-recordings-5:` → `sleep-recordings-6:`(`Availability.cacheKey`)로 올려 이전(빗소리) 사본을 버린다.

## 확인 날짜
원본 페이지·라이선스 확인 및 가공·검수: 2026-12-21 (Asia/Seoul)
