# night-047 · 벽난로 장작 — 출처와 가공 기록

## 결과 파일
| 파일 | 규격 | 길이 | 용량 |
|---|---|---|---|
| `video.mp4` | MP4 · H.264 High@L5.1 · yuv420p(bt709/tv) · **3840×2160** · 25 fps · 무음 1트랙 · faststart | 36.000초 (900프레임, 450프레임 1주기×2) | 56,394,513 B (53.8 MiB) · **12.53 Mbps** |
| `audio.m4a` | M4A · AAC-LC · 48 kHz 스테레오 · 320 kbps급(실측 361.9 kbps) · faststart | 150.000초 | 6,814,736 B (6.50 MiB) |

> 서빙: 4K Pages 직접 서빙 규격(`3840×2160`, High@L5.1, 12~15 Mbps, 30~45초 루프, 64 MiB 이하)으로 같은 `https://ojjuda.kr/sleep/media/night-047/video.mp4`·`audio.m4a` 경로에서 배포한다(GitHub Releases 에셋은 302 리다이렉트·`application/octet-stream`·CORS 부재로 채택하지 않음, 2026-12-21 확인).

## 원본 영상 (실사 고정 컷 · 진짜 4K)
- 제목: **Fire Burning in a Fireplace** — "A cozy fireplace with flames and burning logs providing warmth and heat."
- 작성자: **MART PRODUCTION** (Pexels)
- 페이지: https://www.pexels.com/video/fire-burning-in-a-fireplace-7330824/
- 내려받은 원본: https://videos.pexels.com/video-files/7330824/7330824-uhd_3840_2160_25fps.mp4
  (3840×2160 · 25 fps · 643프레임 · 25.720초)
