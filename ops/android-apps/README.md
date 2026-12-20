# 오쭈다 Android 월별 아이콘

기존 Android 원본 프로젝트를 확보하지 못해, Play에서 받은 원본 AAB의 공개 리소스·Manifest·라이브러리 정보를 바탕으로 **다시 구성한 TWA 프로젝트**입니다. 원본 AAB는 수정하지 않습니다. 이 폴더에는 서명키가 없으며, 빌드 결과도 서명하지 않습니다.

## 구성

| 앱 | 기존 applicationId | flavor |
|---|---|---|
| 오쭈다 아지트 | `kr.ojjuda.agit` | `agit` |
| 오쭈다 공원 | `kr.ojjuda.park` | `park` |
| 오쭈다 파장 | `kr.ojjuda.pajang` | `pajang` |

## 2026-12-06 추가한 새 제품

원본 AAB가 없는 새 앱 두 개를 같은 프로젝트에 추가했습니다. `baselines/`를 쓰지 않고 `scripts/launch_routes.py`의 `NEW_APPS`에 이름·설명·색을 정의합니다. 두 앱 모두 기존 세 앱과 같은 월별 전환 기능을 사용합니다.

| 앱 | applicationId | flavor | 시작 주소 | 시작 화면 원본 |
|---|---|---|---|---|
| 오쭈다 수명시계 | `kr.ojjuda.lifetime` | `lifetime` | `https://ojjuda.kr/lifetime/` | `brand/app-icons/seasonal/lifetime/default.png` |
| 오쭈다 별보기 | `kr.ojjuda.star` | `star` | `https://ojjuda.kr/star/` | `brand/app-icons/seasonal/star/default.png` |

- 공용 Manifest에는 빈 `<application />`을 두고 `scripts/prepare_resources.py`가 각 앱의 진입점과 아이콘을 등록합니다. 별보기와 수명시계의 기존 `.icon.default`는 저장된 바로가기에서 계속 열 수 있도록 앱 목록에서만 숨깁니다.
- 다섯 앱 모두 `app/src/seasonalShell/java`의 달력과 전환 코드를 사용합니다. 별보기와 수명시계도 재부팅 후 아이콘 예약을 복구하기 위해 `RECEIVE_BOOT_COMPLETED`를 선언합니다. 위치 권한은 그대로 둡니다.
- 새 앱의 버전은 기존 세 앱과 별개로 `newAppVersionCode`와 `newAppVersionName`으로 정합니다.
- 별보기 앱은 위치를 쓰므로 `ACCESS_COARSE_LOCATION`·`ACCESS_FINE_LOCATION`을 선언합니다. 사이트가 요청할 때만 브라우저가 사용자에게 묻습니다.
- 웹 쪽 매니페스트는 `star/manifest.webmanifest`, `lifetime/manifest.webmanifest`이며 아이콘은 각 폴더의 `icon-192.png`·`icon-512.png`·`icon-maskable-512.png`입니다.

`baselines/*.json`에는 실제 원본에서 읽은 버전·시작 주소·Manifest ID·색상·기능 설정과 원본 SHA-256을 기록합니다. 해당 파일이 없거나 패키지가 맞지 않으면 빌드를 중단합니다. 원본 소스가 복원됐다고 표현하지 않습니다.

## 오쭈다 관리자 APK

관리자 플레이버 `admin`의 앱 ID는 `kr.ojjuda.admin`이고 시작 주소는 `https://ojjuda.kr/admin/`입니다. 관리자 버전은 `1.0.0` (versionCode `1`)에서 시작합니다. Android 앱은 서명한 APK를 휴대폰에 직접 설치합니다.

`Build unsigned Ojjuda Admin APK` 워크플로를 수동 실행하면 `ojjuda-admin-unsigned-apk-<run_id>-<run_attempt>` 아티팩트가 생성됩니다. 로컬에서는 이 폴더에서 다음 명령을 실행합니다.

```bash
python3 scripts/prepare_resources.py
./gradlew :app:assembleAdminRelease --no-daemon -Pandroid.builder.sdkDownload=false
```

산출물은 이 폴더 기준 `app/build/outputs/apk/admin/release/app-admin-release-unsigned.apk`입니다. 로컬 서명 후 `ojjuda-admin.apk`로 이름을 바꿔 사이트의 `admin/app/ojjuda-admin.apk`에 두면 `/admin/app/` 안내 페이지에서 내려받을 수 있습니다. 서명 인증서 지문을 사이트의 Digital Asset Links에 등록할 때까지 브라우저 주소 표시줄이 있는 Custom Tab으로 열릴 수 있습니다.

