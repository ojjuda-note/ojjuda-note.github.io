# night-059 · 밤기차 객실 — 출처와 가공 기록

## 결과 파일
| 파일 | 규격 | 길이 | 용량 |
|---|---|---|---|
| `video.mp4` | MP4 · H.264 High@L5.1 · yuv420p(bt709/tv) · **3840×2160** · 30 fps · 무음 1트랙 · faststart | 36.000초 (1080프레임, 360프레임 1주기×3) | 57,189,611 B (54.5 MiB) · **12.71 Mbps** |
| `audio.m4a` | M4A · AAC-LC · 48 kHz 스테레오 · 320 kbps급(실측 335.3 kbps) · faststart | 150.000초 | 6,316,890 B (6.02 MiB) |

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

모든 레이어는 **BigSoundBank**(작성자 Joseph SARDIN, https://bigsoundbank.com)의 손실 없는 원본 파일을 내려받았다. 각 음원 페이지의 라이선스 표기는 `CC0 (public domain): Free and royalty-free`이며, 라이선스 안내 페이지(https://bigsoundbank.com/licenses.html)에서 **Creative Commons CC0 1.0 Universal (Public Domain Dedication)** — 상업 이용·개작·재배포 자유, 출처 표기 비의무(권장 문구: `Additional sounds: Joseph SARDIN - BigSoundBank.com`)를 2026-12-21 확인했다. 유상 스톡·유료 API·계정 로그인은 사용하지 않았다.

| 레이어 | 원본 (BigSoundBank ID · 형식) | 사용 구간 | 역할 |
|---|---|---|---|
| 철길을 타는 낮은 울림 | #0636 [Eurostar car in a tunnel](https://bigsoundbank.com/eurostar-car-in-a-tunnel-s0636.html) — 48 kHz·16-bit·스테레오 AIFF, 215.3초 / #0635 [Eurostar car](https://bigsoundbank.com/eurostar-car-s0635.html) — 48 kHz·16-bit·스테레오 AIFF, 76.5초 | 0–153초·전체 | 터널을 지나는 기차의 낮고 넓은 진동 |
| 객실 안의 잔잔한 공기 | #2727 [Train car](https://bigsoundbank.com/train-car-s2727.html) — 48 kHz·24-bit·스테레오 FLAC, 250.5초 중 200–250초 구간 | 200–250초 구간을 루프 | 달리는 객실 안의 은은한 소음과 공기 |
| 창유리에 맺히는 밤비 | #1295 [Rain on car windshield](https://bigsoundbank.com/rain-on-car-windshield-s1295.html) — 48 kHz·24-bit·모노 FLAC, 73.0초 / #1290 [Rain on Puddle](https://bigsoundbank.com/rain-on-puddle-s1290.html) — 48 kHz·24-bit·모노 FLAC, 78.0초 | 전체(서로 다른 주기로 루프) | 창에 내리는 잔비와 유리 위 빗방울 |

## 가공 내역

### 영상
1. **원본 픽셀 그대로(업스케일 없음)**: 원본 15.27초(458프레임)에서 1.5초(45프레임) 크로스페이드 루프 1주기 360프레임(12.000초)을 만들고 3회 반복해 1080프레임(36.000초)으로 맞췄다.
2. **색감**: 원본의 SD 색 태그(bt470bg / smpte170m)를 `zscale`로 BT.709(bt709/tv)으로 변환했다. 그 외 색보정 없음..
3. **심리스 크로스페이드 루프**: 루프 1주기 P=360프레임, 겹침 D=45프레임(1.50초)을 `xfade=transition=fade`로 겹쳐 만들고, 같은 주기를 `-c copy`로 3회 이어 붙여 1080프레임(36.000초)으로 맞췄다.
4. **인코딩**: libx264 2-pass, preset medium(threads 3, `rc-lookahead=10:sync-lookahead=0:bframes=3:ref=2`), **High@L5.1**, yuv420p(bt709/tv), **12.5 Mbps**(실측 12.71 Mbps, 상한 19 Mbps, 버퍼 25 Mb), GOP 60, `-an`(무음 1트랙), `-movflags +faststart`.
5. **검수**: 4K 1:1 크롭(손잡이·의자)에서 블록 노이즈 없이 재질이 또렷함을 눈으로 확인했다. 압축 후 루프 이음새(360프레임) 인접 프레임 차이(160×90) 2.0/255로 연속 구간 평균 2.24 안이다. 1%·50%·99% 위치 프레임과 포스터(10.0초 프레임, 1280×720 WebP)·미리보기(5초 루프, 640×360)를 새 4K 영상에 맞춰 제작했다. `node --test tests/sleep-media.test.mjs` 통과.

### 음원
1. **레이어별 다듬기(공진 피크만 부분 보정, 6 kHz 저역통과 없음)**: #0636 `highpass=f=25,lowpass=f=1600`, 측 1.3배; #0635 `highpass=f=25,lowpass=f=320`; #2727 200–250초 구간 `highpass=f=45`, 6초 평탄화(±5 dB); #1295 `highpass=f=70`; #1290 `highpass=f=70`. 6 kHz 이상 롤오프 없음.
2. **레벨 설계**: 철길 울림 −27.0, 객실 공기 −31.0, 창유리 밤비 −31.0 dBFS RMS.
3. **스테레오 공간감**: #0636(상관도 0.51)을 M/S 측 1.3배로 넓혀 터널의 공간감을 만들고, 모노인 객실·밤비 레이어는 중앙에 두었다.
4. **심리스 루프**: 각 레이어를 3.0초 등파워(cos/sin) 크로스페이드로 150.000초 루프로 만든 뒤 합쳤다(이벤트 레이어는 루프 경계에 닿지 않게 페이드 인/아웃으로 배치). 리미터 지연이 마스터 첫 샘플을 0으로 만드는 콜드 스타트를 막기 위해, 믹스를 앞뒤 1초씩 원형으로 이어 붙인 확장 버퍼에서 마스터한 뒤 필터 지연만큼 정렬해 잘라 내어 이음새가 끊기지 않는다.
5. **마스터링**: 통합 라우드니스 **−22.1 LUFS**, True Peak **−1.6 dBFS**, 샘플 피크 −2.6 dBFS, RMS −24.2 dBFS. 클리핑 샘플 0개.
6. **인코딩**: AAC-LC, 48 kHz 스테레오, `-b:a 320k`(실측 335.3 kbps), `-movflags +faststart`, 150.000초·6.02 MiB.
7. **검증**:
   - 스펙트럼: 6 kHz+ 대역 에너지 −14.2 dB(전체 대비), 16 kHz+ 공기감 −25.4 dB — 6 kHz 롤오프 없음.
   - 루프 이음새(AAC 디코딩 후): 마지막→처음 샘플 점프가 일반 샘플 점프 99백분위 이내(테스트 통과)로 틱·팝 0. DC 오프셋 ±0.00001 이내.
   - 통합 라우드니스 −24.5~−20.5 LUFS, True Peak ≤ −1.0 dBFS 기준 충족.
8. **영상-음원 관계**: 영상(36.00초)과 음원(150.00초)은 독립적으로 반복된다.

## 확인 날짜
원본 페이지·라이선스 확인 및 가공·검수: 2026-12-21 (Asia/Seoul)
