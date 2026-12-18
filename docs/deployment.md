# GitHub Actions → Vercel 배포

`.github/workflows/ci-cd.yml`에서 검사와 운영 배포를 관리합니다.

| 이벤트 | 동작 |
| --- | --- |
| main/dev 대상 PR | npm ci → lint → typecheck → test → iOS·Android 번들 → 웹 빌드 |
| dev에 push/merge | 동일 검사와 빌드 |
| main에 push/merge | 검사 성공 → Vercel Production 설정 다운로드 → 필수 환경변수 및 운영 DB 이력 검사 → 운영 빌드 → 운영 배포 |
| Actions에서 수동 실행 | main을 선택하면 검사 후 운영 재배포. 다른 브랜치는 검사만 실행 |

운영 빌드는 `vercel build --prod`로 GitHub runner에서 한 번 수행하고, `vercel deploy --prebuilt --prod`로 결과를 배포합니다. PR 검사에는 운영 비밀 값이 전달되지 않습니다. 운영 배포는 동시에 실행되지 않으며, 배포 직전에 최신 main 커밋인지 확인합니다.

## 최초 연결

현재 GitHub 저장소 **Settings → Environments → scenelogenv → Environment secrets**에 다음 세 값이 등록되어 있습니다. 배포 job은 `scenelogenv` 환경을 지정해 이 값을 사용합니다. 토큰을 교체할 때도 같은 위치에서 변경합니다.

