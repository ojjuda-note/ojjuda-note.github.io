# 수면제 미디어 배치

첫 세 테마는 파일을 검수한 뒤 아래 경로에 **한 쌍씩 함께** 배포한다. 공개 경로의 기준은 `https://ojjuda.kr/`이다. 처음 배포할 때 웹 코드 변경이나 Android 재빌드는 필요 없다. 웹을 새로고침하거나 앱을 다시 열어 확인한다.

| 테마 | 저장소 영상 경로 | 저장소 음원 경로 |
|---|---|---|
| 창문 빗소리 | `sleep/media/window-rain/video.mp4` | `sleep/media/window-rain/audio.m4a` |
| 캠프파이어 모닥불 | `sleep/media/campfire/video.mp4` | `sleep/media/campfire/audio.m4a` |
| 달빛 밤바다 | `sleep/media/moonlit-sea/video.mp4` | `sleep/media/moonlit-sea/audio.m4a` |

| 파일 | 인코딩 | 길이 | 파일당 상한 |
|---|---|---|---|
| video.mp4 | MP4, H.264 High@L5.1, yuv420p(bt709/tv), 3840×2160, 12~15 Mbps, 영상 트랙 1개, 무음 | 30~45초 | 64 MiB |
| audio.m4a | M4A, AAC-LC, 48 kHz 스테레오, 300~420 kbps(320 kbps 목표), 음성 트랙 1개 | 120~180초(대표 3종 150초) | 8 MiB |
| posters/<id>.webp | WebP, 1280×720 실사 영상 프레임 | — | 0.4 MiB |
| previews/<id>.mp4 | MP4, H.264 Main, yuv420p, 640×360, 5초 무음 심리스 루프, faststart | 5초 | 0.5 MiB |
| audio.m4a 낭독용 | M4A, AAC-LC, 48 kHz 스테레오, 권장 128 kbps | 60~90분 | 90 MiB |

- 실사 원본을 고정 카메라로 촬영한다. 업스케일·리프레임 없이 실제 3840×2160(또는 그 이상) 원본 픽셀로 인코딩한다. 팬·줌 없이 원본의 자연스럽고 편안한 색감을 살려 인코딩하고, 색보정과 어두워짐은 재생 타임라인이 맡는다: 0~30분은 원본 색감 그대로 시작 밝기 `0.95`, 30~60분은 웜 앰버 오버레이가 `warmth(t)`에 따라 `0 → MAX_WARM_ALPHA(0.16)`까지 서서히 올라가고, 60~90분은 로그 페이드로 5400초(90분)에 완전히 꺼진다. 가로·세로 모두 중앙을 기준으로 잘리므로 주요 피사체를 중앙에 둔다. 1.5~2초 교차 편집 후 이음새를 확인한다.
- 실녹음 환경음은 테마마다 2~3개 레이어(근경·원경·공기)를 **손실 없는 CC0 원본(WAV/FLAC/AIFF)**에서 3초 등파워 크로스페이드로 150초 심리스 루프 마스터로 믹싱한다. 48 kHz 스테레오 320 kbps급 AAC-LC, 통합 라우드니스 −22 LUFS, 클리핑 0%를 지키고 6 kHz 이상을 잘라내지 않는다. 날카로운 공진 피크만 좁게 다듬어 16~20 kHz의 공기감과 넓은 스테레오 공간감을 살린다. 실제 연주는 약 60 BPM, 낭독은 차분한 목소리로 준비한다. 영상과 음원은 독립적으로 반복한다. 낭독은 한 번만 재생하므로 90분보다 짧으면 이후 소리가 없다.
- 두 파일 모두 일반 MP4 컨테이너에 앞쪽 인덱스(`-movflags +faststart`)를 둔다. 영상은 3840×2160 12~15 Mbps의 실제 루프 주기를 30~45초로 잡아 파일당 64 MiB 이하로 만든다(대표 3종 38~42초·약 57~60 MiB). GitHub 푸시 경로는 요청 본문이 약 64~67 MB를 넘으면 거절되어 4K 15~25 Mbps·120초급 파일은 올릴 수 없다. GitHub Releases 등 다른 주소의 에셋 서빙은 302 리다이렉트와 `application/octet-stream`+`nosniff`, CORS 헤더 부재 때문에 `<video crossOrigin>`·`probe.js`·Android 검사와 맞지 않아 사용할 수 없다. Git LFS 포인터, 다른 주소로 보내는 리디렉션, 로그인 페이지는 사용할 수 없다.
- 원본 서버는 HTTPS GET과 바이트 범위 요청을 지원해야 한다. 영상은 `video/mp4`, 음원은 `audio/mp4` 또는 `audio/x-m4a`로 응답한다. 웹과 출처가 다르면 CORS도 허용한다.

## 카탈로그와 확인 순서

`sleep/catalog.json`이 원본이다. 각 항목은 `id`, `title`, `category`, `kind`(loop 또는 narration), `status`, `media.video`, `media.audio`를 갖는다. ID는 소문자 영숫자와 단어 사이의 하이픈만 허용한다. 공개(pending) 항목은 카드 화면을 위한 `mood`(한 줄 분위기), `layers`(3개 사운드 레이어 이름), `poster`(`https://ojjuda.kr/sleep/posters/<id>.webp`), `preview`(`https://ojjuda.kr/sleep/previews/<id>.mp4`)를 함께 갖는다. 예시는 다음과 같다.

```json
{
  "id": "window-rain",
  "title": "창문 빗소리",
  "category": "비",
  "kind": "loop",
  "status": "pending",
  "media": {
    "video": "https://ojjuda.kr/sleep/media/window-rain/video.mp4",
    "audio": "https://ojjuda.kr/sleep/media/window-rain/audio.m4a"
  }
}
```

1. `planned`는 숨긴다. 추가 테마를 공개하려면 해당 항목을 `pending`으로 전환한다. `pending`은 파일 확인 대상이다. 두 URL이 규칙과 일치하고 두 응답을 확인한 경우에만 런타임에 추천과 선택을 허용한다. 누락·접근 불가 시 준비 중으로 표시한다. 재생 오류가 나면 두 트랙 모두 중지한다.
2. 카탈로그 또는 페이드 함수 변경 시 저장소 루트에서 `python3 ops/android-apps/scripts/sync_sleep.py`를 실행한다. Android CI의 제한된 체크아웃에 포함되는 사본도 커밋하고 앱을 다시 빌드한다. 미디어 파일은 AAB에 넣지 않는다. 이미 캐시된 파일을 교체할 때는 새 ID와 경로를 사용한다. 같은 경로의 내용만 바꿀 때는 웹 `sleep-recordings-N` 캐시 이름(`sleep/media.mjs`, `sleep/offline.js`)과 Android 영상 캐시 키(`Availability.cacheKey`)·앱 버전을 함께 올려 이전 사본을 버린다.
3. 배포 전에 `node --test tests/sleep-*.test.mjs`로 확인한다. 로컬 파일이 있으면 ffprobe가 필요하다. 한쪽만 있거나 규격과 다르면 실패한다. 실사 여부, 색감, 음압, 끊김과 이용 권리는 별도 검수한다.
4. 실기기에서 각 방향의 화면 채움, 반복 경계, 연결 실패, 2.7초 잠금 해제, 화면 꺼짐·백그라운드와 90분 종료를 확인한다. 브라우저의 전체 화면과 화면 잠금 지원은 기기별로 다르다.
