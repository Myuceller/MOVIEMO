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

EAS를 쓸 경우 `apps/mobile`에서 조직과 프로젝트 연결 상태를 확인한다. 기존 `com.myuceller.scenelog` 번들 ID·패키지명·복귀 스킴 및 slug를 유지했다. 새 앱으로 잘못 등록하지 않도록 App Store Connect·Play Console의 기존 등록 내역과 대조한다. 원격 버전 번호를 처음 쓰는 경우 [Expo 버전 관리](https://docs.expo.dev/build-reference/app-versions/)에 따라 기존 스토어의 마지막 번호를 확인한다. 앱 아이콘은 웹 로고를 1024px 불투명 PNG로 변환한 파일이다. 마켓별 마스크와 배경은 기기에서 확인한다.

서명 프로필은 명시적인 HTTPS API 주소가 필요하다. `preview`는 두 개의 기존 운영 호스트를 거부한다. 다른 도메인의 실제 연결 대상까지 자동 판별하지 않으므로 앱과 웹의 환경을 직접 대조한다. 별도의 Supabase 값을 생략하면 `GET /api/auth/mobile-config`가 공개 URL과 publishable key를 제공한다.

## 2. 인증과 계정

- Supabase의 허용된 복귀 주소에 각 대상의 `/auth/callback`을 등록한다. 로그인 시작 앱이 PKCE 검증값을 보관하고 HTTPS 웹 페이지는 고정 스킴으로 상태값과 일회용 코드 또는 실패 신호만 전달한다. 취소, 다른 앱 열기 차단, 콜백 재사용과 만료도 확인한다.
- 이메일 가입·재인증, Google, 카카오 로그인을 실제 제공자에서 시험한다. 카카오 이메일이 없는 계정과 [외부 연결 해제](kakao-unlink.md)도 포함한다. 비회원은 기기에만 기록하고 별도 익명 Auth 계정을 만들지 않는다. 이전 개발판 익명 계정이나 진행 중인 서버 이전 정보가 있으면 원본 인증 파일을 보존하고 계정 문의로 안내한다. 해당 서버 기록은 자동 이관하지 않는다.
- 가입 전 계정은 동의를 완료하기 전까지 회원 데이터를 사용하지 않는다. [공통 문서 버전](../packages/domain/src/signup-documents.ts)은 앱에도 들어간다. 문서 개정 시 구버전 앱에서 가입을 마칠 수 있는지 확인하고 업데이트를 안내한다.
- **iOS 제출 전 결정**. 현재 Google·카카오 로그인은 유지하고 Apple 로그인은 기본 비활성화했다. [Apple 4.8](https://developer.apple.com/app-store/review/guidelines/#login-services)의 동등한 로그인 요건과 적용 여부를 검토한다. Apple 방식을 채택하면 [Supabase 설정](https://supabase.com/docs/guides/auth/social-sign-in/auth-apple), 비밀키 갱신, 비공개 이메일 중계, 탈퇴 시 토큰 취소와 서버 간 알림을 먼저 준비한다. [Apple 계정 삭제 지침](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/)은 한국 개발자의 신규 Services ID 알림 엔드포인트도 설명한다. 현재 코드에는 Apple 토큰 폐기나 알림 수신이 없다. 검증이 끝나기 전에는 `EXPO_PUBLIC_APPLE_SIGN_IN=true`를 설정하지 않는다.

## 3. 실기기에서 확인할 결과

| 시나리오 | 통과 기준 |
| --- | --- |
| 기기 저장 → 앱 종료 → 재시작 | 비회원 기록이 남는다. 백업을 미루고 로그인하면 회원 보관함에 자동 업로드되지 않는다. 나중에 본인이 선택할 때만 합친다. |
| 백업 중 연결 끊김·충돌·한 번에 4,000,000바이트 초과 | 저장 완료로 오인하지 않는다. 원본을 유지하고 로그인만 진행할 수 있다. 같은 기록은 재시도 시 중복되지 않는다. |
| 접근 권한 거부·철회 | 사진 선택을 취소해도 기록과 로그인은 동작한다. 설정에서 권한을 바꾸고 복귀해도 다른 사진이 올라가지 않는다. |
| 친구·공개 피드·그룹 | 비회원은 회원 검색이 안 된다. 회원은 신고 결과를 보고 차단·해제를 한다. 다른 계정에서는 신고자와 신고 설명을 읽을 수 없다. 익명 투표는 다른 투표자의 선택을 표시하지 않는다. |
| 미가입·회원 탈퇴 | 약관 동의 전에도 탈퇴를 열 수 있다. 오래된 로그인은 재인증하며 계정과 확인 문구가 맞아야 진행된다. 202 응답은 정리 중으로 표시한다. |
| 로그아웃과 계정 전환 | 이전 회원의 감상평, 신고 내역, 프로필과 캐시가 다음 회원 화면에 보이지 않는다. 기기 보관분은 계정 자료와 분리한다. |
| 접근성·화면 | 작은 화면, 가로·세로 변경, 큰 글자, VoiceOver·TalkBack, 키보드와 뒤로 가기, 오프라인 복귀에서 약관·신고·탈퇴 조작이 가능하다. |

## 4. 마켓 입력 자료

운영 웹을 먼저 올리고 로그아웃한 기기에서 링크가 열리는지 확인한다.

| 용도 | 후보 주소 |
| --- | --- |
| 개인정보 처리방침 | [개인정보 처리방침](https://moviemo-app.vercel.app/privacy) |
| 약관 | [이용약관](https://moviemo-app.vercel.app/terms) |
| 지원·권리침해 신고 | [문의와 신고](https://moviemo-app.vercel.app/support) |
| 앱 외부에서 삭제 요청 | [계정 삭제](https://moviemo-app.vercel.app/account/delete) |

- [ ] 마켓에 등록할 제목과 소개, 영화 기록·캘린더·공유 화면의 실제 스크린샷, 아이콘, 연락처, 연령·콘텐츠 등급, 출시 국가와 가격을 확인한다. 실제 회원 데이터가 보이는 이미지는 쓰지 않는다.
- [ ] [개인정보 표시](https://developer.apple.com/app-store/app-privacy-details/)와 [데이터 보안](https://support.google.com/googleplay/android-developer/answer/10787469?hl=ko)에 인증 ID·이메일, 사진, 기록·친구·그룹·신고, 서버 접속 정보와 외부 SDK를 각각 대조한다. 기기 밖 전송 여부, 계정과 연결되는지, 목적, 선택 가능 여부, 삭제 범위를 확인한다. 웹의 선택 통계를 네이티브 앱에 그대로 적용하지 않는다.
- [ ] 실제 서명 산출물의 권한, 추적 및 광고 식별자 사용 여부, iOS 개인정보 매니페스트, Android 대상 API와 마켓 콘솔의 제출 경고를 확인한다.
- [ ] 심사자가 쓸 전용 계정과 경로를 제출 화면에만 제공한다. 가입 없이 기록하는 방법, 내 프로필에서 회원 탈퇴, 신고·차단과 문의 방법을 안내한다. 심사 계정 비밀값은 저장소나 PR에 적지 않는다.
