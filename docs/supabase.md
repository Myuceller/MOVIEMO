# Supabase 연결

Moviemo는 Supabase Auth로 로그인하고, Next.js API가 토큰을 검증한 뒤 Supabase PostgreSQL에 기록을 저장합니다. 브라우저는 공개용 키를 사용합니다. 가입 동의 저장, 프로필 사진 관리와 운영자의 탈퇴 계정 정리에는 서버 전용 키가 필요합니다.

## 1. 개발용 프로젝트와 환경변수

두 사람이 같은 개발 프로젝트를 사용합니다. `apps/web/.env.example`을 참고해 각자의 `apps/web/.env.local`에 입력하세요. 이미 있는 파일을 덮어쓰지 말고 TMDB 토큰을 유지합니다.

| 항목 | 가져오는 곳 |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | 프로젝트의 API 설정 / Connect에서 Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | API Keys의 `sb_publishable_...` 키 |
| `SUPABASE_SECRET_KEY` | API Keys의 서버 전용 secret 키. 가입 동의 저장, 프로필 사진 관리와 [탈퇴 계정 정리](database.md#탈퇴-계정-정리)에 사용 |
| `KAKAO_ADMIN_KEY` | 카카오 로그인을 제공하는 동일한 카카오 앱의 서버 전용 Admin 키. 탈퇴 시 [연결 해제](https://developers.kakao.com/docs/ko/kakaologin/rest-api)에 사용. REST API 키나 Client Secret과 구분 |
| `DATABASE_URL` | Connect → Session pooler → PostgreSQL URI |
| `DATABASE_MIGRATION_URL` | 별도 연결을 쓸 때만 설정. 기본은 비워 두기 |

DB URI의 `[YOUR-PASSWORD]`는 프로젝트 생성 시 지정한 **DB 비밀번호**로 바꿉니다. Supabase 로그인 비밀번호나 API 키가 아닙니다. 특수문자는 URL 인코딩해야 합니다. 연결 URI 끝에 `?sslmode=verify-full`을 붙입니다. 이미 query string이 있으면 `&sslmode=verify-full`을 사용하고 중복된 sslmode는 없앱니다. Supabase 호스트는 서버 코드가 공식 공개 CA(`apps/web/src/server/db/supabase-ca.json`)를 사용해 인증서와 호스트를 검증합니다. 이 인증서는 비밀 키가 아니므로 Git으로 공유하며 친구가 별도로 내려받거나 절대 경로를 설정할 필요가 없습니다. Supabase CA가 교체되면 공식 대시보드 다운로드와 비교해 갱신합니다. 검증은 끄지 않습니다.

Session pooler는 IPv4에서도 연결할 수 있어 로컬 개발 기본값으로 사용합니다. 서버리스 배포 시 런타임은 Transaction pooler, 마이그레이션은 Session pooler 또는 direct connection으로 분리할 수 있습니다. 이 코드는 이름 있는 prepared statement를 사용하지 않습니다.

공개 URL·publishable key는 브라우저에서 사용됩니다. DB URL은 서버 전용 비밀이며 `NEXT_PUBLIC_`을 붙이지 않습니다. `apps/web/.env.local`을 Git에 올리지 않습니다.

## 2. 로그인 설정

### 앱 게스트 활성화

1. 격리 프로젝트에서 [게스트 프로필과 구버전 호환 API](database.md#0030-앱-게스트와-계정-연결)를 확인합니다. 앱 업데이트 전에 모든 서버가 구버전의 계정 이전 요청에도 결과만 반환하는지 검사합니다.
2. 웹 API와 앱이 같은 Supabase 프로젝트를 쓰는지 확인합니다. [수동 계정 연결](https://supabase.com/docs/guides/auth/auth-anonymous/convert)을 활성화하고 Google·카카오 복귀 주소를 확인합니다. 이메일 가입은 **Change email address** 템플릿에도 `{{ .Token }}`을 넣어 인증번호를 전달합니다. 기존 가입 메일과 별도입니다.
3. DB 반영과 API 배포가 끝난 뒤에만 [Anonymous Sign-Ins](https://supabase.com/docs/guides/auth/auth-anonymous)를 켭니다. 회원 가입 전에도 서버에 기록이 저장됩니다. 가입 요청 제한과 비정상 계정 생성을 점검하고, 게스트 데이터의 삭제·보관과 문의 절차를 정한 뒤 공개합니다. 기존 세션이 살아 있는 게스트를 일괄 정리하지 않습니다.
4. 게스트로 친구를 추가하고 그룹 투표에 참여한 뒤 앱을 다시 엽니다. 새로 가입해도 ID와 활동이 유지되는지 확인합니다. 다른 게스트로는 기존 회원 로그인과 로그아웃을 차례로 시도해 유효한 게스트 세션이 복원되는지 확인합니다. 익명 로그인을 끄면 새 게스트는 기기 저장 모드로 시작합니다. 기존 세션을 초기화하지 않습니다.

### 이메일 및 로그인 복귀 주소

Authentication에서 Email과 이메일 확인(Confirm email)을 활성화합니다. 최소 비밀번호 길이는 8자 이상을 권장합니다. 이메일로 가입할 때는 메일의 **6자리 인증번호**를 무비모에 입력합니다. 다른 기기에서 메일을 읽어도 가입을 시작한 화면에 번호를 입력할 수 있습니다. 기존 회원은 계속 이메일과 비밀번호로 로그인합니다.

운영 프로젝트의 **Authentication → URL Configuration**에서 아래 주소를 Redirect URLs에 등록하고 Site URL을 `https://moviemo.app`으로 설정합니다. 기존 주소에서 시작한 로그인과 비밀번호 재설정도 완료할 수 있도록 두 Vercel 주소를 유지합니다.

| 환경 | 소셜 로그인과 기존 가입 링크 | 비밀번호 재설정 |
| --- | --- | --- |
| 무비모 | `https://moviemo.app/auth/callback` | `https://moviemo.app/auth/reset-password` |
| 기존 무비모 주소 | `https://moviemo-app.vercel.app/auth/callback` | `https://moviemo-app.vercel.app/auth/reset-password` |
| 기존 Scenelog 주소 | `https://scenelog-nine.vercel.app/auth/callback` | `https://scenelog-nine.vercel.app/auth/reset-password` |
| 로컬 | `http://localhost:3000/auth/callback` | `http://localhost:3000/auth/reset-password` |

로컬 전용 Supabase 프로젝트의 Site URL은 `http://localhost:3000`입니다. 다른 포트를 쓰면 같은 두 경로를 추가합니다. 소셜 로그인, 비밀번호 재설정, 전환 전에 받은 가입 링크는 PKCE를 사용하므로 요청한 브라우저와 주소에서 엽니다.

### 무비모 가입 동의

웹의 [이용약관](../apps/web/src/app/terms/page.tsx)과 [개인정보 처리방침](../apps/web/src/app/privacy/page.tsx)은 비회원도 읽을 수 있습니다. 가입 시 만 14세 이상 확인, 약관 동의, 처리방침 확인을 구분합니다. 선택 통계는 이 과정에서 켜지지 않습니다.

이메일은 인증을 완료한 계정에, 소셜 가입은 같은 탭의 요청 번호가 일치하는 계정에 동의를 이어서 저장합니다. 소셜 로그인에서 자동으로 계정이 생겼거나 이전 선택을 확인할 수 없으면 인증 후 가입 마무리 화면에서 직접 확인합니다. 이 시점에 로그아웃해도 Supabase의 인증 계정이 자동으로 삭제되지는 않습니다.

`POST /api/auth/signup-consent`는 세션을 검증하고 현재 문서 버전과 필수 값이 모두 맞을 때만 Supabase Auth의 [관리자 API](https://supabase.com/docs/reference/javascript/auth-admin-updateuserbyid)로 해당 사용자의 `app_metadata.moviemo_signup_consent`에 항목별 값, 두 버전과 서버 시각을 저장합니다. 사용자가 수정할 수 있는 `user_metadata`는 근거로 쓰지 않습니다. 새 테이블은 필요 없습니다. 이 기록은 현재 버전 확인용이며 모든 버전의 변경 이력은 보관하지 않습니다.

[운영 정보 확인표](policy-operations.md)와 공개 문구를 대조합니다. 약관과 처리방침의 문서 기준일은 각 페이지의 `documentDate`에 표시합니다. 화면 표시만 바꿀 때는 [가입 정책](../apps/web/src/lib/signup-policy.ts)의 동의 버전과 최초 적용 시각을 유지합니다. 최초 기준 시각 전에 생성된 회원에게는 소급하지 않습니다.

2026년 12월 31일 개정은 앱 게스트가 같은 ID로 가입하는 경우와 기존 회원으로 로그인해 두 계정을 따로 쓰는 경우를 구분합니다. 웹과 앱은 신규 가입 시 약관과 처리방침 모두 `2026-12-31.1`을 제출합니다. 서버에 이미 저장된 `2026-12-29.1`과 `2026-12-25.1`의 유효한 동의 기록은 유지합니다. 배포 전 구버전 앱의 업데이트 안내를 확인합니다.

2026년 12월 25일 개정은 앱 저장·인증, 신고·차단·제재와 카카오 알림을 추가합니다. 웹과 앱이 [같은 문서 버전](../packages/domain/src/signup-documents.ts)을 사용합니다. 직전 약관 `2026-12-23.1`과 처리방침 `2026-12-23.2`를 함께 확인한 회원도 유효한 서버 기록이 있으면 유지합니다. 새 버전과 구 버전을 섞은 동의는 받지 않습니다. 운영 전 변경 고지와 재동의 필요성을 확인합니다.

2026년 12월 23일 개정은 탈퇴·문의 경로와 정보 처리 안내를 보완합니다. 신규 가입은 현재 약관과 처리방침 조합만 받습니다. 서버에 저장된 이전 두 조합은 필수 항목과 확인 시각이 유효하면 유지합니다. 선택 통계 동의는 별도입니다. 공개 전 개정 공지와 재동의 필요 여부를 검토합니다.

신규 테스트 계정으로 동의 전 회원 API 거절, 인증 후 저장·세션 갱신, 새로고침·다음 로그인, 실패 후 재시도와 가입 중단을 확인합니다. 콜백 복귀 주소와 회원의 공개 범위는 [권한 점검](permissions-review.md)과 함께 확인합니다.

### 회원가입 인증번호 설정

가입 요청(`signUp`) 후 세션이 없으면 사용자가 입력하거나 붙여넣은 여섯 자리를 [`verifyOtp({ email, token, type: "email" })`](https://supabase.com/docs/reference/javascript/auth-verifyotp)로 확인합니다. 앞자리 0이 사라지지 않도록 `token`은 문자열로 전달합니다.

인증하지 않은 계정으로 로그인해도 번호를 입력하거나 메일을 다시 받을 수 있습니다. 재전송은 `resend({ type: "signup", email })`을 사용합니다. 화면의 **60초**는 다시 보내기까지 남은 시간입니다. 인증번호의 유효기간은 Supabase의 Email OTP Expiration 설정을 따릅니다.

Supabase의 메일 설정은 같은 프로젝트를 사용하는 모든 환경에 적용됩니다. 웹 배포만으로는 메일 내용이 바뀌지 않습니다.

1. 전환 전에 기존 가입 메일 제목·본문과 Email OTP Length 값을 보관합니다. 먼저 인증번호 입력 화면과 기존 링크 처리 경로가 모두 있는 웹을 배포합니다.
2. **Authentication → Sign In / Providers → Email**에서 **Email OTP Length**를 `6`으로 맞춥니다. 이 값은 다른 이메일 OTP에도 적용되므로 같은 프로젝트를 쓰는 클라이언트의 입력 길이도 확인합니다.
3. **Authentication → Emails → Templates → Confirm sign up**의 제목에 `[무비모] 회원가입 인증번호`, 본문에 [가입 메일 HTML](supabase/confirm-signup.html) 전체를 넣습니다. [Supabase 템플릿 변수](https://supabase.com/docs/guides/auth/auth-email-templates) `{{ .Token }}`이 본문에 한 번 들어갑니다. Reset password와 Magic Link 템플릿은 그대로 둡니다.
4. 테스트 계정으로 가입해 번호 입력 후 로그인과 원래 화면 복귀를 확인합니다. 60초 뒤 다시 보낸 경우 가장 최근 메일의 번호로 확인합니다. 이전 화면에 입력칸이 없으면 새로고침하고 미인증 계정으로 로그인합니다. 실제 인증번호는 로그나 이슈에 남기지 않습니다.

문제가 생기면 **먼저 기존 가입 메일 템플릿과 번호 길이를 복원**하고 필요할 때 웹 배포를 되돌립니다. 이미 받은 메일의 내용은 바뀌지 않으므로, 화면과 메일의 방식이 다르면 최신 화면에서 다시 보내기를 사용합니다.

### 가입 확인 메일 발송

로컬 Moviemo가 원격 Supabase에 연결된 경우 가입 확인과 비밀번호 재설정 메일은 해당 프로젝트의 SMTP 설정으로 발송됩니다. 로컬과 운영 서버에는 각각 정확한 인증 복귀 주소를 등록합니다.

- Supabase **Authentication → Emails → SMTP Settings**에서 발송 서비스를 확인합니다. 개발용 기본 발송은 프로젝트 팀 주소와 발송 빈도에 제한이 있습니다. Gmail SMTP를 쓰는 경우 동일한 Gmail 발신 주소를 유지하고, 받는 쪽의 Gmail **원본 보기**에서 SPF·DKIM·DMARC 결과와 실제 받은편지함 도착 여부를 확인합니다. [Supabase 발송 설정](https://supabase.com/docs/guides/auth/auth-smtp) · [Gmail 원본 보기](https://support.google.com/mail/answer/29436)
- 발송 서비스를 바꿀 때는 DNS를 관리할 수 있는 발신 도메인의 SPF·DKIM을 설정하고 DMARC 정렬을 확인합니다. 인증 링크의 주소가 바뀌지 않도록 발송 서비스의 클릭 추적을 끕니다. [Gmail 발신자 가이드](https://support.google.com/mail/answer/81126) · [Supabase 이메일 템플릿](https://supabase.com/docs/guides/auth/auth-email-templates)

### Google과 카카오 로그인

로그인과 회원가입 화면에는 Google과 카카오 버튼이 기본으로 표시됩니다. 버튼 표시용 환경변수는 필요 없습니다. OAuth Client Secret은 Supabase 콘솔에만 입력합니다.

1. **Google**은 Google Cloud에서 웹 애플리케이션용 OAuth 클라이언트를 만들고, 승인된 리디렉션 URI에 Supabase가 Google 제공자 화면에서 표시하는 콜백 URL을 등록합니다. Supabase **Authentication → Sign In / Providers → Google**에 Client ID와 Client Secret을 입력합니다. [Supabase Google 설정](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)
2. **카카오**는 Kakao Developers에서 카카오 로그인을 켜고, REST API 키의 리디렉션 URI에 Supabase가 Kakao 제공자 화면에서 표시하는 콜백 URL을 등록합니다. 카카오 로그인 Client Secret을 발급·활성화한 뒤 Supabase **Authentication → Sign In / Providers → Kakao**에 REST API 키와 Client Secret을 입력합니다. Moviemo는 닉네임과 프로필 사진만 동의 항목으로 요청합니다. 카카오 개발자 콘솔에 두 항목을 설정하고, Supabase Kakao 설정에서 **Allow users without an email**을 켭니다. [Supabase 카카오 설정](https://supabase.com/docs/guides/auth/social-sign-in/auth-kakao)
3. Supabase **Authentication → URL Configuration**에 위의 Moviemo `/auth/callback` 주소를 등록합니다. 제공자 콘솔에는 **Supabase 콜백**, Supabase의 Redirect URLs에는 **Moviemo 콜백**을 넣습니다. [Supabase 리디렉션 URL 설정](https://supabase.com/docs/guides/auth/redirect-urls)

## 3. 테이블 생성과 실행

```bash
npm ci
npm run db:setup
npm run dev
```

`db:setup`은 `apps/web/.env.local`이 가리키는 DB에 SQL 마이그레이션을 적용합니다. 매번 DB를 설치하거나 켤 필요는 없습니다. 테이블은 `public`이 아닌 `moviemo` 스키마에 생성되므로 Table Editor에서 해당 스키마를 선택하세요. **Data API의 exposed schemas에 moviemo를 추가하지 않습니다.** RLS에는 브라우저 접근 정책을 두지 않고, Next.js의 DB 연결에서만 읽고 씁니다.

로그인 UI와 아카이브는 클라이언트 화면입니다. SDK가 브라우저 세션을 유지·갱신하고, Next API 요청에 access token을 Bearer로 보냅니다. 서버는 매 요청마다 `getUser(token)`으로 검증하며 브라우저의 사용자 ID를 신뢰하지 않습니다. 서버 렌더링 인증이 필요한 페이지는 별도 cookie/SSR 연동이 필요합니다. 로그아웃은 현재 브라우저 세션을 종료하며 이미 발급된 access token은 만료 시점까지 유효할 수 있습니다.

## 4. 친구의 개발 환경

친구를 Supabase 조직에 본인 계정으로 초대하고 필요한 프로젝트 권한을 부여합니다. 각자 저장소를 pull하고 `npm ci`, `apps/web/.env.local` 설정, `npm run dev`를 실행합니다. 같은 프로젝트 URL과 개발 DB 연결 정보를 사용하면 같은 DB를 봅니다. DB 비밀번호는 신뢰할 수 있는 비밀 공유 수단으로 전달하며 Git/PR에 올리지 않습니다. 실제 이용자는 각자 로그인하고 자신의 기록만 접근합니다.

테이블 변경은 [DB 협업 가이드](database.md)의 migration 파일로 공유합니다. 운영 서비스가 생기면 운영 DB는 개발 DB와 분리합니다.

## Firebase 정리

Firebase SDK·초기화 코드·환경변수·프로젝트 내부 로컬 자격 증명 파일은 Supabase 전환 시 제거합니다. 기존 Firebase 계정은 Supabase 계정으로 자동 이전되지 않습니다. Firebase 콘솔의 사용자·Firestore·프로젝트 자체 삭제와 서비스 계정 키 폐기는 별도의 원격 작업입니다. 로컬 파일 삭제가 원격 키 폐기를 의미하지 않습니다. 삭제 전에 해당 프로젝트에 다른 서비스가 있는지 확인하세요.

## 공식 문서

- [PostgreSQL 연결](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [이메일·비밀번호 인증](https://supabase.com/docs/guides/auth/passwords)
- [PKCE 인증 흐름](https://supabase.com/docs/guides/auth/sessions/pkce-flow)
- [서버에서 사용자 검증](https://supabase.com/docs/reference/javascript/auth-getuser)

공개 CA 출처: [Supabase 공식 대시보드의 다운로드 설정](https://github.com/supabase/supabase/blob/master/apps/studio/hooks/custom-content/custom-content.json), [인증서 다운로드](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt). 이 CA는 Supabase PostgreSQL 연결에만 사용합니다.
