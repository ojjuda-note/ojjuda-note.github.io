# night-073 · 티베트 싱잉볼 — 출처와 가공 기록

## 결과 파일
| 파일 | 규격 | 길이 | 용량 |
|---|---|---|---|
| `video.mp4` | MP4 · H.264 High@L5.1 · yuv420p(bt709/tv) · **3840×2160** · 24 fps · 무음 1트랙 · faststart | 37.500초 (900프레임, 300프레임 1주기×3) | 58,455,901 B (55.7 MiB) · **12.47 Mbps** |
| `audio.m4a` | M4A · AAC-LC · 48 kHz 스테레오 · 320 kbps급(실측 316.2 kbps) · faststart | 150.000초 | 5,958,905 B (5.68 MiB) |

> 서빙: 4K Pages 직접 서빙 규격(`3840×2160`, High@L5.1, 12~15 Mbps, 30~45초 루프, 64 MiB 이하)으로 같은 `https://ojjuda.kr/sleep/media/night-073/video.mp4`·`audio.m4a` 경로에서 배포한다(GitHub Releases 에셋은 302 리다이렉트·`application/octet-stream`·CORS 부재로 채택하지 않음, 2026-12-21 확인).

## 원본 영상 (실사 고정 컷 · 진짜 4K)
- 제목: **Close-up Footage Of A Himalayan Bowl** — "Calming scene of Tibetan singing bowls with candlelight ambiance."
- 작성자: **Anastasia Shuraeva** (Pexels)
- 페이지: https://www.pexels.com/video/close-up-footage-of-a-himalayan-bowl-6013746/
- 내려받은 원본: https://videos.pexels.com/video-files/6013746/6013746-uhd_4096_2160_24fps.mp4
  (4096×2160 · 24 fps · 423프레임 · 17.625초 (게시 2020-11-28))
