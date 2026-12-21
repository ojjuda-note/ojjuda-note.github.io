# campfire · 캠프파이어 모닥불 — 출처와 가공 기록

## 결과 파일
| 파일 | 규격 | 길이 | 용량 |
|---|---|---|---|
| `video.mp4` | MP4 · H.264 High@L5.1 · yuv420p(bt709/tv) · **3840×2160** · 30 fps · 무음 1트랙 · faststart | 38.000초 (1140프레임, 1주기) | 60,342,918 B (57.5 MiB) · **12.70 Mbps** |
| `audio.m4a` | M4A · AAC-LC · 48 kHz 스테레오 · 320 kbps급(실측 356.1 kbps) · faststart | 150.000초 | 6,707,208 B (6.40 MiB) |

> 서빙: GitHub Releases 에셋은 302 리다이렉트, `Content-Type: application/octet-stream` + `x-content-type-options: nosniff`, `Access-Control-Allow-Origin` 없음으로 확인되어(2026-12-21, 공개 릴리스 에셋 헤더 실측) `<video crossOrigin="anonymous">`·`probe.js`(redirect:'error', video/mp4 요구)·Android `Availability`(리다이렉트 비허용, video/mp4 요구)와 호환되지 않는다. 그래서 같은 `https://ojjuda.kr/sleep/media/<id>/video.mp4` 경로에서 4K 12~13 Mbps·38~42초 심리스 루프(파일당 64 MiB 이하, GitHub 푸시 경로의 약 64~67 MB 요청 상한 안)를 Pages가 직접 서빙한다.

