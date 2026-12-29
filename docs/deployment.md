# GitHub Actions → Vercel 배포

`.github/workflows/ci-cd.yml`에서 검사와 운영 배포를 관리합니다.

저장소는 [Myuceller/MOVIEMO](https://github.com/Myuceller/MOVIEMO), Vercel 프로젝트는 `moviemo`, 대표 주소는 [무비모](https://moviemo.app)입니다. Vercel의 **Settings → Domains**에서 `moviemo.app`을 Production에 연결하고 `www.moviemo.app`은 경로와 쿼리를 유지해 대표 주소로 영구 리디렉션합니다. 로그인에 필요한 주소는 [Supabase 설정](supabase.md#2-로그인-설정)을 따릅니다.

기존 주소 `https://moviemo-app.vercel.app`과 `https://scenelog-nine.vercel.app`도 같은 운영 배포를 제공합니다. 일지·사진과 티어표 초안은 브라우저가 도메인별로 보관하므로 기존 주소는 강제 전환하지 않습니다. 이전 주소에서 저장한 자료는 그 주소에서 열고 백업할 수 있습니다.

| 이벤트 | 동작 |
| --- | --- |
| main/dev 대상 PR | npm ci → lint → typecheck → test → iOS·Android 번들 → 웹 빌드 |
| dev에 push/merge | 동일 검사와 빌드 |
| main에 push/merge | 품질 검사 → Vercel에서 운영 환경변수·DB 이력 검사 및 빌드 → 최신 main 확인 → 도메인 전환 |
| Actions에서 수동 실행 | main을 선택하면 검사 후 운영 재배포. 다른 브랜치는 검사만 실행 |

GitHub Actions가 `vercel deploy --prod --skip-domain --force --with-cache`로 운영 후보를 만듭니다. 재실행 시에도 빌드 캐시를 활용하면서 검사를 다시 수행합니다. 검사와 빌드가 끝나면 원격 main의 최신 커밋과 실행 중인 커밋을 비교합니다. 검사 실패나 main 변경 시 기존 운영 사이트가 유지됩니다.

커밋이 일치하면 `scripts/promote-vercel.mjs`가 지정된 Vercel 팀에서 운영 후보의 프로젝트와 빌드 상태를 확인하고 [운영 전환 API](https://vercel.com/docs/rest-api/projects/point-production-traffic-to-a-given-deployment)를 한 번 호출합니다. `moviemo.app`이 해당 배포 ID를 가리켜야 성공으로 처리합니다. 전환 요청 이후 확인 단계에서 실패한 경우 Vercel에서 현재 연결된 배포를 확인합니다.

## 앱과 웹을 함께 출시할 때

1. [출시 점검표](launch-checklist.md)와 [마켓 등록 안내](mobile-release.md)를 확인합니다. CI는 앱의 두 플랫폼 번들을 내보내며 서명·마켓 제출은 별도입니다.
2. 격리한 환경에서 [DB 변경](database.md#0029-리스트-둘러보기와-저장)을 0029까지 적용하고 `npm run launch:check -- --database`와 회원 계정 시나리오를 확인합니다. 운영 환경도 같은 순서로 적용한 뒤 웹 API를 먼저 배포합니다.
3. 카카오는 서버에 `KAKAO_APP_ID`와 `KAKAO_ADMIN_KEY`를 등록하고 [연결 해제 알림](kakao-unlink.md)을 검사합니다. 서버 전용 `MODERATION_BLOCKED_PHRASES`는 선택 사항입니다. 담당자별 `MODERATION_OPERATOR_ID`는 [신고 검토](moderation.md)를 실행하는 관리 환경에만 설정합니다.
4. 실제 도메인에서 공개 설정, 가입, 계정 관리와 개인정보 링크를 검사한 뒤 같은 API를 사용한 앱을 배포합니다. 웹의 문서 버전과 앱이 달라지면 구버전 앱에서 신규 동의가 실패할 수 있습니다. 이미 가입한 사용자의 저장된 동의 조합은 별도로 관리합니다.

## 최초 연결

현재 GitHub 저장소 **Settings → Environments → scenelogenv → Environment secrets**에 다음 세 값이 등록되어 있습니다. 배포 job은 `scenelogenv` 환경을 지정해 이 값을 사용합니다. 토큰을 교체할 때도 같은 위치에서 변경합니다.

| Secret | 위치 |
| --- | --- |
| `VERCEL_TOKEN` | [Vercel Account Settings → Tokens](https://vercel.com/account/settings/tokens)에서 moviemo가 속한 팀에 접근 가능한 토큰 발급 |
| `VERCEL_ORG_ID` | Vercel 팀 Settings의 Team ID. 팀 이름이나 slug가 아니라 실제 ID |
| `VERCEL_PROJECT_ID` | moviemo → Settings → General → Project ID |

`vercel link`를 실행했다면 로컬 `.vercel/project.json`의 `orgId`, `projectId`로도 확인할 수 있습니다. 토큰이나 `.vercel` 폴더는 커밋하지 않습니다. 토큰 만료 전에 GitHub secret을 갱신합니다.

Vercel **moviemo → Settings → Environment Variables**에서 다음 값의 **Production** 적용을 확인합니다.

- `NEXT_PUBLIC_SITE_URL=https://moviemo.app` — 생략하면 같은 주소를 사용합니다. 변경하면 운영 버전을 다시 빌드해 대표 URL과 사이트맵을 갱신합니다.
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `POLICY_OPERATOR_NAME`, `POLICY_CONTACT_EMAIL` — [약관과 개인정보 처리방침에 공개할 이름과 이메일](policy-operations.md#공개할-운영자-정보-설정)
- `DATABASE_URL` — 원격 Supabase 연결 주소
- `TMDB_READ_ACCESS_TOKEN`

[Vercel Secret](https://vercel.com/docs/environment-variables/sensitive-environment-variables)은 저장 후 원문을 다시 읽을 수 없습니다. `vercel pull`로 받은 값은 가려질 수 있어 운영 검사에 사용하지 않습니다. DB 연결 문자열과 TMDB 토큰은 Vercel에만 두고, GitHub에는 위의 연결용 Secret 세 개만 등록합니다.

Vercel 빌드 환경에서 운영 DB에 연결할 수 있어야 합니다. `check-deployment`는 기본 테이블과 `moviemo.schema_migrations`를 조회합니다. 연결 계정에는 해당 스키마의 `USAGE`와 이력 테이블의 `SELECT` 권한이 필요하며, 행 수준 보안(RLS) 적용 후에도 전체 이력을 읽을 수 있어야 합니다.

Google과 카카오 로그인 버튼은 기본으로 표시됩니다. 배포 전에 [Supabase의 로그인 제공자와 리디렉션 주소](supabase.md#google과-카카오-로그인)를 확인합니다.

가입 동의, 프로필 사진 관리와 직접 탈퇴에는 서버 전용 `SUPABASE_SECRET_KEY`가 필요합니다. 카카오 앱의 `KAKAO_ADMIN_KEY`도 서버에만 설정합니다. 카카오 키가 없으면 빌드에서 경고하고 카카오 연결 계정은 직접 탈퇴를 중단한 뒤 문의 경로를 안내합니다. 두 키 모두 클라이언트에 노출하지 않습니다. [가입 동의의 시행 시각과 버전](supabase.md#무비모-가입-동의)과 [출시 점검표](launch-checklist.md)를 확인합니다.

Vercel 프로젝트의 Node.js 버전은 `.nvmrc`와 같은 **22.x**, Framework Preset은 **Next.js**, Root Directory는 저장소 루트로 유지합니다. 루트에서 `npm run build`를 실행하면 웹 워크스페이스를 빌드합니다. 루트 `vercel.json`의 `outputDirectory`는 `apps/web/.next`입니다.

루트 `vercel.json`의 빌드 명령은 `sh scripts/vercel-build.sh`입니다. Vercel 프로젝트에서 [시스템 환경변수](https://vercel.com/docs/environment-variables/system-environment-variables)를 빌드에 노출합니다. `VERCEL_ENV=production`이면 필수 값, PostgreSQL 주소 형식, DB 이력을 차례로 확인한 후 `npm run build`를 실행합니다. DB 검사는 `apps/web/tsconfig.json`으로 웹 코드의 경로 별칭을 해석하고 루트의 `db/migrations`를 읽습니다. Preview와 Development는 운영 DB 검사 없이 빌드합니다. 환경을 판별할 수 없으면 빌드를 중단합니다.

## 중복 배포와 브랜치 규칙

`vercel.json`은 **main의 Vercel Git 자동 배포만 비활성화**합니다. main은 GitHub Actions가 운영 배포하고, 다른 브랜치의 기존 Vercel Preview 배포는 유지합니다. 위 Secrets를 등록한 후 이 설정을 main에 병합해야 합니다.

main은 PR로 변경합니다. main 브랜치 규칙에서 **Quality checks**를 필수 검사로 지정하면 검사 실패 PR의 병합도 막을 수 있습니다. 이 워크플로 파일 자체는 브랜치 보호 규칙을 변경하지 않습니다.

GitHub Environment 이름 `scenelogenv`는 기존 배포용 Secrets가 연결된 식별자입니다. 이름을 바꾸려면 새 Environment에 동일한 연결 설정과 보호 규칙을 먼저 준비합니다. 별도 승인자가 설정되어 있다면 배포가 승인을 기다립니다.

CI/CD 변경을 main에 먼저 병합했다면 dev에도 main을 병합해 워크플로와 설정을 공유합니다. 현재 저장소 기본 브랜치가 dev인 경우 수동 실행 버튼은 워크플로가 dev에도 반영된 뒤 표시됩니다.

## 운영 확인과 실패 대응

API 실행 지역은 루트 `vercel.json`의 `"regions": ["sin1"]`로 지정합니다.
`sin1`은 싱가포르이며, 현재 Supabase DB 연결 지역(`ap-southeast-1`)과 맞춘 설정입니다.
이 변경은 새 배포부터 적용됩니다. GitHub Actions의 운영 배포가 완료되면
`/api/archive` 또는 `/api/profile` 응답의 `x-vercel-id`에서 실행 지역이
`sin1`인지 확인하고, 로그인한 요청의 `Server-Timing`으로 인증·DB 구간을 비교합니다.
앞에 표시되는 `icn1` 등은 요청을 받은 엣지 지역일 수 있으므로 실행 지역과 구분합니다.

1. GitHub **Actions → CI / Vercel**에서 `Quality checks`, `Deploy production` 결과를 확인합니다.
2. 성공한 실행 요약의 배포 주소를 열고 로그인·영화 조회·기록 읽기/저장을 확인합니다.
3. 배포에 성공하면 아래 절차에 따라 [패치노트](patch-notes.md)를 갱신합니다.
4. 환경변수 수정 후에는 Actions에서 최신 main 실행을 다시 실행하거나 수동 실행합니다.
5. `main has changed`로 실패한 이전 실행은 재시도하지 않고 최신 main 실행을 확인합니다.

Supabase Authentication의 Site URL과 Redirect URLs에는 운영 사이트 주소와 `/auth/callback`, `/auth/reset-password`를 등록합니다.

### 운영 배포 후 패치노트

1. [CI / Vercel 실행 내역](https://github.com/Myuceller/MOVIEMO/actions/workflows/ci-cd.yml)에서 `main`의 `Deploy production` 작업이 성공했는지 확인합니다. 병합일과 배포일이 다르면 성공한 실행의 완료 시각을 한국 시간으로 적습니다. 기기 테스트와 앱 스토어 출시는 웹 배포와 구분합니다.
2. [패치노트](patch-notes.md)의 마지막 성공 버전과 이번 버전을 비교합니다. `git log --no-merges --oneline 이전SHA..이번SHA`로 변경을 찾고 `git diff 이전SHA 이번SHA`로 실제 반영된 내용을 확인합니다. 실패하거나 취소된 배포의 변경은 이후 성공한 버전에 포함됐을 때 한 번만 적습니다.
3. 최신 날짜를 맨 위에 두고 같은 날의 배포는 `### HH:MM · 제목`으로 구분합니다. 어떤 화면에서 무엇을 할 수 있게 됐는지, 어떤 불편을 고쳤는지 적고 실행 링크와 PR 또는 커밋 링크를 붙입니다. 내부 정비나 같은 버전 재배포, 이전 버전 복구는 따로 표시합니다.
4. 같은 실행 링크가 이미 있다면 해당 항목을 갱신합니다. 패치노트는 다음 변경과 함께 반영하고, 기록만을 위해 운영 배포를 다시 시작하지 않습니다.

### 운영 DB 검사 실패 시

0023의 운영 전환은 [스키마 이름 변경 절차](database.md#0023-스키마-이름-변경)를 따릅니다. 직접 탈퇴를 제공하려면 [0024 익명 투표](database.md#0024-그룹-익명-투표) 이후 [0025 탈퇴 정리](database.md#0025-탈퇴-정리)를 적용하고 이력을 확인합니다.

- **필수 테이블이나 마이그레이션 누락** — 운영 연결 대상을 확인하고, 해당 릴리스의 SQL을 검토해 승인된 운영 마이그레이션 절차로 적용한 뒤 최신 main 워크플로를 다시 실행합니다. 배포 검사는 조회만 수행합니다.
- **체크섬이나 이력 불일치** — 해당 커밋의 `db/migrations`와 실제 적용한 파일을 대조합니다. 이미 적용한 파일이 수정됐다면 원본을 복구하고 변경 사항은 다음 번호의 파일에 추가합니다.
- **잘못된 URL** — Vercel 빌드 로그에서 실패한 단계를 확인합니다. 구버전 워크플로가 `vercel pull` 후 `ERR_INVALID_URL`을 기록했다면 최신 main으로 실행합니다. 새 빌드에서도 실패하면 Vercel Production의 `DATABASE_URL`이 `postgresql://` 또는 `postgres://` 형식인지 확인합니다. 연결 문자열 원문을 로그에 출력하지 않습니다.
- **연결·권한 오류** — Vercel 빌드 환경의 DB 접근 가능 여부와 운영 계정 권한을 확인합니다.

이전 앱 버전으로 되돌릴 때는 그 버전이 요구하는 모든 파일과 체크섬이 일치하면 이후에 적용된 마이그레이션을 허용합니다. 새 마이그레이션에서 열을 제거하거나 타입을 바꿨다면 이전 앱이 여전히 동작하는지 별도로 확인해야 합니다. 개발용 `npm run db:check`는 전체 이력의 정확한 일치를 요구합니다. `.vercel` 설정 파일·빌드 결과는 별도 공개 artifact로 업로드하지 않습니다.

공식 문서: [Vercel GitHub Actions](https://vercel.com/kb/guide/how-can-i-use-github-actions-with-vercel), [Git 자동 배포 설정](https://vercel.com/docs/project-configuration/git-configuration)
