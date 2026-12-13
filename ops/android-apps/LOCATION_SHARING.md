# 아지트의 둘이 위치 공유

이 코드는 `kr.ojjuda.agit` 앱 업데이트 후보입니다. 공원·파장 flavor와 기존 TWA 실행 경로는 그대로 사용합니다. 웹 배포가 기존 설치 APK를 바꾸지는 않습니다. 이 문서의 빌드·JVM 검증은 실기기 설치나 Play 배포를 완료했다는 뜻이 아닙니다.

## 사용자 흐름

1. 로그인한 둘이 화면에서 사용자가 앱에서 공유하기를 선택합니다. 웹은 기존 공유를 정리하고 90초 일회용 코드를 발급받습니다.
2. 웹은 아래의 패키지가 명시된 intent를 엽니다. 웹 fallback 주소는 `https://ojjuda.kr/doori/`이며 코드나 토큰을 포함하지 않습니다.

   ```text
   intent://doori-location/share?code=<64자 소문자 hex>#Intent;scheme=ojjuda;package=kr.ojjuda.agit;end
   ```

3. `LocationSharingActivity`는 고정된 scheme·host·path와 정확히 하나의 코드만 받습니다. 추가 URL, 계정 ID, 공간 ID, 임의 endpoint는 받지 않습니다. 코드는 읽은 뒤 Activity intent에서 제거하며 저장하지 않습니다.
4. 서버가 확인한 계정 이름과 상대 이름을 native 화면에 표시합니다. 사용자가 **위치 공유 시작**을 누른 뒤 정확한 위치와 알림 권한을 허용해야 합니다. 확인 화면만 연 것으로 GPS를 실행하지 않습니다.
5. 보이는 Activity에서 location foreground service를 시작합니다. 공유 활성화와 서버 상태 검증이 성공한 후 첫 위치를 요청합니다.
6. 이후 10분마다 상태를 먼저 확인하고 새 위치를 요청합니다. 지속 알림의 **공유 중지**와 native 상태 화면에서 끝낼 수 있습니다.

알림이 꺼져 있거나 정확한 위치 권한을 허용하지 않으면 시작하지 않습니다. 실패·취소 시 준비 중인 토큰도 철회합니다. 새 시작 요청이 service에 도착하기 전에 중지를 눌러도 준비 토큰을 지우므로 나중에 시작하지 않습니다.

## 데이터와 API 경계

모든 요청은 아래 한 곳으로만 보냅니다. redirect를 따르지 않고 TLS 검증을 유지합니다.

```text
POST https://ziezbdjofcugznowiuda.supabase.co/rest/v1/rpc/doori_location_background
Content-Type: application/json
apikey: <repository의 공개 publishable key>

{"action":"...","payload":{...}}
```

사용자 access token이나 refresh token은 앱에 넘기지 않습니다. native에 발급되는 256비트 토큰은 현재 계정·공간·세션의 위치 업로드와 중지에만 사용하며 일반 계정 API·위치 조회 권한이 없습니다. 서버는 차단, 연결 해제, 로그아웃, 공유 만료를 매번 확인합니다.

| action | payload | 용도 |
|---|---|---|
| `claim` | `handoff_code` | 90초 코드를 한 번 교환해 준비 토큰·계정 이름·상대 이름·자정 만료 시각 확인 |
| `start` | `upload_token` | native 시작 버튼과 권한 승인 후 공유 활성화 |
| `status` | `upload_token` | GPS 요청 전에 철회·세션·연결 유효성 확인. lease를 연장하지 않음 |
| `point` | `upload_token`, `lat`, `lng`, `accuracy`, `sampled_at` | 실제 측정 시각(epoch ms)을 보존해 새 위치 업로드 |
| `stop` | `upload_token` | 공유와 업로드 토큰 철회 |

`expires_at`은 한국 시간 자정의 epoch 초, `interval_seconds`는 600입니다. 서버의 `accepted:true` 응답일 때만 native의 15분 lease를 연장합니다. 낮은 정확도, 오래된 값, 중복, 비정상 이동 등으로 `accepted:false`가 오면 연장하지 않습니다. `status` 성공도 연장하지 않습니다.

토큰과 좌표는 파일, SharedPreferences, localStorage, 작업 재시작 Intent, 로그, 분석 이벤트에 남기지 않습니다. service 시작 Intent에는 프로세스 안의 준비 토큰을 찾는 무작위 ID만 있습니다. 프로세스가 종료되면 토큰도 사라집니다. service는 `START_NOT_STICKY`이고, 남은 알람은 프로세스를 새로 열어도 위치 수집을 재개하지 않습니다.

## 10분 수집의 의미

`AlarmManager.setAndAllowWhileIdle(ELAPSED_REALTIME_WAKEUP, ...)`으로 10분 후를 요청합니다. 앱이 깨어 있을 때는 Handler도 같은 기한을 확인하고, 중복 실행은 상태와 generation으로 막습니다. 알람을 받을 때 살아 있는 service만 동작하며 알람 자체로 service를 새로 시작하지 않습니다.

수집 주기는 OS가 지연할 수 있습니다. 정확한 10분 간격, 강제 종료 뒤 수집, 통신 불가 중 업로드를 보장하지 않습니다. 위치가 누락되면 측정값을 만들어 채우지 않습니다. Doze 지연으로 서버의 15분 lease가 끝났으면 수집을 중단하고 사용자가 다시 시작해야 합니다.

각 주기는 서버 `status` 확인 → 현재 위치 요청 → 검증 → `point` 순서입니다. API 30 이상은 `LocationManager.getCurrentLocation`, API 24~29는 시간 제한을 둔 `requestSingleUpdate`를 사용합니다. GPS 요청은 최대 45초, 전체 주기는 최대 85초이며 필요한 동안만 최대 90초의 partial wake lock을 잡습니다. 화면을 계속 켜 두거나 배터리 예외를 요구하지 않습니다.

