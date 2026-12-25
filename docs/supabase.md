# Supabase 연결

Moviemo는 Supabase Auth로 로그인하고, Next.js API가 토큰을 검증한 뒤 Supabase PostgreSQL에 기록을 저장합니다. 웹과 React Native 앱은 공개용 키를 사용합니다. 가입 동의 저장, 프로필 사진 관리와 운영자의 탈퇴 계정 정리에는 서버 전용 키가 필요합니다.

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

Authentication에서 Email과 이메일 확인(Confirm email)을 활성화합니다. 최소 비밀번호 길이는 8자 이상을 권장합니다. 이메일로 가입할 때는 메일의 **6자리 인증번호**를 무비모에 입력합니다. 다른 기기에서 메일을 읽어도 가입을 시작한 화면에 번호를 입력할 수 있습니다. 기존 회원은 계속 이메일과 비밀번호로 로그인합니다.

운영 프로젝트의 Authentication → URL Configuration에서 Site URL을 `https://moviemo-app.vercel.app`으로 설정하고 아래 주소를 Redirect URLs에 등록합니다.

| 환경 | 소셜 로그인과 기존 가입 링크 | 비밀번호 재설정 |
| --- | --- | --- |
| 무비모 | `https://moviemo-app.vercel.app/auth/callback` | `https://moviemo-app.vercel.app/auth/reset-password` |
| 기존 주소 | `https://scenelog-nine.vercel.app/auth/callback` | `https://scenelog-nine.vercel.app/auth/reset-password` |
| 로컬 | `http://localhost:3000/auth/callback` | `http://localhost:3000/auth/reset-password` |

로컬 전용 Supabase 프로젝트의 Site URL은 `http://localhost:3000`입니다. 다른 포트를 쓰면 같은 두 경로를 추가합니다. 소셜 로그인, 비밀번호 재설정, 전환 전에 받은 가입 링크는 PKCE를 사용하므로 요청한 브라우저와 주소에서 엽니다.

### 무비모 가입 동의

웹의 [이용약관](../apps/web/src/app/terms/page.tsx)과 [개인정보 처리방침](../apps/web/src/app/privacy/page.tsx)은 비회원도 읽을 수 있습니다. 가입 시 만 14세 이상 확인, 약관 동의, 처리방침 확인을 구분합니다. 선택 통계는 이 과정에서 켜지지 않습니다.

이메일은 인증을 완료한 계정에, 소셜 가입은 같은 탭의 요청 번호가 일치하는 계정에 동의를 이어서 저장합니다. 소셜 로그인에서 자동으로 계정이 생겼거나 이전 선택을 확인할 수 없으면 인증 후 가입 마무리 화면에서 직접 확인합니다. 이 시점에 로그아웃해도 Supabase의 인증 계정이 자동으로 삭제되지는 않습니다.