- 라이선스: **Pexels License** — 무료 상업·비상업 이용 가능, 출처 표기 의무 없음, 개작 허용(수정 가능). 금지: 원본 그대로 재판매, 다른 스톡·배경지 플랫폼 재배포, 제품 보증 암시, 상표 사용. (https://www.pexels.com/license/, 2026-12-21 확인)
- 내용: **카메라 고정(근접)** — 25.72초 구간 ECC 이동량: 스케일 0.987, 이동 (−16.5, −14.9) px. 장작 불꽃의 실제 움직임으로 프레임 차이 평균 9.3~13.0/255.
- Pexels 4K 필터 검색 후보 중 #40576579(밝은 실내 우드스토브로 벽·타일이 드러남), #17158112(평균 휘도 9/255로 너무 어둠), #14158004(카메라 무브)는 제외했다.

## 원본 음원 (실녹음 · 손실 없는 CC0 원본)

모든 레이어는 **BigSoundBank**(작성자 Joseph SARDIN, https://bigsoundbank.com)의 손실 없는 원본 파일을 내려받았다. 각 음원 페이지의 라이선스 표기는 `CC0 (public domain): Free and royalty-free`이며, 라이선스 안내 페이지(https://bigsoundbank.com/licenses.html)에서 **Creative Commons CC0 1.0 Universal (Public Domain Dedication)** — 상업 이용·개작·재배포 자유, 출처 표기 비의무(권장 문구: `Additional sounds: Joseph SARDIN - BigSoundBank.com`)를 2026-12-21 확인했다. 유상 스톡·유료 API·계정 로그인은 사용하지 않았다.

| 레이어 | 원본 (BigSoundBank ID · 형식) | 사용 구간 | 역할 |
|---|---|---|---|
| 포근하게 번지는 장작 불길 | #2856 [Fireplace #4](https://bigsoundbank.com/fireplace-4-s2856.html) — 48 kHz·24-bit·스테레오 FLAC, 79.1초 / #0031 [Fireplace #2](https://bigsoundbank.com/fireplace-2-s0031.html) — 44.1 kHz·16-bit·스테레오 AIFF, 60.0초(48 kHz 변환) | 전체(각각 79초·60초 루프) | 벽난로 불길의 따뜻한 몸체와 16–20 kHz 공기감 |
| 타닥거리는 장작 소리 | #2857 [Fireplace #5](https://bigsoundbank.com/fireplace-5-s2857.html) — 48 kHz·24-bit·스테레오 FLAC, 45.3초 / #0989 [Big branching fire #3](https://bigsoundbank.com/big-branching-fire-3-s0989.html) — 48 kHz·16-bit·모노 AIFF, 128.0초 / #0988 [Big branching fire #2](https://bigsoundbank.com/big-branching-fire-2-s0988.html) — 48 kHz·16-bit·모노 AIFF, 76.1초 | 전체(서로 다른 주기로 루프) | 장작이 타닥거리며 튀는 크래클 |
| 벽난로 앞 고요한 밤 공기 | #1714 [Wind from inside #1](https://bigsoundbank.com/wind-from-inside-1-s1714.html) — 48 kHz·24-bit·스테레오 FLAC, 112.7초 | 전체(150초 루프) | 창밖 먼 밤바람을 650 Hz 이하로 눌러 담은 실내 공기 |

## 가공 내역

### 영상
1. **원본 픽셀 그대로(업스케일 없음)**: 원본 25.72초(643프레임)에서 2.0초(50프레임) 크로스페이드 루프 1주기 450프레임(18.000초)을 만들고 2회 반복해 900프레임(36.000초)으로 맞췄다.
2. **색감**: 색보정 필터 없음(검은 배경의 원본 불빛 색감 그대로).
3. **심리스 크로스페이드 루프**: 루프 1주기 P=450프레임, 겹침 D=50프레임(2.00초)을 `xfade=transition=fade`로 겹쳐 만들고, 같은 주기를 `-c copy`로 2회 이어 붙여 900프레임(36.000초)으로 맞췄다.
4. **인코딩**: libx264 2-pass, preset medium(threads 3, `rc-lookahead=10:sync-lookahead=0:bframes=3:ref=2`), **High@L5.1**, yuv420p(bt709/tv), **12.5 Mbps**(실측 12.53 Mbps, 상한 19 Mbps, 버퍼 25 Mb), GOP 50, `-an`(무음 1트랙), `-movflags +faststart`.
5. **검수**: 4K 1:1 크롭(장작·불꽃)에서 블록 노이즈 없이 불꽃 경계가 매끄러움을 눈으로 확인했다. 압축 후 루프 이음새(450프레임) 인접 프레임 차이(160×90) 3.37/255로 연속 구간 평균 3.40 안이다. 1%·50%·99% 위치 프레임과 포스터(10.0초 프레임, 1280×720 WebP)·미리보기(5초 루프, 640×360)를 새 4K 영상에 맞춰 제작했다. `node --test tests/sleep-media.test.mjs` 통과.

### 음원
1. **레이어별 다듬기(공진 피크만 부분 보정, 6 kHz 저역통과 없음)**: #2856 `highpass=f=30`, #0031 `highpass=f=35`, #2857 `highpass=f=35`, #0989·#0988 `highpass=f=35`, #1714 `highpass=f=35,lowpass=f=650`. 6 kHz 이상 롤오프 없음. 크래클 순간 피크는 레이어별 `alimiter`(attack 3~4 ms, release 80~100 ms)로만 정리했다.
2. **레벨 설계**: 장작 불길 −27.5, 장작 크래클 −30.5, 고요한 밤 공기 −39.5 dBFS RMS.
3. **스테레오 공간감**: 24비트 스테레오 #2856·#2857과 넓은 상관도 #0031·#1714를 섞어 좌우로 번지는 벽난로 공간감을 만들었다.
4. **심리스 루프**: 각 레이어를 3.0초 등파워(cos/sin) 크로스페이드로 150.000초 루프로 만든 뒤 합쳤다(이벤트 레이어는 루프 경계에 닿지 않게 페이드 인/아웃으로 배치). 리미터 지연이 마스터 첫 샘플을 0으로 만드는 콜드 스타트를 막기 위해, 믹스를 앞뒤 1초씩 원형으로 이어 붙인 확장 버퍼에서 마스터한 뒤 필터 지연만큼 정렬해 잘라 내어 이음새가 끊기지 않는다.
5. **마스터링**: 통합 라우드니스 **−22.1 LUFS**, True Peak **−1.6 dBFS**, 샘플 피크 −3.8 dBFS, RMS −26.5 dBFS. 클리핑 샘플 0개.
6. **인코딩**: AAC-LC, 48 kHz 스테레오, `-b:a 320k`(실측 361.9 kbps), `-movflags +faststart`, 150.000초·6.50 MiB.
7. **검증**:
   - 스펙트럼: 6 kHz+ 대역 에너지 −5.2 dB(전체 대비), 16 kHz+ 공기감 −12.6 dB — 6 kHz 롤오프 없음.
   - 루프 이음새(AAC 디코딩 후): 마지막→처음 샘플 점프가 일반 샘플 점프 99백분위 이내(테스트 통과)로 틱·팝 0. DC 오프셋 ±0.00001 이내.
   - 통합 라우드니스 −24.5~−20.5 LUFS, True Peak ≤ −1.0 dBFS 기준 충족.
8. **영상-음원 관계**: 영상(36.00초)과 음원(150.00초)은 독립적으로 반복된다.

## 확인 날짜
원본 페이지·라이선스 확인 및 가공·검수: 2026-12-21 (Asia/Seoul)
