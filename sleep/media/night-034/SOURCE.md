# night-034 · 여름밤 풀벌레 — 출처와 가공 기록

## 결과 파일
| 파일 | 규격 | 길이 | 용량 |
|---|---|---|---|
| `video.mp4` | MP4 · H.264 High@L5.1 · yuv420p(bt709/tv) · **3840×2160** · 29.97 fps · 무음 1트랙 · faststart | 40.040초 (1200프레임, 300프레임 1주기×4) | 61,153,971 B (58.32 MiB) · **12.22 Mbps** |
| `audio.m4a` | M4A · AAC-LC · 48 kHz 스테레오 · 320 kbps급(실측 321.1 kbps) · faststart | 150.000초 | 6,050,465 B (5.77 MiB) |

> 서빙: 4K Pages 직접 서빙 규격(`3840×2160`, High@L5.1, 12~15 Mbps, 30~45초 루프, 64 MiB 이하)으로 `https://ojjuda.kr/sleep/media/night-034/video.mp4?v=4k`·`audio.m4a` 경로에서 배포한다.

## 원본 영상 (실사 고정 컷 · 진짜 4K)
- 제목: **A Growing Grass in a Grass Field** — "Peaceful grassy field swaying gently with the wind at twilight."
- 작성자: **대정 김** (Pexels)
- 페이지: https://www.pexels.com/video/a-growing-grass-in-a-grass-field-8893049/
- 내려받은 원본: https://videos.pexels.com/video-files/8893049/8893049-uhd_3840_2160_30fps.mp4
  (3840×2160 · 29.97 fps(30000/1001) · 774프레임 · 25.833초 · 60,811,233 B · 18.58 Mbps · H.264 High · yuv420p · bt709/tv)
