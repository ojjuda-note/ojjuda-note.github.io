# window-rain · 창문 빗소리 — 출처와 가공 기록

## 결과 파일
| 파일 | 규격 | 길이 | 용량 |
|---|---|---|---|
| `video.mp4` | MP4 · H.264 High@L5.1 · yuv420p(bt709/tv) · **3840×2160** · 23.976 fps · 무음 1트랙 · faststart | 41.9169초 (1005프레임, 1주기 335프레임×3) | 62,698,393 B (59.8 MiB) · **11.96 Mbps** |
| `audio.m4a` | M4A · AAC-LC · 48 kHz 스테레오 · 320 kbps급(실측 352.0 kbps) · faststart | 150.000초 | 6,629,299 B (6.32 MiB) |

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

## 원본 음원 (실녹음 · 손실 없는 CC0 원본 · 2겹 구성)

2026-12-21 2겹 리마스터에서는 주인공인 **유리창 빗방울**과 보조인 **은은한 실내 빗소리 울림**만 남기고, 먼 천둥(#3184 Thunder #11·#3181 Thunder #8)과 창밖 밤바람 레이어를 걷어 냈다.

모든 레이어는 기존 마스터와 같은 **BigSoundBank**(작성자 Joseph SARDIN, https://bigsoundbank.com)의 손실 없는 원본 파일을 그대로 재사용했다. 각 음원 페이지의 라이선스 표기는 `CC0 (public domain): Free and royalty-free`이며, 라이선스 안내 페이지(https://bigsoundbank.com/licenses.html)에서 **Creative Commons CC0 1.0 Universal (Public Domain Dedication)** — 상업 이용·개작·재배포 자유, 출처 표기 비의무(권장 문구: `Additional sounds: Joseph SARDIN - BigSoundBank.com`)를 2026-12-21 확인했다. 유상 스톡·유료 API·계정 로그인은 사용하지 않았다.

| 레이어 | 원본 (BigSoundBank ID · 형식) | 사용 구간 | 역할 |
|---|---|---|---|
| 유리창에 부딪히는 또렷한 빗방울 (주인공) | #1297 [Rain on car windshield #2](https://bigsoundbank.com/rain-on-car-windshield-2-s1297.html) — 48 kHz·24-bit·모노, 84.95초 / #1290 [Rain on Puddle](https://bigsoundbank.com/rain-on-puddle-s1290.html) — 48 kHz·24-bit·모노, 77.96초 | 전체(85초·78초 루프를 150초로 이어 붙임) | 유리에 직접 닿는 굵은 빗방울의 근경과 물웅덩이 빗방울의 또렷한 고주파 디테일 |
| 은은한 실내 빗소리 울림 (보조) | #1019 [Summer Rain on Terrace](https://bigsoundbank.com/summer-rain-on-terrace-s1019.html) — 48 kHz·16-bit·스테레오, 156.72초 / #1714 [Wind from inside #1](https://bigsoundbank.com/wind-from-inside-1-s1714.html) — 48 kHz·24-bit·스테레오, 112.67초 | #1019 0.0–153.0초, #1714 전체(113초 루프) | 창밖을 채우는 빗줄기의 포근한 몸체와 창문 안쪽 실내 공기의 낮은 울림 |

## 가공 내역

## 가공 내역

### 영상
1. **원본 4K 픽셀 그대로**: 3840×2160 원본 383프레임 전체(0–382)를 업스케일·크롭 없이 사용하고, 자연 색감 기준에 맞춰 `eq=gamma=1.12:saturation=1.06:contrast=1.02`만 적용했다(색온도 이동·딥블랙 압축 없음).
2. **2.0초(48프레임) 크로스페이드 심리스 루프**: 마지막 48프레임(335–382)을 처음 48프레임(0–47)에 `xfade=transition=fade`로 겹쳐 `cross`(48프레임) + 본체(48–334, 287프레임)로 1주기 P=335프레임(13.972초)을 만든 뒤 `-c copy`로 3번 이어 붙여 1005프레임(41.9169초)으로 만들었다. 이음새는 원본의 연속된 두 프레임(334→335)과 같은 위치다.
3. **인코딩**: libx264 2-pass, preset medium(threads 3, `rc-lookahead=10:sync-lookahead=0:bframes=3:ref=2`), **High@L5.1**, yuv420p(bt709/tv), **11.95 Mbps**(상한 18 Mbps, 버퍼 24 Mb), GOP 48, `-an`(무음 1트랙), `-movflags +faststart`. 1주기 335프레임을 2-pass로 인코딩한 뒤 같은 스트림을 `-c copy`로 3번 이어 붙였다(연결 지점이 정확한 주기 경계라 내용이 연속). 62,698,393 B(59.8 MiB)로 GitHub 푸시 요청 상한(약 64~67 MB) 안에 든다.
4. **검수**: 4K 1:1 크롭(빗방울·보케)에서 블록 노이즈 없이 물방울 윤곽이 또렷함을 눈으로 확인했다. 압축 후 인접 프레임 차이 평균(160×90)은 루프 경계 0.67–0.98/255·최종 wrap(마지막→처음) 0.98/255로 연속 구간 중앙값 1.01과 같다. 1%·50%·99% 위치 프레임과 포스터(3.0초 프레임, 1280×720 WebP)·미리보기(5초 루프, 640×360)를 새 4K 영상에 맞춰 갱신했다. `node --test tests/sleep-media.test.mjs` 통과.

### 음원 (2026-12-21 2겹 위주 리마스터)
1. **레이어별 다듬기(6 kHz 저역통과 없음)**: #1297 `highpass=f=60:poles=2` + 1.0 ms 원형 Haas 디코릴레이션(g 0.60), #1290 `highpass=f=70:poles=2` + 0.9 ms·g 0.55. #1019 `highpass=f=40:poles=2` + 10초 이동평균 레벨 평탄화(±3.5 dB) + M/S 측 1.8배. #1714 `highpass=f=30:poles=2,lowpass=f=450:poles=2`(실내 울림의 낮은 공기만) + 측 1.5배.
2. **2겹 믹스**: 주인공 유리창 빗방울 −24.5 dBFS RMS(#1297 −26.0, #1290 −30.0), 보조 은은한 실내 빗소리 울림 −29.0 dBFS RMS(#1019 −29.5, #1714 −38.0). 기존 3겹(유리창 −26.3, 창밖 빗줄기 −24.8, 밤바람·천둥 −37.5/−44)의 창밖·천둥 층을 덜어 내고 근경 빗방울을 주인공으로 세웠다.
3. **스테레오 공간감**: 최종 좌우 상관도 0.62(M/S −5.6 dB).
4. **심리스 루프**: 각 레이어를 3.0초 등파워(cos/sin) 크로스페이드로 150.000초 루프로 만들었다. 150초보다 짧은 #1297(85초)·#1290(78초)·#1714(113초)은 먼저 3초 크로스페이드 루프로 만든 뒤 150초로 이어 붙였다. 리미터 지연이 마스터 첫 샘플을 0으로 만드는 콜드 스타트를 막기 위해, 믹스를 앞뒤 1초씩 원형으로 이어 붙인 확장 버퍼에서 마스터한 뒤 필터 지연만큼 정렬해 잘라 내어 이음새가 끊기지 않는다.
5. **마스터링**: 통합 라우드니스 **−22.2 LUFS**, LRA 2.3 LU, True Peak **−4.2 dBFS**, RMS −26.3 dBFS. 클리핑 샘플 0개.
6. **인코딩**: AAC-LC, 48 kHz 스테레오, `-b:a 320k`(실측 평균 352.0 kbps), `-movflags +faststart`, 150.000초·6,629,299 B(6.32 MiB).
7. **검증**:
   - 스펙트럼(AAC 디코딩 후): 6 kHz 이상 에너지 **−8.6 dB**(6–10 kHz 8.59%, 10–16 kHz 4.84%, 16–20 kHz 0.47%, 20 kHz 이상 0.18%), 16 kHz+ 공기감 **−19.0 dB**, 99.9% 롤오프 21,627 Hz — 6 kHz 롤오프 없음(테스트 기준 −20 dB / −35 dB 통과).
   - 루프 이음새(AAC 디코딩 후): 마지막→처음 샘플 점프 0.0274(일반 샘플 점프 99백분위 0.0968 이내), 2차 차분 0.0442(99.99백분위 0.482) → 틱/팝 0. 이음새 앞뒤 RMS도 −28.5 dBFS로 자연스럽게 이어진다.
   - 클리핑 0, DC 오프셋 ±1×10⁻⁶ 이내. 100 ms 창 최저 RMS −30.3 dBFS, 최고 −23.3 dBFS로 정적 구간이 없다.
8. **영상-음원 관계**: 영상(41.92초)과 음원(150.00초)은 독립적으로 반복된다.

## 확인 날짜
원본 페이지·라이선스 확인 및 가공·검수: 2026-12-21 (Asia/Seoul). 2겹 위주 음원 리마스터·검수: 2026-12-21 (Asia/Seoul).
