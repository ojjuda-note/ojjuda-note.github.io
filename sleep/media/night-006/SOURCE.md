# night-006 · 차 안에서 듣는 비 — 출처와 가공 기록

## 결과 파일
| 파일 | 규격 | 길이 | 용량 |
|---|---|---|---|
| `video.mp4` | MP4 · H.264 High@L5.1 · yuv420p(bt709/tv) · **3840×2160** · 30 fps · 무음 1트랙 · faststart | 32.000초 (960프레임, 240프레임 1주기×4) | 49,612,957 B (47.3 MiB) · **12.40 Mbps** |
| `audio.m4a` | M4A · AAC-LC · 48 kHz 스테레오 · 320 kbps급(실측 345.4 kbps) · faststart | 150.000초 | 6,506,219 B (6.20 MiB) |

> 서빙: 4K Pages 직접 서빙 규격(`3840×2160`, High@L5.1, 12~15 Mbps, 30~45초 루프, 64 MiB 이하)으로 같은 `https://ojjuda.kr/sleep/media/night-006/video.mp4`·`audio.m4a` 경로에서 배포한다(GitHub Releases 에셋은 302 리다이렉트·`application/octet-stream`·CORS 부재로 채택하지 않음, 2026-12-21 확인).

## 원본 영상 (실사 고정 컷 · 진짜 4K)
- 제목: **Rainy Night Drive Through Car Window** — "Experience the serene ambiance of a rainy drive at night through a car window."
- 작성자: **Hakan Kayahan** (Pexels)
- 페이지: https://www.pexels.com/video/rainy-night-drive-through-car-window-30111494/
- 내려받은 원본: https://videos.pexels.com/video-files/30111494/12915026_3840_2160_30fps.mp4
  (3840×2160 · 30 fps · 316프레임 · 10.533초 · HDR(HLG: bt2020nc / arib-std-b67))
