# night-019 · 계곡 시냇물 — 출처와 가공 기록

## 결과 파일
| 파일 | 규격 | 길이 | 용량 |
|---|---|---|---|
| `video.mp4` | MP4 · H.264 High@L5.1 · yuv420p(bt709/tv) · **3840×2160** · 30 fps · 무음 1트랙 · faststart | 36.000초 (1080프레임, 360프레임 1주기×3) | 56,424,603 B (53.8 MiB) · **12.54 Mbps** |
| `audio.m4a` | M4A · AAC-LC · 48 kHz 스테레오 · 320 kbps급(실측 320.6 kbps) · faststart | 150.000초 | 6,040,348 B (5.76 MiB) |

> 서빙: 4K Pages 직접 서빙 규격(`3840×2160`, High@L5.1, 12~15 Mbps, 30~45초 루프, 64 MiB 이하)으로 같은 `https://ojjuda.kr/sleep/media/night-019/video.mp4`·`audio.m4a` 경로에서 배포한다(GitHub Releases 에셋은 302 리다이렉트·`application/octet-stream`·CORS 부재로 채택하지 않음, 2026-12-21 확인).

## 원본 영상 (실사 고정 컷 · 진짜 4K)
- 제목: **A small stream runs through a lush green forest** — "Peaceful forest stream with cascading waterfalls and lush greenery."
- 작성자: **Ünal Karabiber** (Pexels)
- 페이지: https://www.pexels.com/video/a-small-stream-runs-through-a-lush-green-forest-27546116/
- 내려받은 원본: https://videos.pexels.com/video-files/27546116/12164438_3840_2160_60fps.mp4
  (3840×2160 · 60 fps · 981프레임 · 16.350초)
