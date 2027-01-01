# 무비모 (Moviemo)

[운영 사이트](https://moviemo.app) · [패치노트](docs/patch-notes.md) · [GitHub](https://github.com/Myuceller/MOVIEMO)

`main`에 머지하면 GitHub Actions가 검사 후 Vercel 운영 배포를 실행합니다. 최초 연결에 필요한 GitHub Secrets와 Vercel 환경변수는 [배포 가이드](docs/deployment.md)를 참고하세요.

서비스를 공개하기 전에 [출시 점검표](docs/launch-checklist.md)에서 회원 탈퇴, 신고 대응과 개인정보 관리를 확인하세요. [앱 출시까지 남은 일](docs/mobile-launch-checklist.md)에는 iPhone·Android 실기기 검사표와 마켓 제출 전 확인 사항이 있습니다.

guma & gamja의 영화 취향과 평론을 기록하는 사이트입니다.
같은 영화에 대한 서로 다른 시선을 나누고, 0.1점 단위의 세밀한 평가로 취향을 남깁니다.

웹과 앱은 TMDB에서 영화 정보를 조회하고 Supabase로 회원을 인증합니다. 웹은 계정을 연결해 개인 기록을 저장합니다. 앱은 첫 실행에 게스트로 자동 로그인합니다. 가입 전에도 영화 기록과 친구·그룹을 이용할 수 있습니다.

## 주요 기능

- 0.1점 단위 별점·리뷰·관람일·재관람 기록과 스포일러 표시
- 포스터 달력, 찜, 영화 리스트, 티어표와 개인 기록 JSON 내보내기
- OST·미장센·스토리·연출별 독립적인 평가와 취향별 추천
- 친구 요청·수락, 공통 영화 비교, 그룹 투표·추천·함께 봄·리스트 관리
- 회원 신고·차단과 신고 상태 확인, 계정 설정과 회원 탈퇴
- 별점순 또는 티어별 프린트룸과 이미지 공유

로그아웃하면 계정의 개인 기록은 화면에서 사라집니다. 웹은 둘러보기로, 앱은 기기 저장 모드로 돌아갑니다.

발견 화면과 기록할 영화 선택은 기본적으로 TMDB API를 사용합니다. **‘예시 영화 체험’을 직접 선택한 경우에만** 기존 영화 6편을 보여줍니다. 토큰 누락이나 API 장애를 샘플로 숨기지 않습니다. 실제 영화의 상세 정보는 열 때 가져오고, 저장한 영화는 검색 페이지가 바뀌거나 새로고침해도 개인 컬렉션에서 유지됩니다.

0점과 미평가는 구분합니다. 테마 점수는 전체 별점에 영향을 주지 않습니다. 재관람은 달력에 따로 기록하며, 컬렉션은 가장 최근 생성한 관람 기록의 별점을 대표로 표시합니다. 티어는 수동 지정이 우선하고, 미지정 시 S ≥4.5 / A ≥4.0 / B ≥3.0 / C ≥2.0 / D <2.0으로 분류합니다.

## 취향 지도와 달력 대표 포스터

홈의 취향 지도는 선택한 기간의 **영화별 최신 별점 중 4.0점 이상인 영화**를 장르별로 셉니다. 조각을 누르면 근거가 된 영화와 별점을 확인할 수 있습니다. 같은 영화의 재관람은 중복 집계하지 않으며, 한 영화가 여러 장르에 포함될 수 있습니다. 장르별 개수 상위 8개를 표시하고, 면적은 그중 최댓값에 비례합니다. 평가가 10편 미만이면 잠정적인 경향임을 안내합니다. 감정이나 성격을 추측하는 AI 분석은 아닙니다.

관람일지에서 날짜를 누르면 그날의 기록을 볼 수 있습니다. 여러 영화를 본 날에는 **대표 포스터**를 선택할 수 있고, 계정·날짜별 선택이 브라우저에 저장됩니다. 기본값은 가장 최근 생성한 기록이며, 선택한 기록의 날짜가 바뀌면 남은 기록 중 최신 포스터를 사용합니다.

전체·테마 별점은 별 버튼으로 정수 점수를 빠르게 고른 뒤 숫자 입력과 ± 버튼으로 0.1점씩 조절합니다. 기존 기록은 그대로 불러오며, 미평가와 0점도 계속 구분합니다.

## 공개 페이지와 검색 노출

- `/`: 로그인·개인 API와 독립적으로 사전 렌더링되는 소개 페이지. 포스터 호버·클릭 미리보기는 CSS와 작은 클라이언트 컴포넌트로 동작합니다.
- `/app`: 비로그인 둘러보기와 로그인 후 개인 작업 공간. 기존 `/#discover` 등 북마크는 해당 메뉴로 이동합니다. 비회원의 친구들 탭에서는 친구 찾기와 그룹 참여를 위한 로그인 링크만 제공합니다.
- `/films`, `/movies/[id]`: 서버가 영화 정보를 HTML로 제공하며 페이지별 제목·설명·canonical을 설정합니다. 검색 결과는 `noindex`입니다.
- `/people/[id]`: `collection_visibility = 'public'`인 기록만 읽습니다. 비공개·친구 공개 프로필은 공개 경로에서 404이며, 응답을 공유 캐시하지 않습니다.
- [사이트맵](https://moviemo.app/sitemap.xml)에는 홈, 영화 둘러보기, 감독별 영화(`/directors/bong-joon-ho`), 시상식·부문별 수상작(`/awards/oscars`, `/awards/oscars-adapted`)과 해당 작품의 상세 주소를 담습니다. 기존 `/app#lists/…` 링크도 계속 열립니다. 로그인·설정·인증·개인 작업 공간과 회원 공유 목록은 검색 색인에서 제외합니다.
- 대표 주소는 `https://moviemo.app`입니다. 공개 페이지의 canonical, 공유 미리보기와 구조화 데이터는 이 주소를 사용합니다. 기존 Vercel 주소로 저장한 기기 기록은 해당 주소에서 확인할 수 있습니다.

랜딩 문구를 수정한 뒤에는 `fonttools[woff]==4.69.1`이 설치된 Python으로 `python apps/web/scripts/subset-landing-font.py`를 실행해 작은 폰트를 다시 생성할 수 있습니다. 생성 결과와 라이선스는 저장소에 포함되므로 일반 빌드에는 Python이 필요하지 않습니다.

운영 도메인을 바꿀 때는 `NEXT_PUBLIC_SITE_URL`을 변경 후 다시 빌드하세요. 공개 기록 API는 읽기 전용이며 기존 개인 기록·친구 API의 인증 검사를 유지합니다. 기존 사용자의 공개 범위는 변경하지 않습니다.

## 기술 구성

- Next.js 16 App Router / React 19 / TypeScript strict 모드
- CSS Modules / Lucide React / ESLint
- Next.js Route Handler 기반 백엔드
- TMDB API / Zod 외부 응답 및 입력 검증 / `server-only` 서버 코드 경계
- Node.js test runner + tsx / npm 및 `package-lock.json`

## 모노레포 구조

[앱·웹 출시 점검표](docs/launch-checklist.md)에서 출시 순서, 계정과 신고 운영, 실기기 검증 및 마켓 등록 절차를 확인합니다.

npm workspaces로 웹, 모바일과 공통 패키지를 관리합니다. 아래 명령은 저장소 루트에서 실행합니다. 웹 의존성은 `npm install 패키지명 -w @moviemo/web`으로 추가하고 루트의 `package-lock.json` 하나를 공유합니다.

| 경로 | 역할 |
| --- | --- |
| `apps/mobile` | iOS·Android용 Expo 앱과 기기 기록, 계정 백업 |
| `apps/web` | Next.js 웹, API와 DB 관리 도구 |
| `packages/types` | 영화, 제작진, 친구 프로필과 취향 요약 등 공통 API 타입 |
| `packages/api-client` | 영화 목록과 상세 조회 요청 |
| `packages/i18n` | [앱과 웹의 한국어·영어 문구 관리](docs/internationalization.md) |
| `packages/domain` | 영화 추천, 테마별 순위, 친구 취향 표시와 별점별 티어 계산 |
| `db/migrations` | SQL 마이그레이션 이력 |
| `scripts/quality` | 페이지 품질과 접근성 검사 |

추천 순서와 이미 본 영화 판정은 [공통 추천 모듈](packages/domain/src/movie-recommendation.ts)에서 수정합니다. 친구 프로필 응답은 [공통 소셜 타입](packages/types/src/social.ts), 공개 가능한 취향 항목은 [취향 표시 규칙](packages/domain/src/social-taste.ts)에서 관리합니다. 웹과 앱은 `@moviemo/domain/movie-recommendation`, `@moviemo/domain/social-taste`, `@moviemo/types`에서 직접 가져옵니다. 공통 규칙은 루트에서 `npm run test:shared`로 확인합니다.

## 시작하기

Node.js 22 LTS를 권장합니다. nvm을 사용한다면 `.nvmrc`에 맞춰 `nvm install` 후 `nvm use`를 실행하세요.

```bash
npm ci
```

기존 개발 환경에서는 루트의 `.env.local`을 `apps/web/.env.local`로 옮깁니다. 대상 파일이 이미 있으면 덮어쓰지 말고 필요한 항목만 추가하세요. 처음 설정하는 경우에만 아래 예시 파일을 복사합니다. Windows PowerShell에서는 `Copy-Item apps/web/.env.example apps/web/.env.local`을 사용합니다.

```bash
cp -n apps/web/.env.example apps/web/.env.local
```

[TMDB API 설정](https://www.themoviedb.org/settings/api)에서 발급받은 **API Read Access Token**을 `apps/web/.env.local`에 넣습니다. v3 API Key가 아닌 읽기 액세스 토큰을 사용합니다.

```dotenv
TMDB_READ_ACCESS_TOKEN=발급받은_토큰
```

- `Bearer ` 접두사 없이 토큰 값만 입력합니다.
- `NEXT_PUBLIC_` 접두사를 붙이지 않습니다. 토큰은 서버에서만 사용합니다.
- `apps/web/.env.local`은 Git에서 제외됩니다. 커밋하거나 채팅에 공유하지 않습니다.
- 환경변수를 변경했다면 개발 서버를 다시 실행합니다.

```bash
npm run dev
```

[http://localhost:3000](http://localhost:3000)에서 인기 영화와 제목 검색을 확인합니다.
토큰 없이도 빌드와 자동 테스트는 실행할 수 있습니다. 토큰이 없으면 영화 API는 `503 TMDB_NOT_CONFIGURED`를 반환하고 화면에는 오류 및 재시도 상태가 표시됩니다. 샘플 데이터로 자동 대체하지 않습니다. 화면의 ‘예시 영화로 체험하기’ 버튼으로 로컬 기능을 별도 확인할 수 있습니다.

로그인은 **Supabase Auth**, 데이터 저장은 **Supabase PostgreSQL**, API·권한 검사는 **Next.js**에서 담당합니다. [Supabase 설정 가이드](docs/supabase.md)를 따라 `apps/web/.env.local`을 채우고 `npm run db:setup`으로 테이블을 생성하세요. 이후에는 `npm run dev`로 Next.js만 실행하면 됩니다. 두 개발자 모두 같은 개발용 Supabase 프로젝트에 연결하므로 로컬 DB 설치나 서비스 계정 JSON은 필요하지 않습니다. 기존 Firebase 계정·기록은 자동 이전하지 않으며 Supabase에서 새로 가입합니다.

### 모바일

앱은 React Native와 Expo로 화면을 그리고 React Navigation으로 이동합니다. Next.js가 제공하는 JSON API에서 영화·관람 기록·소셜 데이터를 가져옵니다. 웹의 소개 페이지나 `/app`을 불러오지 않습니다. Google은 기기의 계정 선택 또는 시스템 인증 창을 사용하고 카카오는 설치된 카카오톡으로 연결합니다. [앱 로그인 설정](docs/mobile-release.md#google카카오-앱-로그인)을 먼저 확인하세요.

> **이전 앱을 사용했다면** 게스트로 쓰고 있다면 업데이트 전에 기존 앱에서 새로 가입하고 웹에서 같은 계정으로 기록을 확인하세요. 새 앱은 구버전 WebView의 저장소를 읽지 않습니다. 회원은 업데이트 후 같은 계정으로 한 번 다시 로그인하면 서버에 저장한 기록을 볼 수 있습니다. 연동하지 않은 게스트는 기존 세션을 잃으면 기록을 복구하기 어렵습니다.

#### 실행과 서버 연결

1. 저장소 루트에서 `npm ci`로 의존성을 설치합니다. 로컬 API를 쓸 때는 같은 브랜치에서 `npm run dev:web`을 실행합니다. 배포된 API를 쓰는 경우 해당 서버에 앱과 호환되는 API와 인증 콜백이 있어야 합니다.
2. [모바일 환경변수 예시](apps/mobile/.env.example)를 참고해 `apps/mobile/.env.local`에 `EXPO_PUBLIC_API_URL`을 설정합니다. 주소에는 `/api`나 `/app`을 붙이지 않습니다. 실기기 로그인은 두 기기와 시스템 브라우저에서 접근할 수 있는 같은 HTTPS 서버를 사용하세요. 폰에서 `localhost`는 폰 자체를 가리킵니다.
3. 첫 설치 또는 네이티브 의존성 변경 후 `apps/mobile`에서 대상 기기에 맞는 빌드 명령을 실행합니다. iOS는 Xcode와 서명을 설정한 Mac, Android는 Android SDK와 JDK가 필요합니다.

```sh
cd apps/mobile
npx expo run:ios --device
# 또는
npx expo run:android --device
```

Google·카카오 SDK를 처음 추가하거나 앱 ID를 바꾸면 네이티브 프로젝트를 갱신한 뒤 앱을 다시 빌드하세요. 이후 JavaScript만 바꿀 때는 루트에서 `npm run dev:mobile`로 Metro를 시작하고 설치한 앱을 엽니다. 환경변수를 바꾸면 Metro를 다시 시작하고 앱을 다시 로드합니다. [Expo Go](https://docs.expo.dev/guides/authentication/)에서는 앱 전용 주소로 돌아오는 소셜 로그인을 확인할 수 없습니다.

개발 빌드에서 주소를 생략하면 Metro 호스트의 3000번 포트를 사용합니다. 서명용 빌드에는 HTTPS 서버 주소를 명시합니다. [모바일 출시 절차](docs/mobile-release.md)에서 preview·production 환경을 확인하세요. 로그인에는 HTTPS가 필요하며 개발 빌드에서만 `http://localhost`와 `http://127.0.0.1`도 허용합니다. 컴퓨터의 사설 IP나 `10.0.2.2`를 HTTP로 지정하면 공개 영화 탐색과 기기 저장을 확인할 수 있습니다. 서버 주소별로 기기 기록이 분리되므로 백업까지 검사할 때는 처음부터 같은 HTTPS 주소를 사용하세요.

#### 모바일 화면 확인

- 첫 실행에는 **발견** 위에 사용법이 표시됩니다. 다음과 이전으로 이동하고 시작하기 또는 건너뛰기로 닫습니다. 앱을 다시 열면 자동으로 뜨지 않고 상단 톱니바퀴의 **설정 → 무비모 사용법 다시 보기**에서 다시 열 수 있습니다. 완료 여부는 기기에 저장하므로 계정을 바꿔도 유지됩니다.
- **발견**에서 바로 시작합니다. 유리머리를 상하좌우로 끌면 시선이 따라가고 놓으면 정면으로 돌아옵니다. 짧게 눌러 안경 동작을 확인하고 머리 밖을 세로로 밀어 목록을 스크롤합니다. Expo GL은 미리 만든 메시를 사용합니다. 첫 프레임 준비 중에는 앱에 포함된 이미지를 보여주고 화면에서 벗어나거나 앱이 백그라운드로 가면 렌더링을 멈춥니다.
- 상단 **설정**에서 기기 설정·라이트·다크를 바꿔 보세요. 앱을 다시 열었을 때도 선택한 모드가 유지되고 기기 설정을 선택하면 OS의 테마 변경이 반영돼야 합니다. 약관, 개인정보 처리방침과 문의·신고는 앱에서 읽을 수 있습니다. 문의 메일은 메일 앱에서 직접 전송합니다.
- **설정 → 기록 파일 내보내기**에서 관람 기록과 찜 목록을 JSON으로 저장할 수 있습니다. 비공개 감상이 포함된 평문 파일이므로 안전한 위치를 선택합니다. 웹에서만 관리하는 다이어리와 사진은 포함되지 않습니다.
- **발견**에서 월별 기록, 취향 미리보기, 개봉 연도와 장르 필터를 확인합니다. 상단 검색에서 영화를 열어 보고 계정 연결 후 인물의 출연작과 회원 닉네임을 검색합니다. 영화 상세와 지역별 시청처·극장 개봉일은 별도로 불러옵니다. 뒤로 이동해도 검색 조건이 유지되어야 합니다.
- 같은 점수를 준 다른 영화가 있으면 별점 입력 아래에 표시됩니다. 포스터를 눌러 감상을 비교한 뒤 편집 중인 리뷰가 남아 있는지 확인합니다. 여러 번 본 영화는 마지막으로 기록한 별점 하나로 비교합니다.
- **일지·컬렉션**에서 관람일, 별점, 감상, 찜, 재관람 기록을 확인합니다. 같은 날 영화를 두 편 기록하고 달력 대표 포스터를 선택합니다. 앱을 재시작해 선택이 유지되는지, 계정을 바꾸면 다른 사람의 선택이 보이지 않는지 확인합니다. 달력 이미지 공유와 컬렉션의 리스트·티어표·프린트룸도 점검합니다. 프린트룸은 영화별 최근 기록을 별점순 또는 티어별로 정렬하고, 한 장에 최대 8편씩 PNG로 공유합니다. 다이어리 꾸미기 편집기는 제공하지 않습니다.
- **컬렉션 → 영화 리스트**에서 계정 없이 영화제와 감독별 작품을 둘러봅니다. 영화제 부문을 바꾸고 회차별 후보작·경쟁작을 확인합니다. 계정을 연결한 뒤 저장한 리스트가 웹에서도 보이는지 확인합니다.
- **취향**에서 장르를 좋아한 순과 많이 본 순으로 바꾸고 근거 영화와 별점 분포가 함께 바뀌는지 확인합니다. 추천을 확인하고, **친구**에서 친구와 그룹을 엽니다. 그룹에서 익명 투표에 참여자 이름이 보이지 않는지, 관람자 수정이 작성자에게만 열리는지, 비공개 리스트가 공유 후보에 섞이지 않는지 확인합니다.

피규어의 기본 형상을 바꿀 때는 `apps/mobile/scripts/prepare-figure-mesh.mjs`의 형상 계산도 맞춘 뒤 루트에서 `node apps/mobile/scripts/prepare-figure-mesh.mjs`를 실행합니다. 삼각형 방향과 열린 모서리를 검사하고 `figure-mesh.json`을 갱신합니다.

#### 모바일 계정 연결과 기록 백업

1. [Supabase 설정](docs/supabase.md)과 [Google·카카오 앱 로그인](docs/mobile-release.md#google카카오-앱-로그인)을 확인하고, 브라우저 로그인용으로 Supabase의 Redirect URLs에 `https://호스트/auth/callback`을 허용합니다. iPhone에서 [Apple 로그인](docs/mobile-release.md#iphone에서-apple-로그인-테스트)을 사용하려면 네이티브 빌드 전에 별도로 활성화합니다. [앱 게스트 설정](docs/supabase.md#앱-게스트-활성화)에 따라 DB와 API를 먼저 준비합니다.
2. 기본적으로 앱은 `GET /api/auth/mobile-config`에서 Supabase 프로젝트 주소와 공개 키를 읽습니다. 호스트를 고정하려면 `EXPO_PUBLIC_SUPABASE_URL`을 설정합니다. 여기에 `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`도 지정하면 설정 조회를 건너뜁니다. 웹과 같은 프로젝트의 공개 키만 사용합니다. `EXPO_PUBLIC_*` 값은 앱에 포함되므로 DB 주소와 서버 비밀 키를 넣지 마세요.
3. iPhone과 Android에서 새 게스트로 테스트 영화를 찜하고 별점과 감상을 남깁니다. 강제 종료 후 다시 열어 관람일지에 같은 기록이 남고 찜에서 빠졌는지 확인합니다. 게스트 기록은 서버에 저장되지만, 기기에서 세션을 잃으면 다시 열 수 없습니다. 앱 삭제나 기기 변경 전에 계정을 연결합니다.
4. **게스트 기록을 웹에서도 보려면** 먼저 앱의 **설정 → 계정 연결**에서 새로 가입합니다. 연령 확인과 약관·개인정보 안내를 마칩니다. 이메일 가입은 6자리 코드를 사용합니다. 웹에서 같은 계정으로 로그인해 게스트 때 남긴 기록과 친구, 그룹을 확인합니다. 가입 전후 ID는 같습니다.
5. 다른 게스트로 기록을 남기고 친구를 추가한 뒤 **설정 → 계정 연결 → 기존 계정으로 로그인**을 눌러 웹에서 쓰던 계정을 선택합니다. 회원의 기록과 친구, 그룹, 공개 설정이 그대로인지 확인합니다. 두 계정의 데이터는 합치지 않습니다. 앱은 이 기기에 게스트 세션을 암호화해 보관합니다. 회원이 로그아웃할 때 이 세션이 유효하면 원래 게스트로 돌아갑니다.
6. **기기에만 저장한 기록**은 백업을 선택하기 전까지 업로드하지 않습니다. 로그인이나 백업을 취소해도 원본이 남아야 합니다. 백업 응답을 받지 못했다면 같은 계정으로 다시 연결해 결과를 확인합니다.
7. 프로필의 신고 처리 상태와 차단 목록을 확인합니다. **설정 → 회원 탈퇴**에서 삭제 범위와 재인증 안내를 확인합니다. 실제 계정으로는 확인 단계에서 취소합니다. 삭제 검증은 삭제 전용 테스트 계정에서만 진행합니다.

익명 로그인을 꺼 둔 환경에서는 기기 저장 모드를 사용합니다. 티어표 초안은 기기에서 먼저 만들고 로그인 후 직접 선택해 이어서 편집할 수 있습니다.

구버전에서 기록 이전 도중 앱이 종료된 경우 [이전 결과 확인](docs/database.md#0030-앱-게스트와-계정-연결)만 가능합니다. 결과를 확인할 수 없을 때는 기존 인증 파일을 지우지 말고 계정 문의로 복구를 요청하세요.

#### Android 에뮬레이터에서 로컬 소셜 로그인 확인

브라우저 로그인을 확인할 때는 앱과 시스템 인증 브라우저가 같은 로컬 서버에 접속해야 합니다. `http://10.0.2.2:3000`은 화면 확인에 쓸 수 있지만 개발 빌드의 로그인은 HTTP 주소 중 `localhost`와 `127.0.0.1`만 허용합니다.

1. 로컬 웹 서버를 3000번 포트에서 실행하고 개발용 Supabase의 Redirect URLs에 `http://localhost:3000/auth/callback`이 등록되어 있는지 확인합니다.
2. 에뮬레이터가 켜진 상태에서 `adb reverse tcp:3000 tcp:3000`을 실행합니다. 기기가 여러 대면 `adb -s 에뮬레이터ID reverse tcp:3000 tcp:3000`으로 대상을 지정합니다.
3. `apps/mobile/.env.local`에 `EXPO_PUBLIC_API_URL=http://localhost:3000`을 지정하고 Metro를 다시 시작합니다. `EXPO_PUBLIC_SUPABASE_URL`을 지정했다면 웹 서버와 같은 프로젝트인지 확인합니다.
4. Android 디버그 앱에서 Google과 카카오로 각각 로그인하고 앱으로 돌아오는지 확인합니다. 에뮬레이터를 재시작하면 포트 연결도 다시 설정합니다.

Android 17에서 디버그 앱이 요청하는 ‘주변 기기’ 권한은 React Native가 에뮬레이터의 기본 주소 `10.0.2.2:8081`로 Metro에 연결할 때 사용합니다. 이 권한을 거절하고 `Unable to load script`가 나타나면 앱이 실행되기 전에 번들 연결이 실패한 상태입니다. 웹 서버용 3000번 포트를 연결해도 Metro 연결은 별도로 필요합니다. 번들을 포함한 APK로도 테스트할 수 있습니다.

유리머리가 심하게 끊기면 에뮬레이터 시작 로그에서 `Software GL rendering` 경고를 확인합니다. Mac GPU를 지원하는 환경에서는 에뮬레이터를 종료한 뒤 `emulator -avd 기기이름 -gpu host`로 다시 실행해 비교합니다.

## Codex로 작업하기

[무비모 Codex 1~9단계 사용법](docs/codex-workflow.md)에서 작업별 예시와 검사 범위, 사용량을 확인할 수 있습니다. 그룹 주소·탈퇴 응답·기기 백업·리스트 공개 범위는 버튼 하나로 해당 테스트만 실행합니다. **리뷰 범위 미리보기**와 **작업 시간·토큰 비교**도 모델 호출 없이 동작합니다.

저장소 루트를 데스크톱 앱의 로컬 프로젝트로 엽니다. [무비모 실행 버튼](.codex/environments/environment.toml)으로 웹·Expo 서버를 켜거나 그룹 주소 검사, 린트, 타입 검사, 전체 테스트, 앱 번들 생성, 출시 설정 검사를 실행할 수 있습니다. 새 작업 폴더에서는 먼저 `npm ci`로 의존성을 설치합니다.

Mac의 기본 Node 버전이 다르면 `sh .codex/with-node.sh npm ci`처럼 실행합니다. 버튼과 같은 방식으로 Homebrew에서 `.nvmrc` 버전을 찾고, 없으면 현재 터미널의 Node를 사용합니다. [출시 설정 검사](docs/launch-check.md)는 현재 로컬 설정을 읽으며 DB에 연결하지 않습니다.

| 채팅에서 요청하는 예 | 확인할 내용 |
| --- | --- |
| `$moviemo-ui-check 친구 탭을 390px에서 320px로 줄여서 배지와 버튼을 확인해 줘` | [화면 겹침과 로딩 전후 차이](.agents/skills/moviemo-ui-check/SKILL.md) |
| `$moviemo-debug 그룹 상세에서 뒤로 가도 화면이 그대로인 문제를 고쳐 줘` | [재현, 원인, 수정 후 동작](.agents/skills/moviemo-debug/SKILL.md) |
| `$moviemo-pr dev 기준으로 PR 초안만 써 줘` | [변경 범위와 검사 결과](.agents/skills/moviemo-pr/SKILL.md) |
| `$moviemo-release 앱 제출 전에 남은 일을 정리해 줘` | [웹·앱 출시 근거와 미확인 항목](.agents/skills/moviemo-release/SKILL.md) |

### 전문 에이전트

서로 독립적인 조사만 나눠서 요청합니다. 예를 들어 “`moviemo_ui`는 그룹에서 뒤로가기를 재현하고 `moviemo_api`는 같은 그룹의 열람 범위를 확인해 줘”라고 요청합니다. Expo 로그인·기기 기록은 `moviemo_mobile`, 변경점 검토는 `moviemo_reviewer`에 맡길 수 있습니다. [역할별 지침](.codex/agents/)은 상위 세션의 권한을 따릅니다. 검토자는 조사만 하고, 나머지도 별도로 맡긴 파일만 수정하도록 설정했습니다.

### Codex Worktree

1. Codex 데스크톱의 새 대화에서 **Worktree**와 무비모 로컬 환경을 선택합니다. 이 설정이 포함된 브랜치를 기준으로 새 작업을 시작합니다.
2. 초기화 명령이 `npm ci`로 의존성을 설치하고 웹·Metro 포트를 각 폴더의 `.local/codex-ports.json`에 저장합니다. 수동으로 만든 새 Worktree에서는 `sh .codex/with-node.sh npm run codex:setup`을 한 번 실행합니다. 초기화 과정에서 다른 폴더의 환경 파일을 복사하거나 DB를 시작하지 않습니다.
3. 해당 폴더의 **웹 실행**과 **앱 실행** 버튼을 사용합니다. 앱 API 주소가 미지정이면 Expo는 그 폴더의 웹 주소를 사용합니다. 직접 지정한 `EXPO_PUBLIC_API_URL`이 우선합니다. 초기화하지 않은 기존 폴더와 직접 실행하는 `npm run dev:web`, `npm run dev:mobile`은 기존 설정을 유지합니다.

- 포트는 초기화 시점에 비어 있는 번호를 고릅니다. 이후 충돌하면 두 서버를 끄고 해당 폴더의 포트 파일에서 충돌한 번호를 바꿉니다. 웹 주소가 바뀌면 앱의 기기 기록도 별도 보관함으로 열립니다.
- [Android 에뮬레이터](#android-에뮬레이터에서-로컬-소셜-로그인-확인)는 웹과 Metro 양쪽 포트를 각각 `adb reverse`로 연결합니다. 기본 Worktree 주소로 로그인할 때는 개발용 Supabase에 `http://127.0.0.1:<웹 포트>/auth/callback`을 등록합니다. 호스트도 앱 주소와 같아야 합니다.
- 실기기 로그인에는 별도 HTTPS 주소가 필요합니다. 같은 DB를 설정하면 여러 폴더가 데이터를 공유하므로 쓰기 검증은 격리된 환경에서 진행합니다.

### PR 자동 검사

`dev`·`main` 대상 PR을 열거나 갱신하면 기존 CI에서 `npm run codex:check`를 실행합니다. 역할·스킬 이름과 문서 링크, 실행 명령, 포트 분리를 검사합니다. 로컬에서는 `sh .codex/with-node.sh npm run codex:check`로 같은 검사를 실행합니다. 모델 호출이나 정기 실행은 없습니다. [코드 리뷰 기준](AGENTS.md#code-review-rules)은 Codex에 리뷰를 요청할 때 적용됩니다.

## 명령어

| 명령어 | 용도 |
| --- | --- |
| `npm run test:focus` | 기능별 빠른 검사 목록. 뒤에 `-- group`, `-- account`, `-- backup`, `-- lists` 중 하나를 붙여 실행 |
| `npm run codex:usage` | 현재 작업 폴더의 실행 시간과 CLI 리뷰 토큰 비교 |
| `npm run codex:review` | 변경 범위와 CLI 확인. `-- --run`을 붙이면 모델 사용량이 발생하는 읽기 전용 리뷰 실행 |
| `npm run dev` | Next.js 개발 서버 실행 (공유 Supabase 사용) |
| `npm run dev:web` | dev와 동일하게 Next.js 실행 |
| `npm run dev:mobile` | Expo 개발 서버 실행 |
| `npm run build:mobile` | iOS·Android 앱 번들 생성 |
| `npm run launch:check` | [출시 환경 점검](docs/launch-check.md) |
| `npm run build` | 웹 프로덕션 빌드 |
| `npm start` | 빌드된 앱 실행 |
| `npm run typecheck` | Next.js 타입 생성, 웹·앱과 공통 패키지의 TypeScript 검사 |
| `npm run lint` | ESLint 검사 |
| `npm test` | 공통 패키지, 인증·저장 API, PostgreSQL SQL 및 아카이브 회귀 테스트 |
| `npm run i18n:extract` | 새 한국어 문구를 공통 영문 파일에 추가 |
| `npm run i18n:check` | 번역 누락과 변수, 복수형 문법, JSX 문구 검사 |
| `npm run test:shared` | 공통 패키지와 문구 추출 테스트 |
| `npm run db:setup` | 연결된 DB에 마이그레이션 적용 및 연결 확인 |
| `npm run db:local:setup` | 선택 사항: macOS 로컬 DB 최초 생성 (DATABASE_URL을 로컬로 변경함) |
| `npm run db:start` | 프로젝트 로컬 DB 시작 |
| `npm run db:stop` | 프로젝트 로컬 DB 종료, 데이터 유지 |
| `npm run db:status` | 로컬 DB 실행 상태 |
| `npm run db:migrate` | 버전 관리된 SQL 마이그레이션 적용 |
| `npm run db:check` | PostgreSQL 연결 및 기본 테이블 확인 |

## 웹 프로젝트 구조

아래 경로는 `apps/web` 기준입니다. DB 마이그레이션과 로컬 DB 데이터는 각각 저장소 루트의 `db/migrations`와 `.local`에 유지합니다. 설정 방법은 [Supabase 가이드](docs/supabase.md)와 [DB 협업 가이드](docs/database.md)에 정리했습니다.

```text
src/
  app/
    api/
      movies/
        route.ts              # GET /api/movies: 인기 영화 / 제목 검색
        [id]/route.ts         # GET /api/movies/:id: 상세 조회
      auth/me/route.ts        # Supabase 토큰 검증 및 내 계정 조회
      archive/route.ts        # 내 아카이브 GET/PUT
    layout.tsx                # 공통 레이아웃, 메타데이터
    page.tsx                  # 메인 페이지 조합
    globals.css               # 전역 스타일 및 색상 변수
    not-found.tsx             # 404 페이지
  server/                     # 서버 전용: 브라우저에서 import 금지
    auth/                     # Supabase Auth 서버를 통한 토큰 검증
    archive/                  # 저장 입력 검증, 트랜잭션, 충돌 검사
    supabase/                 # 세션 저장 없는 서버 인증 클라이언트
    db/                       # PostgreSQL 연결 풀, 트랜잭션, 마이그레이션
    http/
      errors.ts               # 공통 API 오류와 안전한 JSON 오류 응답
    movies/
      validation.ts           # 검색어, 페이지, 영화 ID 검증
      service.ts              # 영화 조회 로직, 외부 API 조합
    tmdb/
      client.ts               # 인증, HTTP 통신, 캐시, 타임아웃
      schemas.ts              # TMDB 응답 스키마 및 타입
      mapper.ts               # TMDB 응답 → MOVIEMO 도메인 타입
  components/
    moviemo/                 # 기록·달력·컬렉션·테마·친구·프린트룸 UI
    layout/                   # 공통 헤더, 푸터
    home/                     # 영화 목록, 검색, 페이지 이동, 오류 상태
    movies/                   # 영화 카드
  hooks/
    use-movies.ts             # 조회 상태, 재시도, 요청 취소
    use-supabase-user.ts      # 로그인 상태 구독
    use-cloud-archive.ts      # 사용자별 저장·조회, 요청 취소
  lib/
    api/movies.ts             # 브라우저 → 같은 도메인의 Next.js API 호출
    archive-movies.ts         # 목록/상세 정규화, 보관한 영화 카탈로그
    scene-model.ts            # 기록·친구 타입과 순수 계산
    scene-store.ts            # 브라우저 로컬 저장
    print-sheet.ts            # 인쇄용 정렬과 Canvas PNG
  types/
    movie.ts                  # 영화, 상세, 목록 응답 타입
    api.ts                    # 공통 오류 응답 타입
  data/
    movies.ts                 # 명시적인 예시 영화 체험용 데이터
scripts/db.ts                 # 마이그레이션·연결 확인 CLI
scripts/postgres-local.ts     # 로컬 PostgreSQL 생성·시작·종료
public/images/                # 기존 샘플 포스터와 출처
tests/movies-api.test.ts       # API 입력 검증, 응답 변환, 장애 처리 테스트
tests/scene-archive.test.ts    # 재관람, 0점/미평가, 테마·티어 정렬, 영화 정보 보존
.env.example                  # 환경변수 이름과 설정 예시
next.config.ts                # TMDB 포스터 이미지 호스트 허용
```

## 백엔드 역할과 데이터 흐름

```text
MoviemoApp → useMovies → lib/api/movies → @moviemo/api-client
                                             ↓ HTTP
app/api/movies → server/movies → server/tmdb → TMDB
                    ↓                ↓
              조회 로직         인증 · 검증 · 변환
```

- `app/api`는 HTTP 입력 검증과 응답 처리만 담당합니다.
- `server/movies`는 영화 기능의 조회 로직을 담당합니다. Route Handler에서 외부 API를 직접 호출하지 않습니다.
- `server/tmdb`는 외부 공급자 전용 코드입니다. TMDB 필드와 인증 방식을 UI에 전달하지 않습니다.
- `types`는 브라우저와 서버가 공유하는 MOVIEMO 데이터 계약입니다.
- `server/archive`에서 PostgreSQL에 접근합니다. Supabase Auth로 검증한 사용자의 ID로 데이터 소유자를 정하고, SQL 매개변수·트랜잭션·revision 검사로 사용자별 기록을 저장합니다. 상세 내용은 DB 협업 가이드를 참고하세요.
- 서버 컴포넌트에서 데이터가 필요하면 내부 HTTP API를 우회해 `server/movies/service.ts`를 직접 호출할 수 있습니다.

## 영화 API

| 메서드 | 경로 | 기능 |
| --- | --- | --- |
| GET | `/api/movies?page=1` | TMDB 인기 영화 |
| GET | `/api/movies?query=인터스텔라&page=1` | 영화 제목 검색 |
| GET | `/api/movies/157336` | 영화 상세, 감독, 상영 시간 |

- 기본 언어는 `ko-KR`입니다. `language=en`으로 영어 제목과 줄거리를 요청합니다. 지정된 언어의 제목이 없으면 원제를 표시합니다.
- 목록과 시청처에는 `region=US`처럼 국가 코드를 보내거나 `region=auto`로 접속 국가를 사용합니다. 시청처에서 지역을 생략하는 기존 앱은 한국 기준을 유지합니다.
- `/api/movies/157336/watch-providers?region=JP`는 일본 시청처와 해당 국가의 극장 개봉일을 조회합니다. 시청 국가와 언어 선택은 서로 독립적입니다.
- `page`: 기본값 1, 허용 범위 1~500. `query`: 앞뒤 공백 제거 후 최대 100자. 비어 있으면 인기 영화 조회.
- 검색은 TMDB의 원제·번역 제목·대체 제목을 대상으로 합니다. **감독 이름 검색은 지원하지 않습니다.**
- 목록에서는 작품당 상세 호출을 하지 않습니다. 감독은 상세 API에서만 가져옵니다.
- 평점은 TMDB의 10점 척도를 5점 척도, 소수점 한 자리로 환산합니다. MOVIEMO 이용자 평점이 아닙니다.
- 평가가 없으면 `rating: null`, 포스터와 개봉일이 없으면 각각 `poster: null`, `year: null`입니다.

목록 응답 구조 (값은 예시):

```json
{
  "data": [
    {
      "id": "157336",
      "title": "인터스텔라",
      "originalTitle": "Interstellar",
      "year": 2014,
      "genres": ["SF", "드라마"],
      "rating": 4.3,
      "poster": null,
      "description": "영화 줄거리",
      "source": "tmdb"
    }
  ],
  "pagination": { "page": 1, "totalPages": 1, "totalResults": 1 }
}
```

상세 응답은 `{ "data": MovieDetail }`이며 목록의 영화 필드에 `director: string | null`, `runtime: number | null`(분)을 추가합니다.

오류 응답은 항상 같은 형태입니다.

```json
{
  "error": {
    "code": "INVALID_QUERY",
    "message": "페이지는 1~500, 검색어는 100자 이내로 입력해 주세요."
  }
}
```

| 상태 | 의미 |
| --- | --- |
| 400 | 잘못된 페이지, 검색어 또는 영화 ID |
| 404 | 존재하지 않는 영화 |
| 502 | TMDB 인증 실패, 장애, 잘못된 응답 |
| 503 | 토큰 미설정 또는 TMDB 호출 제한 |
| 504 | 외부 요청 8초 타임아웃 |

외부 오류 원문, 스택, 인증 토큰은 응답에 포함하지 않습니다. 서버의 TMDB 조회 캐시는 인기 목록 5분, 장르 24시간, 상세 1시간입니다. 검색은 `no-store`입니다. 자체 HTTP API 응답은 브라우저에 캐시하지 않습니다.

## 개발 규칙

변수·함수 명명, 코드 배치, 책임 분리와 검증 기준은 [코드 컨벤션](docs/code-conventions.md)을 따릅니다. 기존 개선 지점은 [가독성 점검](docs/readability-audit-2026-12-08.md)에 정리했습니다.

- 파일명은 `movie-card.tsx`처럼 kebab-case, 컴포넌트 이름은 `MovieCard`처럼 PascalCase를 사용합니다.
- 내부 경로는 `@/components/...`, `@/server/...` 별칭을 사용합니다.
- 서버 코드는 `server-only`를 선언합니다. 클라이언트에서 필요한 타입은 `types`에서 가져옵니다.
- 상태와 브라우저 이벤트가 필요한 컴포넌트·훅에만 `"use client"`를 선언합니다.
- 스타일은 컴포넌트 옆 CSS Module에 둡니다.
- 클라우드 API는 Supabase Auth의 `getUser(token)`으로 검증한 후 사용자별 데이터에 접근합니다. DB 소유권 검사는 Next.js에서 수행하며 `moviemo` 스키마는 Data API에 노출하지 않습니다.

## 검증

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

자동 테스트는 실제 토큰이나 네트워크 없이 실행됩니다. 인기 목록·검색·상세 변환, 입력 검증, 빈 결과, 누락 데이터, 토큰 미설정, TMDB 장애·호출 제한·타임아웃을 검증합니다. 0점/미평가 구분, 재관람 집계, 테마·수동 티어 순위, 영화 카탈로그 보존, 상세 조회 오류 전달도 검증합니다. 실제 TMDB 연결은 토큰을 설정한 개발 서버에서 별도로 확인해야 합니다.

## 참고

- [TMDB 인증](https://developer.themoviedb.org/docs/authentication-application)
- [인기 영화](https://developer.themoviedb.org/reference/movie-popular-list) / [검색](https://developer.themoviedb.org/reference/search-movie) / [상세](https://developer.themoviedb.org/reference/movie-details)
- [Next.js 프로젝트 구조](https://nextjs.org/docs/app/getting-started/project-structure)
- [샘플 포스터 출처](apps/web/public/images/README.md)

## UI 리소스와 저장 범위

주황빛 빨강·흰색·검정·옅은 회색과 [Pretendard v1.3.9](https://github.com/orioncactus/pretendard)를 사용합니다. 폰트와 SIL OFL 라이선스는 `apps/web/public/fonts/`에 포함합니다.

개인 기록·예시 계정·친구 데이터는 `moviemo.archive.v1` 로컬 저장소에 보관합니다. 다른 브라우저나 기기에 동기화되지 않습니다. TMDB 토큰은 기존 서버 전용 경계를 그대로 유지하며 브라우저 저장소에는 넣지 않습니다. PNG 저장은 브라우저에서 생성하고, 외부 포스터를 읽지 못하면 오류를 표시합니다.

### 평가 비교와 컬렉션 보기

- 전체 별점을 바꾸면 같은 점수를 준 다른 영화가 즉시 나타납니다. 현재 계정의 영화별 최신 기록만 사용하며, 현재 영화·미평가·다른 계정·테마 별점은 제외합니다. 포스터를 누르면 당시 리뷰가 펼쳐지고 작성 중인 감상은 유지됩니다.
- 우표는 최신 평가를 기준으로 4.0점 이상, 5.0점, 모든 영화를 모아 보는 전시입니다. 기록 피드는 포스터와 함께 내 별점·최근 관람 날짜·기록 날짜·최신 감상을 카드로 보여줍니다. 기록순·관람일순·별점순·관람 횟수순 정렬과 제목·원제·장르·감상 검색, 재관람 필터, 회차별 감상 펼치기·수정, 재관람 추가를 지원합니다. 티어는 기존의 직접 등급 분류를 유지합니다.
- 취향 지도의 원래 색을 유지합니다. 호버·포커스한 조각의 채워진 영역 안에서만 액체 질감이 흐르며, 비어 있는 조각은 영역 안의 도트가 한 차례 출렁이고 사라집니다. 운영체제의 동작 줄이기 설정을 따릅니다. 지도 수치와 집계 기준은 기존과 같습니다.

### 연도별 영화 다이어리

컬렉션의 우표 보기에서 연도별 한 권의 다이어리를 만듭니다. 표지를 누르면 책이 펼쳐지고, 기록한 영화 우표와 문장을 각 페이지에 붙일 수 있습니다. 마우스·터치 드래그, 방향키 이동(Shift로 크게 이동), 크기·회전·앞으로 가져오기·삭제, 실행 취소/다시 실행, 종이와 표지 변경을 지원합니다. 올해 기록으로 자동 꾸민 뒤 자유롭게 수정할 수도 있습니다.

다이어리 페이지·조각 배치는 브라우저에 Supabase 사용자 ID별로 분리해서 저장하고 JSON 백업에 함께 포함합니다. 다이어리 꾸미기는 아직 기기 간 동기화되지 않습니다. 우표는 선택한 연도 안의 영화별 최신 관람 기록을 사용하며, '내 모든 관람 기록'을 선택하면 관람일이 없는 영화도 붙일 수 있습니다. 다이어리와 원본 영화 리뷰는 별도로 보존됩니다.

영상 탭에서 편집한 배치 그대로 표지와 페이지 넘김을 MP4(H.264, 30fps)로 만듭니다. 정사각형 1080×1080과 세로 1080×1920을 지원하고, 빈 펼침면만 건너뛰므로 맞은편 페이지는 보존합니다. 화면·마이크 권한이나 서버 업로드 없이 브라우저 안에서 생성합니다. H.264 인코딩을 지원하지 않는 브라우저에는 안내를 표시합니다. 파일 생성 후 미리보기·다운로드가 가능하며 소리와 SNS 자동 게시 기능은 포함하지 않습니다. Mediabunny는 영상 만들기를 실행할 때만 불러옵니다.

### 다이어리 편집 도구

- 펼친 두 페이지를 하나의 작업 공간으로 사용합니다. 우표·문장·사진·그림을 가운데 선을 넘어 옮길 수 있고, 경계에 걸친 조각은 영상에서도 양쪽에 이어집니다.
- 선택한 조각의 8개 조절점으로 크기를 바꿉니다. 문장은 폭·높이를 따로 조절하고, 우표·사진은 비율을 유지합니다. 문장을 더블클릭하거나 Enter를 누르면 페이지에서 직접 편집합니다. Ctrl+Enter는 적용, Escape는 해당 편집 취소입니다.
- 글자 크기 직접 입력(8~120), 왼쪽·가운데·오른쪽 정렬, 색, 글자에 맞춘 상자 높이를 지원합니다. 고운바탕·개구·나눔손글씨 펜·주아체는 Google Fonts의 SIL OFL 배포본을 로컬 제공하며 라이선스는 `apps/web/public/fonts/journal/`에 함께 둡니다.
- 50~300% 확대와 화면 맞춤, 손 도구로 화면 이동, 펜·형광펜 그리기를 지원합니다. 그림도 선택·이동·크기 조절·삭제·실행 취소할 수 있습니다.
- 앨범/파일에서 사진 가져오기와 클립보드 이미지 붙여넣기, 영역 자르기·원형·둥근 모서리·점으로 테두리를 지정하는 자유 오리기를 지원합니다. 원본은 유지합니다. JPG/PNG/WebP/GIF(정지 이미지), 장당 25MB까지이며 긴 변 1800px로 줄여 브라우저 IndexedDB에 저장합니다. JSON 기록 백업에는 사용하는 사진 데이터도 포함합니다.
- 닫기 옆 저장 버튼과 자동 저장 상태를 제공합니다. 사진·새 글꼴·그림·자르기 결과는 MP4 출력에도 반영됩니다. 브라우저 데이터를 지우면 기록과 사진이 사라지므로 별도 백업이 필요하며, 아직 기기 간 동기화는 없습니다.