| Secret | 위치 |
| --- | --- |
| `VERCEL_TOKEN` | [Vercel Account Settings → Tokens](https://vercel.com/account/settings/tokens)에서 scenelog가 속한 팀에 접근 가능한 토큰 발급 |
| `VERCEL_ORG_ID` | Vercel 팀 Settings의 Team ID. 팀 이름이나 slug가 아니라 실제 ID |
| `VERCEL_PROJECT_ID` | scenelog → Settings → General → Project ID |

`vercel link`를 실행했다면 로컬 `.vercel/project.json`의 `orgId`, `projectId`로도 확인할 수 있습니다. 토큰이나 `.vercel` 폴더는 커밋하지 않습니다. 토큰 만료 전에 GitHub secret을 갱신합니다.

Vercel **scenelog → Settings → Environment Variables**에서 다음 값의 **Production** 적용을 확인합니다.

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `DATABASE_URL` — 원격 Supabase 연결 주소
- `TMDB_READ_ACCESS_TOKEN`

환경변수가 빠지면 기존 운영 배포를 교체하기 전에 실패합니다. 다음 단계에서 `.vercel/.env.production.local`의 `DATABASE_URL`로 연결해 기본 테이블과 `scenelog.schema_migrations`를 조회합니다. GitHub runner에서 운영 DB에 연결할 수 있어야 합니다. 연결 계정에는 해당 스키마의 `USAGE`와 이력 테이블의 `SELECT` 권한이 필요하며, 행 수준 보안(RLS) 적용 후에도 전체 이력을 읽을 수 있어야 합니다. 로컬 `apps/web/.env.local`은 자동 업로드되지 않습니다.

Google과 카카오 로그인 버튼은 기본으로 표시됩니다. 배포 전에 [Supabase의 로그인 제공자와 리디렉션 주소](supabase.md#google과-카카오-로그인)를 확인합니다.

프로필 사진 업로드에는 서버 전용 `SUPABASE_SECRET_KEY`를 설정합니다. DB 이력 검사는 `DATABASE_URL`만 사용하며, 탈퇴 계정 정리 CLI용 자격 증명은 운영자가 명령을 실행하는 환경에만 제공합니다.

Vercel 프로젝트의 Node.js 버전은 `.nvmrc`와 같은 **22.x**, Framework Preset은 **Next.js**, Root Directory는 `apps/web`으로 설정합니다. 프로젝트 설정에서 루트 밖의 소스 파일을 빌드에 포함하도록 허용해야 `packages/*`와 루트 잠금 파일을 사용할 수 있습니다. 설치와 빌드는 Next.js 기본 설정을 사용합니다.

모노레포로 전환할 때 프로젝트 설정을 바꾸면 다른 브랜치의 Preview에도 적용됩니다. 전환 중 Root Directory가 저장소 루트인 경우 루트의 `vercel.json`이 웹 빌드 결과를 `apps/web/.next`에서 찾습니다. Root Directory 전환 후에는 `apps/web/vercel.json`이 적용됩니다.

소셜 로그인 검증에는 해당 브랜치의 Preview에 `NEXT_PUBLIC_SUPABASE_URL`과 `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`가 있어야 합니다. 공개 설정 변경 사항은 다음 빌드에 반영됩니다. 기록 조회와 쓰기를 검증할 때는 별도로 연결을 허용한 DB가 필요합니다. 보호된 Preview에서는 Vercel 접근 권한을 확인한 뒤 로그인과 콜백을 테스트하세요.

GitHub Actions의 `vercel pull`, `vercel build`, `vercel deploy`는 **저장소 루트**에서 실행합니다. DB 이력 검사는 `apps/web/tsconfig.json`으로 웹 코드의 경로 별칭을 해석하고 루트의 `db/migrations`를 사용합니다. 모바일 검사는 Expo 번들 생성까지 수행합니다. 앱 스토어에 배포하지 않습니다.

## 중복 배포와 브랜치 규칙

`apps/web/vercel.json`은 **main의 Vercel Git 자동 배포만 비활성화**합니다. main은 GitHub Actions가 운영 배포하고, 다른 브랜치의 기존 Vercel Preview 배포는 유지합니다. 위 Secrets를 등록한 후 이 설정을 main에 병합해야 합니다.

main은 PR로 변경합니다. main 브랜치 규칙에서 **Quality checks**를 필수 검사로 지정하면 검사 실패 PR의 병합도 막을 수 있습니다. 이 워크플로 파일 자체는 브랜치 보호 규칙을 변경하지 않습니다.

GitHub `scenelogenv` Environment에 별도 승인자가 설정되어 있다면 배포가 승인을 기다립니다. 현재 승인 규칙은 없습니다.

CI/CD 변경을 main에 먼저 병합했다면 dev에도 main을 병합해 워크플로와 설정을 공유합니다. 현재 저장소 기본 브랜치가 dev인 경우 수동 실행 버튼은 워크플로가 dev에도 반영된 뒤 표시됩니다.

## 운영 확인과 실패 대응

API 실행 지역은 `apps/web/vercel.json`의 `"regions": ["sin1"]`로 지정합니다.
`sin1`은 싱가포르이며, 현재 Supabase DB 연결 지역(`ap-southeast-1`)과 맞춘 설정입니다.
이 변경은 새 배포부터 적용됩니다. GitHub Actions의 운영 배포가 완료되면
`/api/archive` 또는 `/api/profile` 응답의 `x-vercel-id`에서 실행 지역이
`sin1`인지 확인하고, 로그인한 요청의 `Server-Timing`으로 인증·DB 구간을 비교합니다.
앞에 표시되는 `icn1` 등은 요청을 받은 엣지 지역일 수 있으므로 실행 지역과 구분합니다.

1. GitHub **Actions → CI / Vercel**에서 `Quality checks`, `Deploy production` 결과를 확인합니다.
2. 성공한 실행 요약의 배포 주소를 열고 로그인·영화 조회·기록 읽기/저장을 확인합니다.
3. 환경변수 수정 후에는 Actions에서 최신 main 실행을 다시 실행하거나 수동 실행합니다.
4. `main has changed`로 실패한 이전 실행은 재시도하지 않고 최신 main 실행을 확인합니다.

Supabase Authentication의 Site URL과 Redirect URLs에는 운영 사이트 주소와 `/auth/callback`, `/auth/reset-password`를 등록합니다.

### 운영 DB 검사 실패 시

- **필수 테이블이나 마이그레이션 누락** — 운영 연결 대상을 확인하고, 해당 릴리스의 SQL을 검토해 승인된 운영 마이그레이션 절차로 적용한 뒤 최신 main 워크플로를 다시 실행합니다. 배포 검사는 조회만 수행합니다.
- **체크섬이나 이력 불일치** — 해당 커밋의 `db/migrations`와 실제 적용한 파일을 대조합니다. 이미 적용한 파일이 수정됐다면 원본을 복구하고 변경 사항은 다음 번호의 파일에 추가합니다.
- **연결·권한 오류** — Vercel Production의 `DATABASE_URL`, runner의 네트워크 접근과 운영 계정 권한을 확인합니다. 실패 시 현재 서비스 중인 배포가 유지됩니다.

이전 앱 버전으로 되돌릴 때는 그 버전이 요구하는 모든 파일과 체크섬이 일치하면 이후에 적용된 마이그레이션을 허용합니다. 새 마이그레이션에서 열을 제거하거나 타입을 바꿨다면 이전 앱이 여전히 동작하는지 별도로 확인해야 합니다. 개발용 `npm run db:check`는 전체 이력의 정확한 일치를 요구합니다. `.vercel` 설정 파일·빌드 결과는 별도 공개 artifact로 업로드하지 않습니다.

공식 문서: [Vercel GitHub Actions](https://vercel.com/kb/guide/how-can-i-use-github-actions-with-vercel), [Git 자동 배포 설정](https://vercel.com/docs/project-configuration/git-configuration)