## 앱 실행 대문 제거 후보 (2026-11-22)

휴대폰 녹화에서 세 앱의 별도 소개 화면(‘아지트 들어가기’, ‘공원 들어가기’, ‘파장 들어가기’)이 반복되는 것을 확인했습니다. Play 등록 v1 원본의 `launchUrl`은 `ojjuda.com` 시작 주소를 가리킵니다. 웹 서비스 `ojjuda.kr`를 배포해도 기존 APK/AAB 안에 기록된 주소 자체는 바뀌지 않습니다.

새 Android 후보의 실제 홈 화면 시작 주소는 아래와 같이 변경합니다.

| 앱 | 새 TWA 시작 주소 | 비로그인 시 |
|---|---|---|
| 아지트 | `https://ojjuda.kr/world.html?tab=hub&play_store=1` | 아지트의 기존 로그인·회원가입 입장 |
| 공원 | `https://ojjuda.kr/park/` | 공원 카드 구경 및 회원 로그인 안내 |
| 파장 | `https://ojjuda.kr/features/pajang/` | 회원 로그인 · 한국시간 기준 만 19세가 되는 해의 1월 1일부터 이용 |

원본 v1의 시작 주소와 서명 정보는 `baselines/`에 그대로 보존합니다. `scripts/launch_routes.py`가 후보 빌드의 `launchUrl`·`hostName`·`webManifestUrl`·내장 매니페스트를 일관되게 생성합니다. `ojjuda.kr`의 Digital Asset Links에 등록된 서명 인증서로 검증된 Play 배포를 확인해야 TWA 전체 화면을 보장할 수 있습니다.

**중요:** 새 코드는 GitHub Pages 업데이트만으로 기존 설치 앱에 전달되지 않습니다. unsigned AAB 후보 빌드·검사는 배포가 아니며, 기존 Play 업로드 키로 서명하고 테스터 또는 운영 배포 채널에서 앱 업데이트를 제공해야 합니다. 기존 앱 서명키를 새로 만들거나 회원 기기에 강제 설치하지 않습니다.


- Gradle 8.11.1, Android Gradle Plugin 8.9.1, Android Browser Helper 2.7.4를 고정했습니다.
- minSdk 24, target/compileSdk 36, build-tools 36.0.0입니다. 원본과 같은 AGP를 사용하며 SDK 36 호환 경고 억제 설정도 명시했습니다.
- 원래 `Application`, `LauncherActivity`, `DelegationService` 컴포넌트 이름을 보존합니다. 실제 LauncherActivity는 항상 활성 상태이고, 홈/앱 목록 아이콘용 alias 15개 중 하나만 켭니다.
- 공통 기능은 `INTERNET`(공개 달력 확인)과 `RECEIVE_BOOT_COMPLETED`(재부팅 후 아이콘 예약 복구)를 사용합니다. 아지트는 지도에서 현재 위치를 요청할 때만 전경 위치 권한을 사용합니다. 공원·파장의 권한은 바꾸지 않습니다. 정확한 알람·상시 위치·배터리 최적화 예외 권한은 요청하지 않습니다.
- 원본의 `https://https://ojjuda.kr` trusted origin과 scheme이 포함된 host는 정규 형태로 바로잡았습니다. 새 후보의 기본 호스트는 `ojjuda.kr`이며 이전 `ojjuda.com`은 호환용 허용 출처로만 남깁니다. `assetStatements`도 하나의 올바른 JSON 배열로 구성합니다. 웹 Digital Asset Links의 실제 Play 앱 서명 인증서 연결은 별도 배포 검증 대상입니다.

## 여섯 앱의 디자인 기준

한글 이름이 가운데에 크게 남도록 직접 그린 획을 사용합니다. 외부 글꼴 다운로드 없이 같은 두께와 둥근 끝 모양을 유지합니다. 2026-12-10 승인된 72개 시안에 맞춰 앱별 기본색을 고정하고, 그달 대표색과 가까운 1~2개 앱은 선명하게 표시합니다. 나머지 앱은 같은 색 계열의 파스텔 배경과 진한 한글을 사용합니다. 노랑은 강조 달에도 진한 글씨를 유지합니다.

