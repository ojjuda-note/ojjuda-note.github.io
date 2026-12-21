# window-rain · 창문 빗소리 — 출처와 가공 기록

## 결과 파일
| 파일 | 규격 | 길이 | 용량 |
|---|---|---|---|
| `video.mp4` | MP4 · H.264 High@L5.1 · yuv420p(bt709/tv) · **3840×2160** · 23.976 fps · 무음 1트랙 · faststart | 41.9169초 (1005프레임, 1주기 335프레임×3) | 62,698,393 B (59.8 MiB) · **11.96 Mbps** |
| `audio.m4a` | M4A · AAC-LC · 48 kHz 스테레오 · 320 kbps급(실측 336.6 kbps) · faststart | 150.000초 | 6,341,298 B (6.05 MiB) |

> 서빙: GitHub Releases 에셋은 302 리다이렉트, `Content-Type: application/octet-stream` + `x-content-type-options: nosniff`, `Access-Control-Allow-Origin` 없음으로 확인되어(2026-12-21, 공개 릴리스 에셋 헤더 실측) `<video crossOrigin="anonymous">`·`probe.js`(redirect:'error', video/mp4 요구)·Android `Availability`(리다이렉트 비허용, video/mp4 요구)와 호환되지 않는다. 그래서 같은 `https://ojjuda.kr/sleep/media/<id>/video.mp4` 경로에서 4K 12~13 Mbps·38~42초 심리스 루프(파일당 64 MiB 이하, GitHub 푸시 경로의 약 64~67 MB 요청 상한 안)를 Pages가 직접 서빙한다.

## 원본 영상 (실사 고정 컷 · 진짜 4K)
- 제목: **Raindrops Flowing on Glass** — "Raindrops on a window at night with blurred city lights in the background."
- 작성자: **Phil Desforges** (Pexels)
- 페이지: https://www.pexels.com/video/raindrops-flowing-on-glass-15161525/
- 내려받은 원본: https://videos.pexels.com/video-files/15161525/15161525-uhd_3840_2160_24fps.mp4
  (**3840×2160** · 23.976 fps · 383프레임 · 15.978초 · H.264 High@5.2 · 25.26 Mbps · 50,826,968 B). 이전 1080p 마스터도 같은 파일을 Lanczos로 줄여 쓰던 원본이라, 이번에는 **원본 4K 픽셀 그대로** 다시 인코딩했다(업스케일 없음).