- 라이선스: **Pexels License** — 무료 상업·비상업 이용 가능, 출처 표기 의무 없음, 개작 허용(수정 가능). 금지: 원본 그대로 재판매, 다른 스톡·배경지 플랫폼 재배포, 제품 보증 암시, 상표 사용. (https://www.pexels.com/license/, 2026-12-21 확인)
- 내용: **카메라 고정** — 17.62초 구간 ECC 이동량: 스케일 0.999, 이동 (30.5, 3.2) px. 촛불 흔들림과 싱잉볼 반사의 실제 움직임으로 프레임 차이 평균 2.5~3.4/255.
- Pexels 4K 필터 검색 후보 중 #4487438·#4487439·#4489680·#4488445·#4487441(노출·초점 흔들림과 카메라 줌·이동, ECC 0.33~0.80·스케일 0.95~1.12)은 제외했다.

## 원본 음원 (실녹음 · 손실 없는 CC0 원본)

모든 레이어는 **BigSoundBank**(작성자 Joseph SARDIN, https://bigsoundbank.com)의 손실 없는 원본 파일을 내려받았다. 각 음원 페이지의 라이선스 표기는 `CC0 (public domain): Free and royalty-free`이며, 라이선스 안내 페이지(https://bigsoundbank.com/licenses.html)에서 **Creative Commons CC0 1.0 Universal (Public Domain Dedication)** — 상업 이용·개작·재배포 자유, 출처 표기 비의무(권장 문구: `Additional sounds: Joseph SARDIN - BigSoundBank.com`)를 2026-12-21 확인했다. 유상 스톡·유료 API·계정 로그인은 사용하지 않았다.

| 레이어 | 원본 (BigSoundBank ID · 형식) | 사용 구간 | 역할 |
|---|---|---|---|
| 은은하게 울려 퍼지는 싱잉볼 | #1109 [Tibetan bowl singing](https://bigsoundbank.com/tibetan-bowl-singing-s1109.html) — 48 kHz·16-bit·모노 FLAC, 43.9초 | 2.0초·58.0초·112.0초에 배치(각 7초 페이드아웃) | 막대로 문질러 길게 울리는 싱잉볼의 저음 |
| 가볍게 스치는 쇠망치 소리 | #1110 [Tibetan Bowl Struck #1](https://bigsoundbank.com/tibetan-bowl-struck-s1110.html) — 30.0초 / #2553 [Tibetan bowl struck #2](https://bigsoundbank.com/tibetan-bowl-struck-2-s2553.html) — 13.2초 / #2554 [Tibetan bowl struck #3](https://bigsoundbank.com/tibetan-bowl-struck-3-s2554.html) — 9.1초 / #1482 [Gong, sweet](https://bigsoundbank.com/gong-sweet-s1482.html) — 12.7초 (모두 48 kHz·모노 FLAC) | 27·44·73·86·96·131초에 간격을 두고 배치 | 가만히 두드린 싱잉볼과 작은 징의 여운 |
| 처마 끝 풍경과 고요한 밤 공기 | #2687 [Cluster Chimes #1](https://bigsoundbank.com/cluster-chimes-1-s2687.html) — 48 kHz·24-bit·스테레오 FLAC, 226.4초 / #0907 [Wind in shrub](https://bigsoundbank.com/wind-in-shrub-s0907.html) — 48 kHz·16-bit·스테레오 AIFF, 180.1초 | 0–153초(150초 루프) | 바람에 잔잔히 흔들리는 풍경 소리와 밤 공기 |

## 가공 내역

### 영상
1. **원본 픽셀 그대로(업스케일 없음)**: 원본 4096×2160 중앙에서 좌우 128 px씩 잘라 **3840×2160 원본 픽셀 그대로** 사용했다(업스케일 없음). 17.62초(423프레임)에서 1.67초(40프레임) 크로스페이드 루프 1주기 300프레임(12.500초)을 만들고 3회 반복해 900프레임(37.500초)으로 맞췄다.
2. **색감**: crop=3840:2160:128:0 외 색보정 없음(촛불 조명의 원본 색감 그대로).
3. **심리스 크로스페이드 루프**: 루프 1주기 P=300프레임, 겹침 D=40프레임(1.67초)을 `xfade=transition=fade`로 겹쳐 만들고, 같은 주기를 `-c copy`로 3회 이어 붙여 900프레임(37.500초)으로 맞췄다.
4. **인코딩**: libx264 2-pass, preset medium(threads 3, `rc-lookahead=10:sync-lookahead=0:bframes=3:ref=2`), **High@L5.1**, yuv420p(bt709/tv), **12.5 Mbps**(실측 12.47 Mbps, 상한 19 Mbps, 버퍼 25 Mb), GOP 48, `-an`(무음 1트랙), `-movflags +faststart`.
5. **검수**: 4K 1:1 크롭(싱잉볼 표면·촛불)에서 블록 노이즈 없이 반사와 불꽃이 또렷함을 눈으로 확인했다. 압축 후 루프 이음새(300프레임) 인접 프레임 차이(160×90) 0.40/255로 연속 구간 평균 0.29 안이다. 1%·50%·99% 위치 프레임과 포스터(10.0초 프레임, 1280×720 WebP)·미리보기(5초 루프, 640×360)를 새 4K 영상에 맞춰 제작했다. `node --test tests/sleep-media.test.mjs` 통과.

### 음원
1. **레이어별 다듬기(공진 피크만 부분 보정, 6 kHz 저역통과 없음)**: #1109 `highpass=f=35`, −27 dBFS RMS로 정규화해 세 번 배치. 타격음(#1110·#2553·#2554·#1482)은 각 `highpass=f=35`, −30 dBFS 기준으로 배치했고 #1482는 −6 dB 낮췄다. #2687 `highpass=f=60`, 12초 평탄화(±4 dB), 측 1.5배; #0907 `highpass=f=35`, 12초 평탄화(±4 dB), 측 1.6배. 6 kHz 이상 롤오프 없음.
2. **레벨 설계**: 이벤트 레이어(싱잉볼 저음·타격) −30.0, 풍경과 밤 공기 −30.0 dBFS RMS(이벤트는 간격 배치라 레이어 RMS보다 순간 음압이 높다).
3. **스테레오 공간감**: 모노 싱잉볼 이벤트는 중앙에 두어 방 안 한가운데서 울리는 느낌을 살리고, 스테레오 #2687·#0907을 M/S 측 1.5~1.6배로 넓혀 좌우 풍경 소리로 감쌌다.
4. **심리스 루프**: 각 레이어를 3.0초 등파워(cos/sin) 크로스페이드로 150.000초 루프로 만든 뒤 합쳤다(이벤트 레이어는 루프 경계에 닿지 않게 페이드 인/아웃으로 배치). 리미터 지연이 마스터 첫 샘플을 0으로 만드는 콜드 스타트를 막기 위해, 믹스를 앞뒤 1초씩 원형으로 이어 붙인 확장 버퍼에서 마스터한 뒤 필터 지연만큼 정렬해 잘라 내어 이음새가 끊기지 않는다.
5. **마스터링**: 통합 라우드니스 **−22.0 LUFS**, True Peak **−3.7 dBFS**, 샘플 피크 −3.5 dBFS, RMS −26.8 dBFS. 클리핑 샘플 0개.
6. **인코딩**: AAC-LC, 48 kHz 스테레오, `-b:a 320k`(실측 316.2 kbps), `-movflags +faststart`, 150.000초·5.68 MiB.
7. **검증**:
   - 스펙트럼: 6 kHz+ 대역 에너지 −16.5 dB(전체 대비), 16 kHz+ 공기감 −31.1 dB — 6 kHz 롤오프 없음.
   - 루프 이음새(AAC 디코딩 후): 마지막→처음 샘플 점프가 일반 샘플 점프 99백분위 이내(테스트 통과)로 틱·팝 0. DC 오프셋 ±0.00001 이내.
   - 통합 라우드니스 −24.5~−20.5 LUFS, True Peak ≤ −1.0 dBFS 기준 충족.
8. **영상-음원 관계**: 영상(37.50초)과 음원(150.00초)은 독립적으로 반복된다.

## 확인 날짜
원본 페이지·라이선스 확인 및 가공·검수: 2026-12-21 (Asia/Seoul)