좌표 범위, 실제 측정 시각, monotonic 측정 나이, 150m 이하 정확도를 검증합니다. 90초 넘은 위치, 시각이 없는 값, 비정상 숫자, mock provider 값은 올리지 않습니다. `getLastKnownLocation`을 다시 찍은 현재 시각으로 포장하지 않습니다. 서버가 공유를 철회한 경우 다음 GPS 요청 전 확인에서 멈춥니다.

자정은 한국 시간으로 고정합니다. wall clock과 monotonic deadline을 함께 확인하므로 휴대폰 시계를 뒤로 돌려도 수집 시간을 늘리지 않습니다. API 4xx·공유 철회·권한 해제는 종료하고, 일시적 네트워크 장애는 남은 lease 안에서 다음 주기만 기다립니다.

## 변경 파일

- `app/src/agit/java/kr/ojjuda/agit/location/`: native 동의 화면, 고정 API, foreground service, private 알람 수신기, 순수 시간·입력 정책
- `app/src/agit/res/drawable/ic_doori_location.xml`: 위치 알림 아이콘
- `scripts/prepare_resources.py`: 아지트만 location 권한과 컴포넌트를 넣는 manifest 생성
- `scripts/test_location_sharing.py`, `app/src/testAgit/`: manifest 경계와 실제 정책의 JVM 검증
- `scripts/check_location_java.py`: 이미 있는 API 36 jar를 사용한 소스 컴파일 검사

공유에는 기존 1회용 코드와 양쪽 동의를 유지합니다. 1.1.8부터 내 주변 검색은 별도의 전경 화면에서 한 번만 측정합니다. Play 서명으로 검증된 아지트와 https://ojjuda.kr 사이의 현재 탭에만 결과를 보냅니다. 검색에는 공유용 토큰이나 계정 권한을 전달하지 않습니다.

## 빌드와 검증

JDK 17 이상, 프로젝트에 고정된 Gradle 8.11.1, 이미 라이선스가 승인된 Android SDK 36·build-tools 36.0.0, ImageMagick 7이 필요합니다. SDK 라이선스를 자동 수락하거나 개인 서명키를 새로 만들지 않습니다.

```sh
cd ops/android-apps
python3 scripts/prepare_resources.py
python3 -m unittest discover -s scripts -p 'test_*.py' -v
python3 scripts/check_location_java.py --android-jar "$ANDROID_HOME/platforms/android-36/android.jar"
./gradlew :core:test :app:lintAgitRelease :app:bundleAgitRelease
```

release의 `signingConfig`는 비워져 있어 결과는 unsigned 후보입니다. 출력 위치는 `app/build/outputs/bundle/agitRelease/`입니다. 실제 업로드 전 Play에서 사용된 versionCode를 확인해 `-PreleaseVersionCode=... -PreleaseVersionName=...`을 정해야 합니다. 원본 앱 서명 연결과 기존 업로드 키를 유지해야 기존 설치 앱에 업데이트할 수 있습니다.

GitHub의 기존 Android workflow는 수동 실행을 유지합니다. 이 기능 때문에 push 자동 배포를 추가하지 않습니다.

현재 작업 환경에서는 Android API 36 jar를 사용한 Java 소스 컴파일, native 정책 43개 assertion, 새 manifest 4개와 기존 실행 경로 4개 테스트, 원본 이미지로 resources 생성이 통과했습니다. 새 알림 vector도 기존 aapt2로 리소스 컴파일을 확인했습니다. 해당 Java 소스 컴파일은 임시 R 상수를 사용한 API·문법 검사이며 AAB 생성·Android lint·실기기 실행을 대신하지 않습니다. 로컬 SDK에는 build-tools 35.0.0만 있고 승인된 licenses가 없어 SDK 36 도구 자동 설치와 unsigned AAB 생성은 완료하지 않았습니다.

### 출시 전 실기기 확인

Samsung과 Pixel에서 다음 동작을 실제 새 앱 후보로 확인해야 합니다.

- 기존 앱에서 둘이로 진입하고 공유 버튼으로 native 확인 화면을 여는 흐름
- 확인 화면 취소·위치 거부·알림 거부·코드 만료 시 수집 없음
- 시작 직후 중지, 새 시작 대기 중 이전 알림에서 중지, 늦은 API 응답 후 재시작 없음
- 화면 꺼짐 10분 주기 요청과 절전·Doze 지연 표시, 통신 장애와 15분 만료
- 웹 공유 중지·로그아웃·공간 해제 후 다음 GPS 요청 전 종료
- 자정, 권한 회수, 프로세스 종료, 재부팅 후 자동 수집 없음
- 실제 Play 서명 업데이트, 알림에서 공유 중지, UI에서 오래된 기록 표시·삭제 정책과의 일치

## 공식 근거

- [Android 위치 접근과 화면 꺼짐 중 foreground service](https://developer.android.com/develop/sensors-and-location/location/permissions)
- [Android 14 이상 foreground service 시작 제한](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start)
- [location service 유형과 필요한 권한](https://developer.android.com/develop/background-work/services/fgs/service-types)
- [현재 위치 한 번 요청](https://developer.android.com/reference/android/location/LocationManager#getCurrentLocation(java.lang.String,android.os.CancellationSignal,java.util.concurrent.Executor,java.util.function.Consumer))
- [절전 중 부정확 알람과 지연 제한](https://developer.android.com/reference/android/app/AlarmManager#setAndAllowWhileIdle(int,long,android.app.PendingIntent))