| 앱 | 기본색 |
|---|---|
| 아지트 | 빨강 |
| 파장 | 파랑 |
| 공원 | 초록 |
| 포커스 | 보라 |
| 별보기 | 남색 |
| 수명시계 | 노랑 |

| 월·행사 | 대표색 | 선명하게 표시하는 앱 | 장식 |
|---|---|---|---|
| 1월 | 얼음 하늘 | 파장·별보기 | 일출 |
| 2월 | 로즈 핑크 | 아지트·포커스 | 하트 |
| 3월 | 새싹 연두 | 공원 | 새싹 |
| 4월 | 벚꽃 분홍 | 아지트·포커스 | 벚꽃 |
| 5월 | 신록 초록 | 공원 | 카네이션 |
| 6월 | 민트 청록 | 파장·공원 | 햇살과 물결 |
| 7월 | 바다 파랑 | 파장·별보기 | 수박 |
| 8월 | 햇살 노랑 | 수명시계 | 파라솔 |
| 9월 | 수확 금빛 | 수명시계 | 황금 들판 |
| 10월 | 단풍 주황 | 아지트·수명시계 | 단풍 |
| 11월 | 밤 갈색 | 수명시계 | 은행잎 |
| 12월 1~25일 | 크리스마스 빨강 | 아지트 | 산타 모자와 쌓인 눈 |
| 12월 26일~1월 1일 | 새해 파랑·남색 | 파장·별보기 | 불꽃 |
| 설날 전후 | 로즈 핑크 | 아지트·포커스 | 복주머니 |
| 추석 전후 | 수확 금빛 | 수명시계 | 보름달 |

선명한 색·파스텔·글씨색은 `scripts/monthly_art.py`의 `BRANDS`·`PASTELS`에, 달별 강조 앱은 `HIGHLIGHTS`에 정의합니다. `/tester/`의 설치 카드와 공용 테스터 팝업도 같은 원본을 `ops/build-monthly-web-icons.py`로 변환한 SVG를 사용합니다. Pages의 기존 아이콘 빌드 단계에서 6앱 × 15테마를 생성하며, PWA 매니페스트 아이콘과 시작 화면은 별도 리소스로 유지합니다.

포커스도 같은 그림 생성기와 달력·예약 코드를 사용합니다. 포커스용 `CalendarStore`는 앱에 든 달력만 읽으며 새 네트워크 연결을 추가하지 않습니다. 포커스는 재부팅 후 아이콘 예약을 복구하기 위한 `RECEIVE_BOOT_COMPLETED`만 추가합니다. 기존 카메라·공유·갤러리 진입점과 위치 권한은 바꾸지 않습니다.

포커스 빌드는 저장소의 `features/focus`, `ops/android-apps`, `shared/app-icons/calendar.json`을 함께 사용합니다. 루트에서 다음 명령으로 90개 디자인과 포커스 진입점을 검사할 수 있습니다.

```sh
python3 ops/android-apps/scripts/test_monthly_art.py
python3 features/focus/tools/test_launcher.py
```

## 날짜와 행사 규칙

공통 파일 `shared/app-icons/calendar.json`을 APK에 함께 넣습니다. 기본 시간대는 휴대폰 설정과 관계없이 **한국 시간 `Asia/Seoul`**입니다.

| 종류 | 적용 기간 |
|---|---|
| 월별 기본 아이콘 | 1월부터 11월까지 매월 1일 변경 |
| 크리스마스 | 12월 1일~25일 |
| 새해 | 12월 26일~다음 해 1월 1일 |
| 설·추석 | 본날 7일 전~다음 날 |

시작일과 종료일을 모두 포함합니다. Android 전용 `CalendarConfig.selectLauncher`가 월별 그림과 연말연시 기간을 정합니다. 설과 추석은 공통 달력에 명시된 2026~2035년 자료를 사용합니다. 자료가 없는 연도는 해당 월 기본 그림을 유지합니다. 웹 설치 카드·테스터 팝업의 `shared/app-icons/monthly.mjs`도 한국 날짜와 같은 공통 달력으로 이 기간을 적용합니다. 페이지를 계속 열어 두거나 다시 보일 때도 갱신하며, PWA 매니페스트용 기존 8개 테마와 선택 규칙은 유지합니다.