- 라이선스: **Pexels License** — 무료 상업·비상업 이용 가능, 출처 표기 의무 없음, 개작 허용(수정 가능). 금지: 원본 그대로 재판매, 다른 스톡·배경지 플랫폼 재배포, 제품 보증 암시, 상표 사용. (https://www.pexels.com/license/, 2026-12-21 확인)
- 내용: **카메라 고정** — 16.35초 구간 ECC 이동량: 스케일 1.0000, 이동 (−0.6, −0.3) px. 물살·물결의 실제 움직임으로 프레임 차이 평균 2.9~3.1/255.
- Pexels 4K 필터 검색 후보 중 #28963293·#7261382·#35979605(패닝·줌으로 ECC 0.30~0.81), #37887779·#31203639(파일 용량 430~554 MB로 1차 제작에서 제외)은 제외했다.

## 원본 음원 (실녹음 · 손실 없는 CC0 원본)

모든 레이어는 **BigSoundBank**(작성자 Joseph SARDIN, https://bigsoundbank.com)의 손실 없는 원본 파일을 내려받았다. 각 음원 페이지의 라이선스 표기는 `CC0 (public domain): Free and royalty-free`이며, 라이선스 안내 페이지(https://bigsoundbank.com/licenses.html)에서 **Creative Commons CC0 1.0 Universal (Public Domain Dedication)** — 상업 이용·개작·재배포 자유, 출처 표기 비의무(권장 문구: `Additional sounds: Joseph SARDIN - BigSoundBank.com`)를 2026-12-21 확인했다. 유상 스톡·유료 API·계정 로그인은 사용하지 않았다.

| 레이어 | 원본 (BigSoundBank ID · 형식) | 사용 구간 | 역할 |
|---|---|---|---|
| 자갈 사이 흐르는 물소리 | #2754 [Mountain stream #1](https://bigsoundbank.com/mountain-stream-1-s2754.html) — 48 kHz·24-bit·스테레오 FLAC, 321.6초 | 0–153초(150초 루프) | 계곡을 따라 끊임없이 흐르는 본류 |
| 바위에 부딪히는 여울 | #3222 [Mountain Stream #7](https://bigsoundbank.com/mountain-stream-7-s3222.html) — 48 kHz·24-bit·스테레오 FLAC, 147.7초 | 전체(150초 루프) | 여울에 부딪히는 물소리의 넓은 스테레오 질감 |
| 숲 깊은 곳의 먼 물결 | #1354 [Small Stream #4](https://bigsoundbank.com/small-stream-4-s1354.html) — 48 kHz·24-bit·스테레오 FLAC, 104.9초 / #0823 [Small Stream](https://bigsoundbank.com/small-stream-s0823.html) — 48 kHz·16-bit·스테레오 AIFF, 96.4초 | 전체(각각 150초 루프) | 멀리서 들리는 잔물결과 계곡 공기의 깊이 |

## 가공 내역

### 영상
1. **원본 픽셀 그대로(업스케일 없음)**: 60 fps 원본을 30 fps(491프레임)로 변환한 뒤, 1.5초(45프레임) 크로스페이드 루프 1주기 360프레임(12.000초)을 만들고 3회 반복해 1080프레임(36.000초)으로 맞췄다.
2. **색감**: eq=gamma=1.25:saturation=1.06:contrast=1.02(그늘진 계곡을 자연스럽게 밝힘).
3. **심리스 크로스페이드 루프**: 루프 1주기 P=360프레임, 겹침 D=45프레임(1.50초)을 `xfade=transition=fade`로 겹쳐 만들고, 같은 주기를 `-c copy`로 3회 이어 붙여 1080프레임(36.000초)으로 맞췄다.
4. **인코딩**: libx264 2-pass, preset medium(threads 3, `rc-lookahead=10:sync-lookahead=0:bframes=3:ref=2`), **High@L5.1**, yuv420p(bt709/tv), **12.5 Mbps**(실측 12.54 Mbps, 상한 19 Mbps, 버퍼 25 Mb), GOP 60, `-an`(무음 1트랙), `-movflags +faststart`.
5. **검수**: 4K 1:1 크롭(여울과 이끼 바위)에서 블록 노이즈 없이 물결이 매끄러움을 눈으로 확인했다. 압축 후 루프 이음새(360프레임) 인접 프레임 차이(160×90) 1.27/255로 연속 구간 평균 0.90 안이다. 1%·50%·99% 위치 프레임과 포스터(10.0초 프레임, 1280×720 WebP)·미리보기(5초 루프, 640×360)를 새 4K 영상에 맞춰 제작했다. `node --test tests/sleep-media.test.mjs` 통과.

### 음원
1. **레이어별 다듬기(공진 피크만 부분 보정, 6 kHz 저역통과 없음)**: #2754 `highpass=f=25`. #3222 `highpass=f=25`. #1354 `highpass=f=35`, #0823 `highpass=f=35`. 6 kHz 이상 롤오프 없음. 마지막 믹스 `highshelf=f=11000:g=2.0`.
2. **레벨 설계**: 흐르는 본류 −26.0, 여울 −29.0, 먼 물결 −31.5 dBFS RMS.
3. **스테레오 공간감**: #3222(상관도 0.20)·#1354(상관도 −0.16)의 매우 넓은 스테레오 원본이 공간감을 이루고, #2754(중앙)와 #0823(상관도 0.90)을 섞어 자연스러운 폭을 만들었다.
4. **심리스 루프**: 각 레이어를 3.0초 등파워(cos/sin) 크로스페이드로 150.000초 루프로 만든 뒤 합쳤다(이벤트 레이어는 루프 경계에 닿지 않게 페이드 인/아웃으로 배치). 리미터 지연이 마스터 첫 샘플을 0으로 만드는 콜드 스타트를 막기 위해, 믹스를 앞뒤 1초씩 원형으로 이어 붙인 확장 버퍼에서 마스터한 뒤 필터 지연만큼 정렬해 잘라 내어 이음새가 끊기지 않는다.
5. **마스터링**: 통합 라우드니스 **−22.2 LUFS**, True Peak **−7.7 dBFS**, 샘플 피크 −7.8 dBFS, RMS −26.9 dBFS. 클리핑 샘플 0개.
6. **인코딩**: AAC-LC, 48 kHz 스테레오, `-b:a 320k`(실측 320.6 kbps), `-movflags +faststart`, 150.000초·5.76 MiB.
7. **검증**:
   - 스펙트럼: 6 kHz+ 대역 에너지 −7.9 dB(전체 대비), 16 kHz+ 공기감 −17.4 dB — 6 kHz 롤오프 없음.
   - 루프 이음새(AAC 디코딩 후): 마지막→처음 샘플 점프가 일반 샘플 점프 99백분위 이내(테스트 통과)로 틱·팝 0. DC 오프셋 ±0.00001 이내.
   - 통합 라우드니스 −24.5~−20.5 LUFS, True Peak ≤ −1.0 dBFS 기준 충족.
8. **영상-음원 관계**: 영상(36.00초)과 음원(150.00초)은 독립적으로 반복된다.

## 확인 날짜
원본 페이지·라이선스 확인 및 가공·검수: 2026-12-21 (Asia/Seoul)
