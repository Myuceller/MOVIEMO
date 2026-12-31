# 무비모 iOS·Android 출시 절차

[앱 출시까지 남은 일과 실기기 QA](mobile-launch-checklist.md) · [전체 점검표](launch-checklist.md) · [웹 배포](deployment.md) · [환경 검사](launch-check.md)

## 1. 연결 및 빌드

저장소 루트에서 Node.js 22 최신 패치 또는 24로 `npm ci`를 실행한다. `apps/mobile/.env.example`을 참고해 개발용 `EXPO_PUBLIC_API_URL`을 정한다. 공개 변수는 앱에 포함된다. 서버 키, DB 주소, 서명 키와 OAuth 비밀값은 넣지 않는다. 기기와 시스템 브라우저가 접속 가능한 격리 HTTPS 주소를 권장한다. 개발용 HTTP 로그인은 localhost와 127.0.0.1에서만 가능하다.

| 단계 | 확인할 항목 |
| --- | --- |
| 로컬 개발 | 웹 서버와 `npm run dev:mobile`을 실행한다. 자체 스킴을 포함한 네이티브 개발 빌드에서 로그인한다. |
| CI | `npm run build:mobile`로 iOS·Android 자바스크립트 번들과 에셋을 생성한다. 서명 파일이나 설치 패키지는 생성하지 않는다. |
| 내부 배포 | [Expo 빌드 프로필](https://docs.expo.dev/build-reference/build-configuration/)에 맞춰 `apps/mobile/eas.json`의 `preview`를 사용한다. 격리된 웹과 Supabase 프로젝트를 사용하고 서명·설치·실기기 검증을 진행한다. |
| 마켓 후보 | `production` 프로필의 웹 주소와 프로젝트, 빌드 번호, 아이콘, 서명, 소유 팀을 확인한다. 스토어용 빌드와 제출은 분리한다. |

EAS를 쓸 경우 `apps/mobile`에서 조직과 프로젝트 연결 상태를 확인한다. iOS 번들 ID와 Android 패키지명, 로그인 복귀 스킴은 `com.myuceller.moviemo`로 통일한다. Expo slug는 `moviemo`다. 기존 식별자와 별개 앱으로 설치되므로 기기 기록을 백업하고 App Store Connect·Play Console 등록을 확인한다. 원격 버전 번호를 처음 쓰는 경우 [Expo 버전 관리](https://docs.expo.dev/build-reference/app-versions/)에 따라 기존 스토어의 마지막 번호를 확인한다. 앱 아이콘은 웹 로고를 1024px 불투명 PNG로 변환한 파일이다. 마켓별 마스크와 배경은 기기에서 확인한다.

서명 프로필은 명시적인 HTTPS API 주소가 필요하다. EAS `production` 환경에 `EXPO_PUBLIC_API_URL=https://moviemo.app`을 설정한다. `preview`는 대표 주소, `www.moviemo.app`과 두 기존 Vercel 운영 주소를 거부한다. 다른 도메인의 실제 연결 대상까지 자동 판별하지 않으므로 앱과 웹의 환경을 직접 대조한다. 별도의 Supabase 값을 생략하면 `GET /api/auth/mobile-config`가 공개 URL과 publishable key를 제공한다.

## 2. 인증과 계정

- 앱과 서버의 식별자가 달라지지 않도록 웹을 먼저 배포한다. 로그인 복귀 페이지는 새 앱이 보낸 `moviemo_state`와 이전 앱의 `app_state`를 구분한다. 두 상태값을 함께 보내는 요청은 거절한다. 기존 개발 빌드는 자바스크립트만 바꾸면 로그인 복귀가 끊길 수 있어 새 식별자로 다시 빌드한다.
- Google·카카오의 브라우저 로그인과 구버전 앱을 위해 Supabase의 허용된 복귀 주소에 각 대상의 `/auth/callback`을 등록한다. 로그인 시작 앱이 PKCE 검증값을 보관하고 HTTPS 웹 페이지는 고정 스킴으로 상태값과 일회용 코드 또는 실패 신호만 전달한다. 취소, 다른 앱 열기 차단, 콜백 재사용과 만료도 확인한다.
- 이메일 가입·재인증, Google, 카카오 로그인을 실제 제공자에서 시험한다. 카카오 이메일이 없는 계정과 [외부 연결 해제](kakao-unlink.md)도 포함한다. [앱 게스트](supabase.md#앱-게스트-활성화)는 첫 실행 때 익명 계정을 받고 같은 ID로 가입한다. 기존 회원으로 로그인하면 게스트의 기록과 친구·그룹이 회원에게 옮겨가지 않아야 한다. 로그아웃하면 같은 기기에서 유효한 게스트 세션이 복원되는지 확인한다. 기기에만 남은 기록은 별도로 백업 의사를 확인한다.
- 가입 전 계정은 동의를 완료하기 전까지 회원 데이터를 사용하지 않는다. [공통 문서 버전](../packages/domain/src/signup-documents.ts)은 앱에도 들어간다. 문서 개정 시 구버전 앱에서 가입을 마칠 수 있는지 확인하고 업데이트를 안내한다.

### Google·카카오 앱 로그인

1. Google Cloud의 기존 웹 클라이언트와 같은 프로젝트에 iOS와 Android 클라이언트를 만든다. 두 앱의 식별자는 `com.myuceller.moviemo`다. Android에서는 설치할 앱의 서명 인증서 SHA-1을 사용한다. Google Play 앱 서명과 개발용 인증서는 따로 등록하고 공용 예제 키는 등록하지 않는다.
2. 카카오 디벨로퍼스의 같은 앱에서 카카오 로그인과 OpenID Connect를 켠다. 네이티브 앱 키에 iOS 번들 ID와 Android 패키지명, 인증서의 SHA-1을 Base64로 인코딩한 키 해시를 등록한다.
3. Supabase Auth에서 Google의 첫 번째 ID는 기존 웹 ID로 두고 iOS ID를 추가한다. 카카오의 REST API Key에는 기존 REST API 키를 맨 앞에 두고 쉼표 뒤에 네이티브 앱 키를 추가한다. 기존 웹 비밀값을 유지하고 Google의 nonce 검사를 건너뛰지 않는다. 웹 로그인 시작 시 두 제공자로 보내는 client_id가 기존 웹 ID인지 확인한다.
4. [모바일 환경변수 예시](../apps/mobile/.env.example)에 따라 로컬과 해당 빌드 환경에 `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, `EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY`를 설정한다. Google의 Android 클라이언트는 패키지와 서명 검증용이고 앱에는 웹 ID를 넣는다. 기존 네이티브 프로젝트가 있다면 직접 수정한 파일을 보존한 뒤 `apps/mobile`에서 `npx expo prebuild`로 설정을 갱신하고 다시 빌드한다.
5. Android의 Google 계정 선택과 iPhone의 Google 시스템 인증 창, 카카오톡에서 인증 후 앱 복귀를 확인한다. 앱 로그인 설정이나 카카오톡이 없으면 브라우저로 계속할지 묻는다. 취소할 때는 로그인 이전 기록을 유지하고, 처음 가입할 때는 약관 동의 후 같은 게스트 ID에 연결되는지 확인한다.

### iPhone에서 Apple 로그인 테스트

무비모는 iOS 시스템 인증 창에서 받은 ID 토큰과 앱에서 생성한 일회용 난수로 Supabase에 로그인한다. 기본 설정은 꺼져 있다. 아래 절차는 격리된 HTTPS 서버와 테스트 계정으로 진행한다.

1. [Apple Developer Program 팀](https://developer.apple.com/help/account/reference/supported-capabilities-ios/)에서 App ID `com.myuceller.moviemo`의 **Sign in with Apple**을 켠다. Xcode에서 같은 팀과 권한이 포함된 서명 프로필을 사용한다.
2. [Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-apple)의 **Authentication → Providers → Apple**에서 **Client IDs**에 같은 번들 ID를 추가하고 제공자를 켠다. 이 네이티브 로그인에는 웹 OAuth용 Services ID와 Client Secret이 필요 없다.
3. `apps/mobile/.env.local`에 `EXPO_PUBLIC_API_URL`과 `EXPO_PUBLIC_APPLE_SIGN_IN=true`를 설정한다. `apps/mobile`에서 `npx expo prebuild --platform ios` 후 `npx expo run:ios --device`로 연결한 iPhone을 선택한다. [네이티브 권한](https://docs.expo.dev/versions/latest/sdk/apple-authentication/)을 바꾸면 다시 빌드한다. Metro와 EAS 빌드에도 각 환경의 설정값을 동일하게 적용한다.
4. 테스트 영화 한 편을 기기에 기록하고 **설정 → 계정 연결과 기록 백업**에서 Apple 버튼을 누른다. 취소하면 기기 기록이 그대로 남고, 게스트에서 처음 가입하면 같은 ID와 기록을 유지해야 한다. 재로그인과 **나의 이메일 가리기**도 확인한다. 무비모는 Expo Go와 Android에 이 버튼을 표시하지 않는다.

### Apple 연결 해제와 제출 전 확인

- [Apple 로그인용 키](https://developer.apple.com/help/account/capabilities/create-a-sign-in-with-apple-private-key/)를 같은 App ID에 연결한다. [웹 서버 환경](../apps/web/.env.example)에만 `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`를 설정하고 해당 API를 앱보다 먼저 배포한다.
- 탈퇴 전용 계정으로 재인증한다. 앱은 `DELETE /api/account`에 새 일회용 코드(`appleAuthorizationCode`)와 번들 ID(`appleBundleId`)를 함께 보낸다. [서버](../apps/web/src/server/account-cleanup/apple.ts)는 Apple 계정을 대조한 뒤 토큰을 폐기한다. 취소·계정 불일치·폐기 실패 시 회원 데이터가 남아야 한다. 직접 해제를 선택하거나 코드 없이 탈퇴한 경우 [iPhone 설정에서 연결을 해제](https://support.apple.com/ko-kr/102571)한다.
- Apple만 연결한 계정은 iPhone 설정에서 사용 중단 후 앱에 복귀하면 로그아웃되는지 확인한다. 이 검사는 실기기에서 진행한다. [비공개 이메일 중계](https://developer.apple.com/help/account/capabilities/configure-private-email-relay-service/)를 사용해 안내 메일을 보낸다면 발신 주소 등록과 수신도 확인한다.
- 서버 간 알림 수신은 아직 구현하지 않았다. [Apple 계정 삭제 지침](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/)에 따라 계정 변경 알림 수신을 준비한다. 한국 소재 개발자가 신규 Services ID를 등록하려면 알림 엔드포인트가 필요하다.

## 3. 실기기에서 확인할 결과

| 시나리오 | 통과 기준 |
| --- | --- |
| Android 릴리스 첫 실행 | 새로 설치한 앱에서 사용법을 건너뛰면 홈의 3D 캐릭터가 보인다. 영화 검색을 열고 닫거나 앱을 다시 열어도 종료되지 않는다. |
| 기기 저장 → 앱 종료 → 재시작 | 비회원 기록이 남는다. 백업을 미루고 로그인하면 회원 보관함에 자동 업로드되지 않는다. 나중에 본인이 선택할 때만 백업한다. |
| 백업 중 연결 끊김·충돌·한 번에 4,000,000바이트 초과 | 저장 완료로 오인하지 않는다. 원본을 유지하고 로그인만 진행할 수 있다. 같은 기록은 재시도 시 중복되지 않는다. |
| 접근 권한 거부·철회 | 사진 선택을 취소해도 기록과 로그인은 동작한다. 설정에서 권한을 바꾸고 복귀해도 다른 사진이 올라가지 않는다. |
| 친구·공개 피드·그룹 | 인증된 게스트와 회원은 닉네임을 검색하고 신고 결과를 보고 차단·해제를 한다. 세션 없는 검색은 거절된다. 다른 계정에서는 신고자와 신고 설명을 읽을 수 없다. 익명 투표는 다른 투표자의 선택을 표시하지 않는다. |
| 미가입·회원 탈퇴 | 약관 동의 전에도 탈퇴를 열 수 있다. 오래된 로그인은 재인증하며 계정과 확인 문구가 맞아야 진행된다. 202 응답은 정리 중으로 표시한다. |
| 로그아웃과 계정 전환 | 이전 회원의 감상평, 신고 내역, 프로필과 캐시가 다음 회원 화면에 보이지 않는다. 기기 보관분은 계정 자료와 분리한다. |
| 접근성·화면 | 작은 화면, 가로·세로 변경, 큰 글자, VoiceOver·TalkBack, 키보드와 뒤로 가기, 오프라인 복귀에서 약관·신고·탈퇴 조작이 가능하다. |

## 4. 마켓 입력 자료

운영 웹을 먼저 올리고 로그아웃한 기기에서 링크가 열리는지 확인한다.

| 용도 | 후보 주소 |
| --- | --- |
| 개인정보 처리방침 | [개인정보 처리방침](https://moviemo.app/privacy) |
| 약관 | [이용약관](https://moviemo.app/terms) |
| 지원·권리침해 신고 | [문의와 신고](https://moviemo.app/support) |
| 앱 외부에서 삭제 요청 | [계정 삭제](https://moviemo.app/account/delete) |

- [ ] 마켓에 등록할 제목과 소개, 영화 기록·캘린더·공유 화면의 실제 스크린샷, 아이콘, 연락처, 연령·콘텐츠 등급, 출시 국가와 가격을 확인한다. 실제 회원 데이터가 보이는 이미지는 쓰지 않는다.
- [ ] [개인정보 표시](https://developer.apple.com/app-store/app-privacy-details/)와 [데이터 보안](https://support.google.com/googleplay/android-developer/answer/10787469?hl=ko)에 인증 ID·이메일, 사진, 기록·친구·그룹·신고, 서버 접속 정보와 외부 SDK를 각각 대조한다. 기기 밖 전송 여부, 계정과 연결되는지, 목적, 선택 가능 여부, 삭제 범위를 확인한다. 웹의 선택 통계를 네이티브 앱에 그대로 적용하지 않는다.
- [ ] 실제 서명 산출물의 권한, 추적 및 광고 식별자 사용 여부, iOS 개인정보 매니페스트, Android 대상 API와 마켓 콘솔의 제출 경고를 확인한다.
- [ ] 심사자가 쓸 전용 계정과 경로를 제출 화면에만 제공한다. 가입 없이 기록하는 방법, 내 프로필에서 회원 탈퇴, 신고·차단과 문의 방법을 안내한다. 심사 계정 비밀값은 저장소나 PR에 적지 않는다.