## 원본 영상 (실사 고정 컷 · 진짜 4K)
- 제목: **Footage of a Bonfire** — "Warm and flickering campfire burning outdoors in the night."
- 작성자: **I Am Sorin** (Pexels)
- 페이지: https://www.pexels.com/video/footage-of-a-bonfire-6228766/
- 내려받은 원본: https://videos.pexels.com/video-files/6228766/6228766-uhd_3840_2160_30fps.mp4
  (**3840×2160** · 30 fps · 1801프레임 · 60.053초 · H.264 High@5.2 · 20.83 Mbps · 158,216,093 B). 이전 1080p 원본(#8192513)은 Pexels 페이지 Dimensions가 1920×1080이고 UHD 변형 URL도 404여서 4K 원본이 없는 것으로 확인해 새 4K 원본으로 교체했다(업스케일 없음).
- 라이선스: **Pexels License** — 무료 상업·비상업 이용 가능, 출처 표기 의무 없음, 개작 허용. 금지: 원본 그대로 재판매, 스톡·배경지 플랫폼 재배포, 제품 보증 암시, 상표 사용. (https://www.pexels.com/license/, 2026-12-21 확인; 게시일 2020-12-18)
- 내용: 밤 야외에서 타오르는 장작 불꽃 클로즈업(검은 배경, 붉은 숯·불티·연기). **카메라 고정** — 통나무·장작 모서리 템플릿 매칭 이동 0–3 px(4K 기준) over 55초, 상관도 0.85~0.99. 원본 자체에 불꽃·불티의 실제 움직임이 계속 있음.
- 후보 비교에서 제외한 4K 원본들(2026-12-21, Pexels 4K 필터 검색): #8192513(원본 1080p뿐), #29379633·#30669823(고정 카메라가 아니라 14초 동안 ~48 px 드리프트, 상관도 0.3–0.7), #31688072(보랏빛 불씨 색조, 90 px 이동), #6093370(배경에 램프·장비가 보임), #6093374(불꽃이 낮게 흩어짐), #8388505(냄비가 걸린 매우 어두운 장면, 평균 휘도 7/255), #6922817(주광 수준으로 밝고 카메라 이동 큼), #7147511(2560×1440이라 4K 아님), #5593044(평균 휘도 6/255로 너무 어둡고 움직임 적음), #34295669(6.2초로 너무 짧음).

## 원본 음원 (실녹음 · 손실 없는 CC0 원본)

모든 레이어는 **BigSoundBank**(작성자 Joseph SARDIN, https://bigsoundbank.com)의 손실 없는 원본 파일을 내려받았다. 각 음원 페이지의 라이선스 표기는 `CC0 (public domain): Free and royalty-free`이며, 라이선스 안내 페이지(https://bigsoundbank.com/licenses.html)에서 **Creative Commons CC0 1.0 Universal (Public Domain Dedication)** — 상업 이용·개작·재배포 자유, 출처 표기 비의무(권장 문구: `Additional sounds: Joseph SARDIN - BigSoundBank.com`)를 2026-12-21 확인했다. 유상 스톡·유료 API·계정 로그인은 사용하지 않았다.

| 레이어 | 원본 (BigSoundBank ID · 형식) | 사용 구간 | 역할 |
|---|---|---|---|
| 포근하게 번지는 불길 | #2856 [Fireplace #4](https://bigsoundbank.com/fireplace-4-s2856.html) — 48 kHz·24-bit·스테레오, 79.14초 / #0031 [Fireplace #2](https://bigsoundbank.com/fireplace-2-s0031.html) — 44.1 kHz·16-bit·스테레오, 60.0초(48 kHz 변환) | 전체(각각 79초·60초 루프) | 따뜻한 불길과 16–20 kHz 공기감의 몸체 |
| 타닥거리는 장작 소리 | #0989 [Big branching fire #3](https://bigsoundbank.com/big-branching-fire-3-s0989.html) — 48 kHz·16-bit·모노, 128.02초 / #0988 [Big branching fire #2](https://bigsoundbank.com/big-branching-fire-2-s0988.html) — 48 kHz·16-bit·모노, 76.07초 | 전체(서로 다른 주기로 루프) | 장작이 튀는 크래클 (두 원본의 루프 주기를 다르게 해 반복이 겹치지 않음) |
| 밤 숲의 바람과 풀벌레 | #0904 [Wind in the Trees](https://bigsoundbank.com/forest-wind-in-the-trees-s0904.html) — 48 kHz·16-bit·스테레오, 218.44초 / #1880 [Campaign at Night #4](https://bigsoundbank.com/campaign-at-night-4-s1880.html) — 48 kHz·24-bit·스테레오, 299.1초 | 0–153초 | 밤 숲의 나뭇잎 바람과 먼 풀벌레·개구리 |

## 가공 내역

## 가공 내역

### 영상
1. **원본 4K 픽셀 그대로**: 3840×2160 원본에서 7.0–47.0초(210–1409프레임, 1200프레임) 구간을 업스케일·크롭 없이 사용했다. 색보정 필터를 추가하지 않고 원본의 따뜻한 불빛·숯 색감을 그대로 살렸다(웜 앰버/딥블랙 필터 없음).
2. **2.0초(60프레임) 크로스페이드 심리스 루프**: 구간의 마지막 60프레임(원본 1350–1409)을 처음 60프레임(원본 210–269)에 `xfade=transition=fade`로 겹쳐 `cross`(60프레임) + 본체(원본 270–1349, 1080프레임)로 1주기 P=1140프레임(38.000초)을 만들었다. 한 주기를 그대로 반복 재생하므로 파일 안에 반복 구간이 따로 없다(카메라가 고정이라 크로스페이드 겹침이 자연스럽다).
3. **인코딩**: libx264 2-pass, preset medium(threads 3, `rc-lookahead=10:sync-lookahead=0:bframes=3:ref=2`), **High@L5.1**, yuv420p(bt709/tv), **12.6 Mbps**(상한 19 Mbps, 버퍼 25 Mb), GOP 60, `-an`(무음 1트랙), `-movflags +faststart`. 프로세스당 CPU 300초 한도 안에서 570프레임씩 두 반쪽을 각각 2-pass로 인코딩(avcC 동일)한 뒤 `-c copy`로 이어 1140프레임(38.000초)을 만들었다. 60,342,918 B(57.5 MiB)로 GitHub 푸시 요청 상한 안에 든다.
4. **검수**: 4K 1:1 크롭(불꽃·장작)에서 블록 노이즈 없이 불꽃 경계가 매끄러움을 눈으로 확인했다. 압축 후 인접 프레임 차이 평균(160×90)은 반쪽 연결 경계(570프레임) 3.60–4.88/255·최종 wrap 4.29/255로 연속 구간 중앙값 3.89·99백분위 6.19 안이다. 1%·50%·99% 위치 프레임과 포스터(10.0초 프레임, 1280×720 WebP)·미리보기(5초 루프, 640×360)를 새 4K 영상에 맞춰 갱신했다. `node --test tests/sleep-media.test.mjs` 통과.

### 음원
1. **레이어별 다듬기(공진 피크만 부분 보정, 6 kHz 저역통과 없음)**: 전 레이어 `highpass=f=28~80:poles=2`. #2856의 794 Hz 공진은 `equalizer=f=800:t=q:w=3:g=-2.0`으로 −2 dB만 부드럽게 눌렀고, #0904의 5.04 kHz는 `q=3:g=-1.5`, #1880의 풀벌레 피크(4·5·8 kHz)는 `q=2~3:g=-3~-4`로 좁게 다듬어 날카로움만 줄였다. 6 kHz 이상 급격한 롤오프나 하이셸프 감쇠는 적용하지 않았다.
2. **다층 믹스**: 따뜻한 불길(2856+0031)을 −28.5 dBFS RMS, 장작 크래클(0989+0988)을 −35.5 dBFS RMS, 밤 숲 공기(0904+1880)를 −39.5 dBFS RMS로 잡아 균형을 맞췄다. #2856·#0031·#0989·#0988은 크래클 순간 피크가 커서 레이어별로 `alimiter`(attack 3~4 ms, release 70~100 ms)로 순간 피크만 정리한 뒤 RMS를 맞췄다.
3. **스테레오 공간감**: 24비트 스테레오 원본(#2856·#1880)과 넓은 상관도의 #0031(상관도 0.0)을 섞어 최종 좌우 상관도 0.60(M/S −6.1 dB)을 얻었다.
4. **심리스 루프**: 각 레이어를 3.0초 등파워 크로스페이드로 150.000초 루프로 만든 뒤 합쳤다. #0989(128초)·#0988(76초)은 각자 3초 크로스페이드 루프 후 150초로 이어 붙여 반복 주기가 서로 어긋난다.
5. **마스터링**: 통합 라우드니스 **−22.1 LUFS**, LRA 1.6 LU, True Peak **−1.7 dBFS**, 샘플 피크 −4.11 dBFS, RMS −26.46 dBFS. 클리핑 샘플 0개.
6. **인코딩**: AAC-LC, 48 kHz 스테레오, `-b:a 320k`(실측 평균 356.1 kbps), `-movflags +faststart`, 150.000초·6.40 MiB.
7. **검증**:
   - 스펙트럼: 6 kHz 이상 에너지 **26.88%**(6–10 kHz 12.53%, 10–16 kHz 10.53%, **16–20 kHz 2.87%**, 20 kHz 이상 0.94%), 99.9% 롤오프 23,004 Hz. 기존 6 kHz 롤오프 마스터(6 kHz 이상 0.02%, 16 kHz 이상 0%)와 대비된다.
   - 루프 이음새(AAC 디코딩 후): 샘플 점프 0.0441(일반 99백분위 0.1256), 2차 차분 0.1096(99.99백분위 0.9438) → 틱/팝 0. 이음새 앞뒤 100 ms RMS −27.9 dBFS 내외로 자연스럽게 이어진다(기존 마스터의 0.072 점프·99백분위 0.008 초과 문제 해소).
   - 클리핑 0, DC 오프셋 L +0.000005 / R +0.000006. 100 ms 창 최저 RMS −32.0 dBFS, 최고 −21.6 dBFS.
8. **영상-음원 관계**: 영상(38.00초)과 음원(150.00초)은 독립적으로 반복된다.


## 확인 날짜
원본 페이지·라이선스 확인 및 4K 원본·가공·검수: 2026-12-21 (Asia/Seoul). 음원 가공·검수: 2026-12-21 (Asia/Seoul).