`POST /api/auth/signup-consent`는 세션을 검증하고 현재 문서 버전과 필수 값이 모두 맞을 때만 Supabase Auth의 [관리자 API](https://supabase.com/docs/reference/javascript/auth-admin-updateuserbyid)로 해당 사용자의 `app_metadata.moviemo_signup_consent`에 항목별 값, 두 버전과 서버 시각을 저장합니다. 사용자가 수정할 수 있는 `user_metadata`는 근거로 쓰지 않습니다. 새 테이블은 필요 없습니다. 이 기록은 현재 버전 확인용이며 모든 버전의 변경 이력은 보관하지 않습니다.

[운영 정보 확인표](policy-operations.md)와 공개 문구를 대조합니다. 약관과 처리방침의 문서 기준일은 각 페이지의 `documentDate`에 표시합니다. 화면 표시만 바꿀 때는 [가입 정책](../apps/web/src/lib/signup-policy.ts)의 동의 버전과 최초 적용 시각을 유지합니다. 최초 기준 시각 전에 생성된 회원에게는 소급하지 않습니다.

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

### React Native 앱 연결

앱은 자체 화면에서 Supabase Auth와 통신하고 세션의 액세스 토큰을 Next.js API에 보냅니다. 서버는 요청마다 토큰을 검증합니다. 앱 화면을 표시할 때 웹 HTML을 불러오지 않습니다.

- `apps/mobile/.env.local`의 `EXPO_PUBLIC_API_URL`에 앱과 같은 버전의 API가 있는 HTTPS 서버 주소를 지정합니다. 끝에 `/api`를 붙이지 않습니다. 개발 빌드는 루프백 HTTP도 허용합니다. [실기기 빌드와 Android 로컬 연결](../README.md#모바일)을 참고하세요.
- 앱을 열면 `GET /api/auth/mobile-config`에서 웹 서버의 HTTPS 프로젝트 주소와 `sb_publishable_` 공개 키를 읽습니다. 프로젝트를 고정하려면 `EXPO_PUBLIC_SUPABASE_URL`을 설정하세요. `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`도 지정하면 두 값을 직접 사용합니다. 현재 서버와 같은 프로젝트인지 확인하세요. 앱에는 서버 전용 키나 DB 연결 정보를 넣지 않습니다.
- Google·카카오 로그인은 앱이 PKCE 검증값을 만들고 시스템 인증 브라우저를 엽니다. Supabase에 허용한 `https://호스트/auth/callback`이 일회용 코드와 요청 식별값을 `com.myuceller.scenelog://auth/callback`으로 전달합니다. 앱은 요청과 응답이 일치하면 코드로 세션을 받습니다. 로그인 취소와 5분 만료 뒤에는 이전 응답을 쓰지 않습니다. 중간에 앱이 종료되면 처음부터 다시 인증합니다.
- 이메일 가입과 비밀번호 재설정은 앱에서 메일을 요청하고 인증 화면을 열어 둡니다. 메일에 인증번호가 있으면 앱에 입력합니다. 확인 링크가 있으면 같은 기기에서 눌러 시스템 브라우저를 거쳐 앱으로 돌아옵니다. 웹에서 요청한 비밀번호 재설정은 기존 `/auth/reset-password`를 사용합니다.
- 앱은 기기 식별자를 수집하지 않습니다. 세션과 미완료 기록 이전 정보는 AES-GCM으로 암호화해 앱 파일로 보관합니다. API 서버 주소와 Supabase 프로젝트별로 키를 분리해 SecureStore에 보관합니다. 연결할 계정의 세션은 사용자가 이전을 승인하기 전까지 메모리에만 둡니다.

**구버전에서 업데이트할 때** 기존 WebView 저장소와 새 앱의 세션 저장소는 분리됩니다. 기존 회원은 첫 실행 후 같은 계정으로 한 번 다시 로그인하면 서버 기록을 조회할 수 있습니다. **게스트는 업데이트·앱 삭제·기기 변경·서버 주소 변경 전에 기존 앱에서 계정 연동을 완료하고 다른 기기에서 기록을 확인하세요.** 새 앱은 이전 저장소의 게스트를 자동으로 찾지 못합니다. 웹 코드에 남아 있는 앱 메시지 처리 경로는 구버전 호환용입니다.

### 앱의 익명 로그인과 기록 연동

1. 대상 DB를 확인하고 저장소 루트에서 `npm run db:check`로 `0020_guest_account_guards.sql`을 포함한 마이그레이션 이력을 검사합니다. 이력이 다르면 [DB 협업 가이드](database.md)에 따라 먼저 대상과 누락된 변경을 확인합니다. DB에서 구버전 API의 게스트 회원 프로필 생성과 이전된 보관함의 지연 저장을 차단합니다.
2. Supabase Auth에서 [Manual Linking](https://supabase.com/docs/reference/javascript/auth-linkidentity)을 켜고 아래 Google·카카오 설정을 확인합니다. **공유 프로젝트의 [Anonymous Sign-Ins](https://supabase.com/docs/guides/auth/auth-anonymous)는 dev 머지와 새 API 배포 확인 전까지 꺼 둡니다.** 이 단계에서는 기존 세션을 복원하고 세션이 없으면 해당 API 서버 주소 전용 기기 보관함에 기록을 저장합니다.
3. 새 버전의 로그인·계정별 기록 저장과 조회를 확인한 다음 익명 로그인을 활성화합니다. 앱은 저장된 세션을 먼저 확인하고 세션과 기기 기록이 모두 없을 때만 `signInAnonymously()`를 호출합니다. 새 게스트로 기록을 저장하고 앱을 다시 열어 같은 기록이 유지되는지 확인합니다. 일반 브라우저에서는 익명 세션을 만들지 않습니다.

**기기에만 저장된 기록**은 세션과 별도로 암호화합니다. 앱의 **백업**에서 인증하고 합치기를 승인하면 `GET /api/archive`로 대상 계정의 최신 기록과 버전을 읽고 `PUT /api/archive`로 기존 기록과 합친 내용을 저장합니다. 기존 API의 전체 요청 한도는 4,000,000바이트입니다. 저장 응답과 계정 연결을 확인한 뒤 기기 원본을 정리합니다. 전송 결과가 불확실하면 원본을 보존하고 같은 계정으로만 재시도합니다. 서버에 같은 관람 ID와 내용이 이미 있다면 중복 저장하지 않습니다. 관람 ID는 같은데 내용이 다르면 자동으로 덮어쓰지 않습니다.

익명 사용자도 `authenticated` 역할을 받습니다. 익명 로그인을 켜기 전에 공개 스키마와 Storage의 회원 전용 RLS 정책에서 `is_anonymous` 조건을 점검하고 익명 가입 요청 제한을 확인하세요. CAPTCHA를 강제하면 앱의 익명 가입에도 검증 토큰 전달이 필요합니다.

서버의 익명 세션에서 처음 쓰는 Google 계정은 `linkIdentity()`로 기존 사용자 ID를 유지합니다. [Supabase의 익명 계정 전환](https://github.com/supabase/auth/blob/master/internal/api/identity.go#L185-L207)에는 확인된 이메일이 필요합니다. Moviemo는 카카오에서 이메일을 요청하지 않으므로 카카오는 신규·기존 모두 별도 로그인 후 기록 이전을 확인합니다.

카카오 또는 기존 계정으로 로그인한 후에는 사용자가 합치기를 승인해야 합니다. `POST /api/archive/merge`는 `Authorization`의 회원 토큰과 `X-Anonymous-Authorization`의 게스트 토큰을 모두 Auth 서버에서 검증합니다. 두 헤더 모두 로그에 남기지 마세요. 한 트랜잭션에서 관람 기록과 찜을 옮기고 동일한 두 계정의 재시도는 중복 처리하지 않습니다. 합친 기록에는 기존 계정의 공개 범위가 적용됩니다.

### Google과 카카오 로그인

로그인과 회원가입 화면에는 Google과 카카오 버튼이 기본으로 표시됩니다. 버튼 표시용 환경변수는 필요 없습니다. OAuth Client Secret은 Supabase 콘솔에만 입력합니다.

1. **Google**은 Google Cloud에서 웹 애플리케이션용 OAuth 클라이언트를 만들고, 승인된 리디렉션 URI에 Supabase가 Google 제공자 화면에서 표시하는 콜백 URL을 등록합니다. Supabase **Authentication → Sign In / Providers → Google**에 Client ID와 Client Secret을 입력합니다. [Supabase Google 설정](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)
2. **카카오**는 Kakao Developers에서 카카오 로그인을 켜고, REST API 키의 리디렉션 URI에 Supabase가 Kakao 제공자 화면에서 표시하는 콜백 URL을 등록합니다. 카카오 로그인 Client Secret을 발급·활성화한 뒤 Supabase **Authentication → Sign In / Providers → Kakao**에 REST API 키와 Client Secret을 입력합니다. Moviemo는 닉네임과 프로필 사진만 동의 항목으로 요청합니다. 카카오 개발자 콘솔에 두 항목을 설정하고, Supabase Kakao 설정에서 **Allow users without an email**을 켭니다. [Supabase 카카오 설정](https://supabase.com/docs/guides/auth/social-sign-in/auth-kakao)
3. Supabase **Authentication → URL Configuration**에 위의 Moviemo `/auth/callback` 주소를 등록합니다. 제공자 콘솔에는 **Supabase 콜백**, Supabase의 Redirect URLs에는 **Moviemo 콜백**을 넣습니다. [Supabase 리디렉션 URL 설정](https://supabase.com/docs/guides/auth/redirect-urls)

### 후속 작업 — 서비스 표시 이름을 무비모로 통일

- [ ] 앱과 웹에서 사용자에게 보이는 ‘신록’, ‘신로그’, ‘SCENELOG’를 ‘무비모’(영문 ‘Moviemo’)로 통일합니다. 패키지명, 번들 ID, URL 스킴, 리디렉션 URI는 일괄 변경하지 않습니다.
- [ ] Android에서 카카오 로그인 중 보인 이전 이름의 출처를 확인합니다. Kakao Developers와 Google Cloud의 앱 표시 이름이 로그인·동의 화면에 쓰이는지 확인하고, 이전 이름이 남아 있으면 수정합니다.
- [ ] Android와 iOS에서 Google과 카카오로 각각 로그인해 로그인·동의 화면부터 앱 복귀까지 서비스 이름이 일관되게 표시되는지 확인합니다.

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
