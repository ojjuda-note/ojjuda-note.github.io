# 여섯 앱 이름과 아이콘

라운지·마음·소개팅·건강노트·별밤·카메라 순서로 표시한다. 별밤의 수면 경로에는 별도 초승달 아이콘을 유지한다.

- [1월부터 12월까지](monthly-preview.png)와 [명절 및 행사](events-preview.png)는 각각 6행 12열이며 아이콘 하나가 192px이다.
- [48px 가독성](readability-48.png)은 144개를 원래 표시 크기로 비교한다. 이전 시트 3개도 호환을 위해 같은 경로에 새 이름으로 생성한다.
- `sources/<앱>/<테마>.svg`와 `../seasonal/<앱>/<테마>.png`에는 7개 경로 × 24개 테마와 기존 3개 앱 × 4계절, 건강노트·별밤 기본 디자인까지 182개씩 있다. `inventory.json`에 PNG 해시와 크기를 기록한다.
- `lifetime-symbol.png`와 `star-symbol.png`는 기존 1024px 기본 원본에서 이름 위 768행을 그대로 보관한 파일이다. 카메라 조리개는 Android의 `brand_mark.xml`에서 윤곽선을 읽는다.
- 기본 아이콘은 기존 배경과 구조를 보존한다. 월별 아이콘은 진한 글자와 파스텔 배경 위에 선명한 장식을 놓는다. 색과 장식은 `ops/android-apps/scripts/monthly_art.py`에서 공유한다.
- 일반 PNG는 중앙 800×800을 사용하고 마스킹용은 전체를 사용한다. Android와 웹 카드에는 같은 둥근 획 벡터가 들어간다.

## 글꼴 출처와 라이선스

원본은 **Bagel Fat One Regular**다. [JAMO-TYPEFACE/BagelFat](https://github.com/JAMO-TYPEFACE/BagelFat)의 글꼴이며, 저작권 표시는 `Copyright 2022 The Bagel Fat Project Authors`다. 원본 메타데이터의 제작사는 JAMO, 디자이너는 Kyung-won Kim이다.

- 다운로드: [Google Fonts의 BagelFatOne-Regular.ttf](https://raw.githubusercontent.com/google/fonts/main/ofl/bagelfatone/BagelFatOne-Regular.ttf), 2026-11-20.
- 원본 SHA-256: `9286944032c5a9b20ad70940105417beae14013e0b4f5fc292425afdc4330245`.
- 다운로드 URL은 `main`을 가리키며 commit으로 고정하지 않았다. 같은 원본인지 확인할 때는 위 해시를 사용한다.
- 포함한 파생 글꼴 SHA-256: `3e9504541c1a691c75032e7942f3b23ec35d8386083ca5031a101c5e2d641317`.

파생 글꼴에는 `라운지마음소개팅건강노트별밤카메라`의 중복을 제외한 16개 한글과 공백을 남겼다. 패밀리 이름은 `Ojjuda Icon Lettering`, PostScript 이름은 `OjjudaIconLettering-Regular`로 바꾸고 원본 저작권·제작자·라이선스 정보를 보존했다. 파일 크기는 11,104바이트다. 일반 문장용 한글 글꼴이 아니다.

원본과 파생 글꼴 모두 [동봉한 SIL OFL 1.1](font/OFL.txt)을 따른다. 글꼴을 재배포할 때 저작권 표시와 OFL을 함께 유지하며, 글꼴 자체를 단독 판매하지 않는다. OFL의 조건은 글꼴을 사용해 만든 이미지에 같은 라이선스를 강제하지 않는다. 제작 SVG는 글자를 윤곽선으로, 배포 PNG는 픽셀로 담으므로 사용자 기기에서 이 글꼴을 설치하거나 내려받을 필요가 없다.

## 재생성

Inkscape 1.4, ImageMagick, Noto Sans CJK Bold, Python 3과 아래 패키지를 사용한다. 첫 번째 Python 스크립트는 원본 SHA-256과 모든 글자, 버전, 결과 해시를 확인한다. 검증한 TTF가 있으면 이 단계는 생략할 수 있다.

```sh
python3 -m pip install fontTools==4.61.1 Pillow==13.0.0
python3 ops/prepare-wordmark-font.py
python3 ops/render-wordmark-app-icons.py
node ops/build-seasonal-app-icons.mjs /path/to/staged-site --date 2026-12-26
```

시트만 다시 만들려면 렌더링 명령에 `--previews-only`를 붙인다. [달력](../../../docs/app-icon-calendar.md)과 [배포 절차](../../../ops/SEASONAL-APP-ICONS.md)도 함께 확인한다.