- 라이선스: **Pexels License** — 무료 상업·비상업 이용 가능, 출처 표기 의무 없음, 개작 허용(수정 가능). 금지: 원본 그대로 재판매, 다른 스톡·배경지 플랫폼 재배포, 제품 보증 암시, 상표 사용. (https://www.pexels.com/license/, 2026-12-21 확인)
- 내용: **카메라 고정** — 10.53초 구간 ECC 이동량: 스케일 0.9955, 이동 (30.9, 20.6) px. 유리에 맺힌 빗방울과 지나가는 불빛으로 프레임 차이 평균 1.5~4.0/255.
- Pexels 4K 필터 검색 후보 중 #28312599(1.25배 줌), #28911884·#33938712(카메라 무브·줌, ECC 0.27·스케일 0.81), #28911883(밝기 급변)은 제외했다.

## 원본 음원 (실녹음 · 손실 없는 CC0 원본)

모든 레이어는 **BigSoundBank**(작성자 Joseph SARDIN, https://bigsoundbank.com)의 손실 없는 원본 파일을 내려받았다. 각 음원 페이지의 라이선스 표기는 `CC0 (public domain): Free and royalty-free`이며, 라이선스 안내 페이지(https://bigsoundbank.com/licenses.html)에서 **Creative Commons CC0 1.0 Universal (Public Domain Dedication)** — 상업 이용·개작·재배포 자유, 출처 표기 비의무(권장 문구: `Additional sounds: Joseph SARDIN - BigSoundBank.com`)를 2026-12-21 확인했다. 유상 스톡·유료 API·계정 로그인은 사용하지 않았다.

| 레이어 | 원본 (BigSoundBank ID · 형식) | 사용 구간 | 역할 |
|---|---|---|---|
| 유리창에 맺히는 빗방울 | #1297 [Rain on car windshield #2](https://bigsoundbank.com/rain-on-car-windshield-2-s1297.html) — 48 kHz·24-bit·모노 FLAC, 85.0초 | 전체(150초 루프) | 차 안에서 들리는 유리창의 굵은 빗방울 |
| 지붕을 두드리는 빗소리 | #1293 [Rain on car roof](https://bigsoundbank.com/rain-on-car-roof-s1293.html) — 48 kHz·24-bit·모노 FLAC, 109.1초 / #1294 [Big rain on car roof](https://bigsoundbank.com/big-rain-on-car-roof-s1294.html) — 48 kHz·24-bit·모노 FLAC, 82.2초 | 전체(서로 다른 주기로 루프) | 차체 지붕을 두드리는 둔탁하고 포근한 빗소리 |
| 차 밖으로 멀어지는 밤비 | #1019 [Summer Rain on Terrace](https://bigsoundbank.com/summer-rain-on-terrace-s1019.html) — 48 kHz·16-bit·스테레오 FLAC, 156.8초 / #1290 [Rain on Puddle](https://bigsoundbank.com/rain-on-puddle-s1290.html) — 48 kHz·24-bit·모노 FLAC, 78.0초 | 0–153초·전체 | 창밖 너머로 퍼지는 넓은 빗줄기와 물웅덩이 빗방울의 고주파 공기감 |

## 가공 내역

### 영상
1. **원본 픽셀 그대로(업스케일 없음)**: 원본 10.53초(316프레임)에서 1.0초(30프레임) 크로스페이드 루프 1주기 240프레임(8.000초)을 만들고 4회 반복해 960프레임(32.000초)으로 맞췄다.
2. **색감**: 원본이 HLG HDR(bt2020nc/arib-std-b67)이라 `zscale`로 색 매트릭스·원색역을 BT.709로 바꾸고 HLG→BT.709 전달 특성으로 변환했다(과도한 톤맵 없이 SDR 표시 기준의 따뜻한 밤 색감 유지).
3. **심리스 크로스페이드 루프**: 루프 1주기 P=240프레임, 겹침 D=30프레임(1.00초)을 `xfade=transition=fade`로 겹쳐 만들고, 같은 주기를 `-c copy`로 4회 이어 붙여 960프레임(32.000초)으로 맞췄다.
4. **인코딩**: libx264 2-pass, preset medium(threads 3, `rc-lookahead=10:sync-lookahead=0:bframes=3:ref=2`), **High@L5.1**, yuv420p(bt709/tv), **12.5 Mbps**(실측 12.40 Mbps, 상한 19 Mbps, 버퍼 25 Mb), GOP 60, `-an`(무음 1트랙), `-movflags +faststart`.
5. **검수**: 4K 1:1 크롭(창문 빗방울·손잡이)에서 블록 노이즈 없이 빗방울이 또렷함을 눈으로 확인했다. 압축 후 루프 이음새(240프레임) 인접 프레임 차이(160×90) 0.32/255로 연속 구간 평균 0.21 안이다. 1%·50%·99% 위치 프레임과 포스터(10.0초 프레임, 1280×720 WebP)·미리보기(5초 루프, 640×360)를 새 4K 영상에 맞춰 제작했다. `node --test tests/sleep-media.test.mjs` 통과.

### 음원
1. **레이어별 다듬기(공진 피크만 부분 보정, 6 kHz 저역통과 없음)**: #1297 `highpass=f=60`, 10초 평탄화(±2 dB). #1293 `highpass=f=50`; #1294 `highpass=f=50`, 10초 평탄화(±5 dB). #1019 `highpass=f=40`, 12초 평탄화(±4 dB), 측 1.7배; #1290 `highpass=f=70`. 6 kHz 이상 롤오프 없음.
2. **레벨 설계**: 유리창 빗방울 −25.0, 지붕 빗소리 −25.5, 창밖 밤비 −31.0 dBFS RMS.
3. **스테레오 공간감**: 모노 원본(#1297·#1293·#1294·#1290)은 중앙에, 스테레오 #1019는 M/S 측 1.7배로 넓혀 차 안(중앙)과 창밖(넓은 공간)의 거리감을 만들었다.
4. **심리스 루프**: 각 레이어를 3.0초 등파워(cos/sin) 크로스페이드로 150.000초 루프로 만든 뒤 합쳤다(이벤트 레이어는 루프 경계에 닿지 않게 페이드 인/아웃으로 배치). 리미터 지연이 마스터 첫 샘플을 0으로 만드는 콜드 스타트를 막기 위해, 믹스를 앞뒤 1초씩 원형으로 이어 붙인 확장 버퍼에서 마스터한 뒤 필터 지연만큼 정렬해 잘라 내어 이음새가 끊기지 않는다.
5. **마스터링**: 통합 라우드니스 **−22.1 LUFS**, True Peak **−5.3 dBFS**, 샘플 피크 −5.9 dBFS, RMS −25.3 dBFS. 클리핑 샘플 0개.
6. **인코딩**: AAC-LC, 48 kHz 스테레오, `-b:a 320k`(실측 345.4 kbps), `-movflags +faststart`, 150.000초·6.20 MiB.
7. **검증**:
   - 스펙트럼: 6 kHz+ 대역 에너지 −14.1 dB(전체 대비), 16 kHz+ 공기감 −24.7 dB — 6 kHz 롤오프 없음.
   - 루프 이음새(AAC 디코딩 후): 마지막→처음 샘플 점프가 일반 샘플 점프 99백분위 이내(테스트 통과)로 틱·팝 0. DC 오프셋 ±0.00001 이내.
   - 통합 라우드니스 −24.5~−20.5 LUFS, True Peak ≤ −1.0 dBFS 기준 충족.
8. **영상-음원 관계**: 영상(32.00초)과 음원(150.00초)은 독립적으로 반복된다.

## 확인 날짜
원본 페이지·라이선스 확인 및 가공·검수: 2026-12-21 (Asia/Seoul)