서버에서 `https://ojjuda.kr/shared/app-icons/calendar.json`을 주기적으로 확인합니다. 리다이렉트는 따르지 않습니다. TLS 검증을 끄지 않으며, 256 KiB·512개 행사 제한과 schema/timezone/8개 theme ID/실제 날짜/priority/id 검증을 적용합니다. URL·스크립트·새 이미지·임의 Android 컴포넌트는 원격 JSON으로 실행하거나 내려받지 않습니다. 잘못된 행사 항목은 무시하고, 구조가 잘못된 업데이트는 마지막 정상 캐시 또는 앱에 든 달력으로 대체합니다.

설·추석 일정은 공통 달력의 `datedEvents`에서 갱신합니다. **그림 자체를 바꾸려면 앱 업데이트가 필요합니다.**

## 기기에서 바뀌는 시점

- 새로 설치한 직후에는 빌드 당시의 한국 날짜를 기준으로 기본 아이콘이 표시됩니다. 처음 실행하면 기기의 현재 한국 날짜를 기준으로 다시 선택합니다.
- 이후 앱 실행 시와 날짜·시간 변경을 수신했을 때 로컬 달력을 확인합니다.
- 재부팅 완료와 앱 패키지 교체 때 다시 확인하고 작업을 예약합니다.
- 한국 시간 다음 자정 부근에 JobScheduler 작업을 예약하고, 6시간 주기 작업도 유지합니다. 두 작업 모두 정확한 알람이 아닌 일반 작업입니다.
- 인터넷이 없어도 내장 달력/정상 캐시로 아이콘을 고릅니다. 서버 확인 실패로 앱 실행을 막지 않습니다.
- API 33 이상에서는 `setComponentEnabledSettings` 한 번으로 원자적으로 전환합니다. API 24~32에서는 새 alias를 먼저 켜고 성공을 확인한 뒤 이전 alias를 끕니다. 전환 오류 시 기존 진입점을 먼저 끄지 않습니다.

Android는 절전 모드, 앱 사용 제한, 제조사 정책에 따라 작업과 런처 갱신을 미룰 수 있습니다. 설정의 **강제 종료**를 선택한 앱은 다시 열기 전까지 작업·방송 수신이 막힐 수 있습니다. 자정 정각 또는 행사 시작 정각의 변경은 보장하지 않습니다. 앱을 다시 열면 현재 날짜로 맞춥니다.

alias 전환 때 일부 런처는 아이콘을 잠시 중복 표시하거나, 기존 홈 화면 바로가기를 이동·삭제하거나, 캐시 갱신을 늦출 수 있습니다. 앱 목록에는 새 활성 alias가 남도록 설계했지만 모든 제조사의 **기존 홈 화면 배치 보존**을 보장할 수는 없습니다. 실제 Activity를 비활성화하거나 앱 프로세스를 강제 종료하는 방법은 사용하지 않습니다. 출시 전에 Samsung One UI와 Pixel Launcher에서 기존 설치 → 업데이트 → 행사 전환을 확인해야 합니다.

## 그림과 빌드

`scripts/monthly_art.py`가 각 앱의 12개월과 새해·설·추석에 쓸 벡터 그림을 만듭니다. `scripts/prepare_resources.py`는 API 24~25용 벡터와 API 26 이상용 적응형 아이콘을 생성하고, 공통 달력과 기본 아이콘 이름을 앱에 넣습니다. 실기기에서는 원형과 둥근 사각형으로 가려지는 영역을 확인합니다.

기존 설치와 호환되도록 1월·3월·6월·9월에는 각각 `winter`, `spring`, `summer`, `autumn`이라는 기존 컴포넌트 이름을 그대로 씁니다. 기존 PNG는 시작 화면에만 사용합니다. 처음 세 앱은 `summer.png`, 별보기와 수명시계는 `default.png`를 사용합니다.

이미 라이선스가 승인된 Android SDK와 JDK 17 이상, ImageMagick 7, Python 3가 있는 환경에서 실행합니다. SDK 라이선스 자동 수락 스크립트는 제공하지 않습니다.

```sh
cd ops/android-apps
python3 scripts/prepare_resources.py
python3 -m unittest discover -s scripts -p 'test_launch_routes.py'
./gradlew :core:test
./gradlew :app:lintAgitRelease :app:lintParkRelease :app:lintPajangRelease
./gradlew :app:bundleAgitRelease :app:bundleParkRelease :app:bundlePajangRelease
```

실제 업로드 전 각 앱의 Play에서 이미 사용된 모든 versionCode보다 큰지 확인하고, 필요하면 새 값을 지정해야 합니다. 기본 결과 위치는 `app/build/outputs/bundle/{flavor}Release/`입니다. debug variant를 끄고 모든 signingConfig를 비워 두었으므로 이 프로젝트가 새 debug/release 키를 생성하지 않습니다.