- 라이선스: **Pexels License** — 무료 상업·비상업 이용 가능, 출처 표기 의무 없음, 개작 허용(수정 가능). 금지: 원본 그대로 재판매, 다른 스톡·배경지 플랫폼 재배포, 제품 보증 암시, 상표 사용. (https://www.pexels.com/license/, 2026-12-21 확인)
- 내용: **카메라 고정** — 해 질 녘 어스름한 들풀밭이 바람에 부드럽게 물결친다. 보랏빛이 도는 이삭과 짙은 초록 풀잎, 뒤편의 어두운 숲 그늘. ECC 이동량 스케일 1.001·(−8.4, 6.6) px(1280 px 폭 기준), 연속 프레임 차이 5.4~7.2/255로 풀결이 실제로 일렁인다. 평균 휘도 44/255로 어스름한 저녁 톤이며 별도 색보정을 하지 않았다.
- Pexels 4K 필터 검색 후보 중 #35781725·#36470097(9~15초로 짧아 40초 루프에 부족), #5514354(차량이 지나가는 도로변 풀), #4026474(별만 보이는 밤하늘 12초), #24403567(전경 잎이 흐리게 흔들림), #11278028(10초·역광 실루엣) 등과 비교해 **길이·구도·움직임이 모두 맞는 여름밤 직전 풀밭 컷**을 골랐다.

## 원본 음원 (실녹음 · 손실 없는 CC0 원본 · 2겹 구성)

모든 레이어는 **BigSoundBank**(작성자 Joseph SARDIN, https://bigsoundbank.com)의 손실 없는 원본 파일을 내려받았다. 각 음원 페이지의 라이선스 표기는 `CC0 (public domain): Free and royalty-free`이며, 라이선스 안내 페이지(https://bigsoundbank.com/licenses.html)의 **Creative Commons CC0 1.0 Universal (Public Domain Dedication)** — 상업 이용·개작·재배포 자유, 출처 표기 비의무(권장 문구: `Additional sounds: Joseph SARDIN - BigSoundBank.com`)를 2026-12-21 확인했다. 유상 스톡·유료 API·계정 로그인은 사용하지 않았다.

| 레이어 | 원본 (BigSoundBank ID · 형식) | 사용 구간 | 역할 |
|---|---|---|---|
| 여름밤 풀숲의 귀뚜라미 합창 (주인공) | #1880 [Campaign at Night #4](https://bigsoundbank.com/campaign-at-night-4-s1880.html) — 48 kHz·스테레오 FLAC, 299.1초 / #0425 [Nocturnal insect #2](https://bigsoundbank.com/song-of-nocturnal-insect-2-s0425.html) — 48 kHz·16-bit·모노 AIFF, 14.1초 | #1880은 앞 195초 구간을 150초 루프로, #0425는 전체 반복 | 초저녁 풀밭의 들귀뚜라미 합창(#1880)과 가까이서 녹음한 들귀뚜라미의 또렷한 울음(#0425) |
| 풀잎을 스치는 밤바람 (보조) | #0908 [Wind in Tall Grass](https://bigsoundbank.com/wind-in-tall-grass-s0908.html) — 48 kHz·16-bit·스테레오 AIFF, 85.1초 / #0907 [Wind in shrub](https://bigsoundbank.com/wind-in-shrub-s0907.html) — 48 kHz·16-bit·스테레오 AIFF, 180.1초 | 전체(150초 루프) | 키 큰 풀 사이를 지나는 바람(#0908)과 2.2 kHz 이하로 눌러 담은 관목 사이의 먼 바람(#0907) |

## 가공 내역

### 영상
1. **원본 픽셀 그대로(업스케일·크롭·리프레임 없음)**: 원본 25.833초(774프레임)에서 1.001초(프레임 30)부터 2.002초(60프레임) 크로스페이드 루프 1주기 300프레임(10.010초)을 만들고 4회 반복해 1200프레임(40.040초)으로 맞췄다(사용 구간 1.001~13.013초, 프레임 30~390).
2. **색감**: 별도 색보정 필터 없음(해 질 녘 풀밭의 원본 색감 그대로).
3. **심리스 크로스페이드 루프**: 루프 1주기 P=300프레임, 겹침 D=60프레임(2.002초)을 `xfade=transition=fade`로 겹쳐 만들고, 같은 주기를 `-c copy`로 4회 이어 붙여 1200프레임(40.040초)으로 맞췄다.
4. **인코딩**: libx264 2-pass, preset medium(threads 3, `rc-lookahead=10:sync-lookahead=0:bframes=3:ref=2`), **High@L5.1**, yuv420p(bt709/tv), **12.3 Mbps**(실측 12.22 Mbps, 상한 19 Mbps, 버퍼 25 Mb), GOP 60, `-an`(무음 1트랙), `-movflags +faststart`.
5. **검수**: 4K 1:1 크롭(보랏빛 이삭과 풀잎)에서 블록 노이즈 없이 잔결이 매끄러움을 확인했다. 압축 후 루프 이음새 인접 프레임 차이(160×90) 1.38/255로 연속 구간 평균 0.86·99백분위 1.43과 같은 수준이다. 포스터(8.0초 프레임, 1280×720 WebP 59,482 B)·미리보기(5초 루프, 640×360, 24 fps, 360,181 B)를 새 4K 영상에 맞춰 제작했다. `node --test tests/sleep-media.test.mjs` 통과.

### 음원
1. **2겹 구성**: **① 여름밤 풀숲의 귀뚜라미 합창(주인공)** 과 **② 풀잎을 스치는 밤바람(보조)** 두 겹으로 정돈했다. `catalog.json`의 `layers`도 2개 항목이다.
2. **레이어별 다듬기(6 kHz 저역통과 없음)**:
   - **귀뚜라미 합창(주인공)**: #1880 `highpass=f=60:poles=2`, 앞 195초에서 150초+3초 루프를 뜨고, 10초 창 ±3 dB 레벨 평탄화, M/S 측 1.25배, RMS −26.5 dBFS. #0425 `highpass=f=1200:poles=2,lowpass=f=18000:poles=2`, 0.5 ms Haas 디코릴레이션(g 0.55)으로 모노 원본을 좌우로 펼쳐 RMS −32.0 dBFS로 깔았다. 합쳐 RMS −25.8 dBFS(피크 −5.8, 상관 0.14).
   - **밤바람(보조)**: #0908 `highpass=f=40:poles=2`, 12초 창 ±3 dB 레벨 평탄화, M/S 측 1.7배, RMS −31.5 dBFS. #0907 `highpass=f=45:poles=2,lowpass=f=2200:poles=2`, 12초 창 ±4 dB 평탄화, M/S 측 1.5배, RMS −35.5 dBFS. 합쳐 RMS −30.8 dBFS(피크 −5.6, 상관 0.19).
3. **레벨 설계**: 주인공 −25.8 dBFS RMS가 보조 −30.8 dBFS RMS보다 +5.0 dB 앞선다. 마지막 믹스에 `highshelf=f=11000:g=1.0`으로 공기감만 옅게 보강했다. 6 kHz 이상 롤오프 없음.
4. **심리스 루프**: 각 레이어를 3.0초 등파워(cos/sin) 크로스페이드로 150.000초 루프로 만든 뒤 합쳤다(#0425 14.1초는 3초 크로스페이드로 원형 루프를 만들어 150초로 이어 붙였고, #1880·#0908·#0907은 서로 다른 주기로 각자 루프). 리미터 지연 콜드 스타트를 막기 위해 앞뒤 1초 원형 확장 버퍼에서 마스터한 뒤 정렬해 잘랐다.
5. **마스터링**: 목표 −22.1 LUFS, AAC 디코딩 후 ebur128 측정 **−22.2 LUFS**, True Peak **−8.4 dBFS**, 샘플 피크 0.379(−8.4 dBFS), RMS −28.1 dBFS. 클리핑 샘플 0개, DC 오프셋 |3.3e−7|.
6. **인코딩**: AAC-LC, 48 kHz 스테레오, `-b:a 320k`(실측 321.1 kbps), `-movflags +faststart`, 150.000초·6,050,465 B (5.77 MiB).
7. **검증**:
   - 스펙트럼: 6 kHz+ 대역 에너지 −4.4 dB(전체 대비), 16 kHz+ 공기감 −11.0 dB — 6 kHz 롤오프 없음.
   - 루프 이음새(AAC 디코딩 후): 마지막→처음 샘플 점프 0.0329가 일반 샘플 점프 99백분위 0.1239 이내(테스트 통과)로 틱·팝 0.
   - 통합 라우드니스 −24.5~−20.5 LUFS, True Peak ≤ −1.0 dBFS 기준 통과.
8. **영상-음원 관계**: 영상(40.040초)과 음원(150.000초)은 독립적으로 반복된다.

## 확인 날짜
원본 페이지·라이선스 확인 및 가공·검수: 2026-12-21 (Asia/Seoul)