- 라이선스: **Pexels License** — 무료 상업·비상업 이용 가능, 출처 표기 의무 없음, 개작 허용(수정 가능). 금지: 원본 그대로 재판매, 다른 스톡·배경지 플랫폼 재배포, 제품 보증 암시, 상표 사용. (https://www.pexels.com/license/, 2026-12-21 확인)
- 내용: 밤 창문 유리에 맺힌 빗방울과 위에서 아래로 흐르는 빗줄기, 뒤편 도시 불빛(보케). **카메라 고정** — 원본 0–15.9초 전체에서 특징점 템플릿 매칭 이동 0 px. 원본 자체에 빗방울 흐름의 실제 움직임이 계속 있음(프레임 차이 평균 7~9/255). 원본 6.5~6.7초(195~198프레임)에 하늘을 푸르게 비추는 짧은 번개 섬광이 원본에 들어 있으며(약 0.12초), 이전 1080p 마스터와 마찬가지로 그대로 살렸다.
- 후보 비교에서 제외한 원본들: Pexels 28911881·31042229·4458918(패닝·줌 있음), 9945249(낮·청색), 6237715(움직임 미미, 끝이 검게 페이드), Mixkit 28085 외 다수(720p 이하만 제공).

## 원본 음원 (실녹음 · 손실 없는 CC0 원본)

모든 레이어는 **BigSoundBank**(작성자 Joseph SARDIN, https://bigsoundbank.com)의 손실 없는 원본 파일을 내려받았다. 각 음원 페이지의 라이선스 표기는 `CC0 (public domain): Free and royalty-free`이며, 라이선스 안내 페이지(https://bigsoundbank.com/licenses.html)에서 **Creative Commons CC0 1.0 Universal (Public Domain Dedication)** — 상업 이용·개작·재배포 자유, 출처 표기 비의무(권장 문구: `Additional sounds: Joseph SARDIN - BigSoundBank.com`)를 2026-12-21 확인했다. 유상 스톡·유료 API·계정 로그인은 사용하지 않았다.

| 레이어 | 원본 (BigSoundBank ID · 형식) | 사용 구간 | 역할 |
|---|---|---|---|
| 유리창에 맺히는 빗방울 | #1297 [Rain on car windshield #2](https://bigsoundbank.com/rain-on-car-windshield-2-s1297.html) — 48 kHz·24-bit·모노, 84.95초 | 전체(85초 루프) | 유리에 직접 닿는 굵은 빗방울의 근경 |
| 유리창에 맺히는 빗방울 | #1290 [Rain on Puddle](https://bigsoundbank.com/rain-on-puddle-s1290.html) — 48 kHz·24-bit·모노, 77.96초 | 전체(78초 루프) | 처마 빗방울의 또렷한 고주파 디테일 |
| 창밖을 채우는 빗줄기 | #1019 [Summer Rain on Terrace](https://bigsoundbank.com/summer-rain-on-terrace-s1019.html) — 48 kHz·16-bit·스테레오, 156.72초 | 0.0–153.0초 | 창밖을 채우는 넓은 원경 빗소리 |
| 먼 천둥과 밤바람 | #1714 [Wind from inside #1](https://bigsoundbank.com/wind-from-inside-1-s1714.html) — 48 kHz·24-bit·스테레오, 112.67초 | 전체(113초 루프) | 창문 너머로 들리는 낮은 밤바람 |
| 먼 천둥과 밤바람 | #3184 [Thunder #11](https://bigsoundbank.com/thunder-11-s3184.html) — 48 kHz·24-bit·모노, 35.2초 / #3181 [Thunder #8](https://bigsoundbank.com/thunder-8-s3181.html) — 48 kHz·24-bit·모노, 41.6초 | 각 첫 구간을 22초·97초 지점에 배치 | 천천히 번지는 먼 천둥 (130 Hz 이하로 다듬어 멀리서 들리는 느낌) |

## 가공 내역

## 가공 내역

### 영상
1. **원본 4K 픽셀 그대로**: 3840×2160 원본 383프레임 전체(0–382)를 업스케일·크롭 없이 사용하고, 자연 색감 기준에 맞춰 `eq=gamma=1.12:saturation=1.06:contrast=1.02`만 적용했다(색온도 이동·딥블랙 압축 없음).
2. **2.0초(48프레임) 크로스페이드 심리스 루프**: 마지막 48프레임(335–382)을 처음 48프레임(0–47)에 `xfade=transition=fade`로 겹쳐 `cross`(48프레임) + 본체(48–334, 287프레임)로 1주기 P=335프레임(13.972초)을 만든 뒤 `-c copy`로 3번 이어 붙여 1005프레임(41.9169초)으로 만들었다. 이음새는 원본의 연속된 두 프레임(334→335)과 같은 위치다.
3. **인코딩**: libx264 2-pass, preset medium(threads 3, `rc-lookahead=10:sync-lookahead=0:bframes=3:ref=2`), **High@L5.1**, yuv420p(bt709/tv), **11.95 Mbps**(상한 18 Mbps, 버퍼 24 Mb), GOP 48, `-an`(무음 1트랙), `-movflags +faststart`. 1주기 335프레임을 2-pass로 인코딩한 뒤 같은 스트림을 `-c copy`로 3번 이어 붙였다(연결 지점이 정확한 주기 경계라 내용이 연속). 62,698,393 B(59.8 MiB)로 GitHub 푸시 요청 상한(약 64~67 MB) 안에 든다.
4. **검수**: 4K 1:1 크롭(빗방울·보케)에서 블록 노이즈 없이 물방울 윤곽이 또렷함을 눈으로 확인했다. 압축 후 인접 프레임 차이 평균(160×90)은 루프 경계 0.67–0.98/255·최종 wrap(마지막→처음) 0.98/255로 연속 구간 중앙값 1.01과 같다. 1%·50%·99% 위치 프레임과 포스터(3.0초 프레임, 1280×720 WebP)·미리보기(5초 루프, 640×360)를 새 4K 영상에 맞춰 갱신했다. `node --test tests/sleep-media.test.mjs` 통과.

### 음원
1. **레이어별 다듬기(공진 피크만 부분 보정, 6 kHz 저역통과 없음)**: 전 레이어에 초저역 정리용 `highpass=f=28~70:poles=2`만 적용했다. #1297·#1019·#1714는 공진 피크가 없어 추가 EQ를 하지 않았다. 천둥(#3184·#3181)만 멀리서 들리도록 `lowpass=f=130`·`lowpass=f=95`로 저역만 남겼다.
2. **스테레오 공간감**: 모노 원본(#1297·#1290·천둥)은 중앙에 두고, 스테레오 원본(#1019·#1714)은 미드/사이드 비를 키워(사이드 ×1.6 / ×1.7) 폭을 넓혔다. 최종 좌우 상관도 0.59(M/S −5.8 dB)으로 넓고 안정적인 공간감을 확인했다.
3. **레벨 설계**: 유리창 근경 −26.3 dBFS, 창밖 빗줄기 −24.8 dBFS, 밤바람 −37.5 dBFS, 천둥 RMS −44/−47 dBFS로 잡아 근경→원경→공기 순으로 자연스럽게 겹쳤다. #1019의 완만한 레벨 변화는 12초 이동평균(±5 dB 한도)으로 평탄화했다.
4. **심리스 루프**: 각 레이어를 3.0초 등파워(cos/sin) 크로스페이드로 150.000초 루프로 만든 뒤 합쳤다. 천둥은 루프 안(22초·97초)에 페이드 인/아웃으로 배치해 경계에 닿지 않는다.
5. **마스터링**: 통합 라우드니스 **−22.1 LUFS**, LRA 4.4 LU, True Peak **−2.8 dBFS**, 샘플 피크 −3.15 dBFS, RMS −26.28 dBFS. 클리핑 샘플 0개. 필요 시에만 미세한 리미터(`alimiter`)로 순간 피크를 잡았다.
6. **인코딩**: AAC-LC, 48 kHz 스테레오, `-b:a 320k`(실측 평균 336.6 kbps), `-movflags +faststart`, 150.000초·6.05 MiB.
7. **검증**:
   - 스펙트럼(Welch 16384): 6 kHz 이상 에너지 **12.69%**(6–10 kHz 7.83%, 10–16 kHz 3.93%, **16–20 kHz 0.56%**, 20 kHz 이상 0.36%), 99.9% 롤오프 22,863 Hz. 기존 6 kHz 롤오프 마스터(6 kHz 이상 0.11%, 16 kHz 이상 0%)와 대비된다.
   - 루프 이음새(AAC 디코딩 후): 마지막→처음 샘플 점프 0.0186(일반 샘플 점프 99백분위 0.0712), 2차 차분 0.0161(99.99백분위 0.4187) → 틱/팝 0. 이음새 앞뒤 100 ms RMS도 −29.7/−30.4 dBFS로 끊김 없음.
   - 클리핑 0, DC 오프셋 L −0.000001 / R +0.000002. 100 ms 창 최저 RMS −31.2 dBFS, 최고 −22.3 dBFS로 정적 구간 없이 연속된다.
8. **영상-음원 관계**: 영상(41.92초)과 음원(150.00초)은 독립적으로 반복된다.


## 확인 날짜
원본 페이지·라이선스 확인 및 4K 원본·가공·검수: 2026-12-21 (Asia/Seoul). 음원 가공·검수: 2026-12-21 (Asia/Seoul).