원본별 metadata를 다시 확인하려면 아래처럼 읽기 전용 추출기를 실행할 수 있습니다. 개인키·서명 비밀은 읽지 않습니다.

```sh
python3 scripts/inspect_original.py /path/to/original.aab --output baselines/agit.json
```

이 파일들만으로 이미 설치된 앱의 아이콘이 즉시 바뀌지는 않습니다. 기존 applicationId와 Play 앱 서명 연결을 유지하고, 등록된 업로드 키로 서명한 새 AAB를 Play 업데이트로 배포해야 합니다. 업로드 키 생성·재설정·등록·출시는 이 프로젝트에서 수행하지 않습니다.

## 아지트 통합 지도

아지트의 나들이 지도는 앱 안에서 열립니다. 내 위치를 선택하면 활성 지도에 한 번만 위치를 전달합니다. 위치를 다른 이용자에게 보내거나 백그라운드에서 추적하지 않습니다.

## 수명시계 2.0.6 (만보기 연결 복구)

- 앱 ID `kr.ojjuda.lifetime` 유지. 2.0.5(code 14) 다음 후보는 2.0.6(code 15)입니다. 실제 Play의 모든 트랙에서 사용된 코드와 대조 후 업로드하세요.
- 이전과 동일한 `-PnewAppVersionCode=15 -PnewAppVersionName=2.0.6` 인자를 사용합니다. 수명시계에만 같은 기본값을 적용했고 별보기 기본 버전은 그대로입니다.
- Chrome task ID 기반 Custom Tabs 세션으로 연결하고, 유효한 HTTPS 원점의 DAL 관계 성공을 받은 뒤 같은 원점을 source/target으로 요청합니다. 콜백이 누락되거나 메시지가 유실되면 30초 상한의 재시도를 계속합니다. 활동 종료/세션 교체 시 기존 읽기 응답을 폐기합니다.
- 로그는 `adb logcat -s LifetimeChannel`로 확인합니다. 연결/검증/요청/READY/hello의 결과만 기록하며 티켓, 걸음 수, 위치, 달력 원문은 기록하지 않습니다. 오래된 Chrome에서 ID 세션을 지원하지 않으면 최초 연결은 기존 방식으로 시도하나, 그 세션이 끊기면 앱을 닫고 다시 열어야 합니다. Chrome을 사용할 수 없는 표준 브라우저 대체 경로에는 네이티브 티켓을 붙이지 않습니다.

```sh
# 검수 후 SDK 36 및 build-tools 36.0.0 환경에서 수명시계만 빌드
./gradlew :app:lintLifetimeRelease :app:bundleLifetimeRelease :app:assembleLifetimeRelease \
  -Pandroid.builder.sdkDownload=false -PnewAppVersionCode=15 -PnewAppVersionName=2.0.6
```

AAB/APK는 서명 전 산출물입니다. 검수·승인 뒤 기존 업로드 키로만 서명하고, Play 서명과 다른 업로드 키 APK는 기존 Play 앱 위에 바로 설치할 수 없을 수 있습니다. 데이터 삭제나 Play 업로드는 자동 수행하지 않습니다.

## 검증 범위

핵심 JVM 테스트는 12개월 전환·설과 추석·연말연시·한국 시간 자정·잘못된 데이터·중복 행사 ID와 API 33 원자 전환·구버전 enable-first·전환 실패 때 기존 진입점 보존을 검사합니다. `scripts/CalendarParity.java`는 공통 JS 선택기와 날짜별 결과를 대조할 때 사용합니다.

JVM/정적 컴파일 검증은 실기기·에뮬레이터 실행 검증을 대신하지 않습니다. unsigned 산출물은 설치·자동 업데이트가 완료된 앱으로 안내하지 않습니다.

공식 근거: [Android component 전환](https://developer.android.com/reference/android/content/pm/PackageManager#setComponentEnabledSettings(java.util.List)), [JobScheduler](https://developer.android.com/reference/android/app/job/JobScheduler), [적응형 아이콘](https://developer.android.com/develop/ui/views/launch/icon_design_adaptive), [앱 서명](https://developer.android.com/studio/publish/app-signing), [Android Browser Helper](https://github.com/GoogleChrome/android-browser-helper).

