<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## 무비모 작업 시작

`apps/web`은 Next.js 웹·API, `apps/mobile`은 Expo 앱, `packages/`는 두 클라이언트의 공통 계약이다. 명령은 저장소 루트에서 실행한다. `.nvmrc`의 Node 버전을 우선하고 아래에서 작업과 관련된 문서만 읽는다.

스킬 이름을 따로 요청하지 않아도 아래 표에서 작업에 맞는 스킬을 선택하고 [해당 스킬](.agents/skills/)의 `SKILL.md`를 읽어 적용한다. 기존 대화를 이어 갈 때는 작업 중이던 Worktree와 브랜치를 먼저 확인하고 그곳에서 작업을 계속한다.

| 작업 | 먼저 읽을 문서 | 첫 확인 |
| --- | --- | --- |
| 웹 버튼 겹침·로딩 | [버튼](docs/control-layout.md) · [스켈레톤](docs/skeleton-layout.md) · [검사 환경](docs/page-quality.md) | `$moviemo-ui-check`로 해당 화면을 재현한다. `npm run quality:pages -- --list`는 경로 목록만 검사한다. |
| 버그·화면 이동 | [웹 사용성](docs/mobile-web-ux.md) · [성능](docs/performance.md) | `$moviemo-debug`로 증상을 재현하고 해당 테스트부터 돌린다. |
| 회원 권한·신고·DB | [공개 범위](docs/permissions-review.md) · [신고](docs/moderation.md) · [DB](docs/database.md) | 소유자·다른 회원·비회원의 기대 결과를 구분한다. 쓰기 검증은 격리된 테스트 데이터로 한다. |
| 앱 실행·스토어 제출 | [기기 실행](README.md#모바일) · [앱 점검표](docs/mobile-launch-checklist.md) · [출시 절차](docs/mobile-release.md) | `npm run dev:mobile`로 개발 서버를 연다. `npm run build:mobile`은 JS·에셋 번들만 만든다. |
| PR·웹 배포 | [CI](.github/workflows/ci-cd.yml) · [배포](docs/deployment.md) | `$moviemo-pr`로 기준 브랜치와 변경 범위를 확인한다. `main` 병합은 운영 배포를 시작한다. |
| 출시 준비 | [출시 점검표](docs/launch-checklist.md) · [설정 검사](docs/launch-check.md) | `$moviemo-release`로 로컬·운영·실기기 근거를 구분한다. |

- 대상 파일부터 검사한 뒤 영향에 따라 `npm run lint`, `npm run typecheck`, `npm test`로 넓힌다. 새 검사와 기존 검사, 기대한 동작과 실제 결과, 실행하지 못한 범위를 구분해 보고한다.
- [실행 버튼](.codex/environments/environment.toml)과 [저장소 스킬](.agents/skills/)은 이 폴더를 Codex 프로젝트로 열어 사용한다. PR 준비·출시 점검 요청만으로 푸시, 병합, 마이그레이션, 배포를 실행하지 않는다.
- 웹 운영 배포마다 `Deploy production` 성공을 확인한 뒤 [배포 가이드](docs/deployment.md)에 따라 [패치노트](docs/patch-notes.md)에 사용자에게 달라진 점과 한국 시간, 실행 링크를 기록한다. 같은 실행은 한 번만 적는다.
- [기능별 검사와 인수인계](docs/codex-workflow.md)를 활용한다. 그룹 주소·탈퇴·기기 백업·리스트는 `npm run test:focus -- 이름`으로 해당 동작부터 검사한다. `codex:review`의 `--run`은 사용자가 CLI 모델 리뷰를 요청했을 때만 사용한다.

## 병렬 작업

- 독립적인 조사가 필요할 때 [전문 에이전트](.codex/agents/) 중 관련 역할만 선택한다. 웹 화면은 `moviemo_ui`, Expo 기록·인증은 `moviemo_mobile`, API 계약·권한은 `moviemo_api`, 변경 검토는 `moviemo_reviewer`가 맡는다.
- 한 작업 폴더에서 수정 작업을 나누면 담당 파일을 명시하고 같은 파일을 동시에 편집하지 않는다. 독립적인 기능은 [별도 Worktree](README.md#codex-worktree)에서 진행한다. 검토자는 파일을 수정하지 않는다.

## Code Review Rules

변경으로 새로 생기는 문제에 집중한다. 발생 조건, 사용자에게 미칠 영향, 근거가 되는 변경 위치를 함께 적는다.

- **리스트 공개 범위** · 나만 보기로 바꾼 리스트와 메모는 모든 그룹에서 숨기고 다시 공개해도 옛 공유를 되살리지 않는다. 친구·전체 공개 리스트를 명시적으로 공유한 그룹에서는 비친구 그룹원도 열람할 수 있다.
- **탈퇴 응답** · 웹과 앱 모두 `202`와 `cleanup_pending`은 정리 중, `204`는 완료다. 예상 밖 응답이나 통신 중단을 완료로 표시하거나 삭제 요청을 자동으로 반복하면 지적한다.
- **구버전 앱** · `/api/auth/mobile-config`의 HTTPS `url`과 공개 `key`, `/api/public/policy-contact`의 `policyContact` 문자열을 기존 앱이 계속 읽을 수 있어야 한다. 호환 경로가 있는 변경과 선택 필드 추가는 허용한다.
- **기기 기록** · 백업을 미루면 업로드하지 않는다. 저장 응답이 끊기면 동일 계정에 반영됐는지 확인할 때까지 원본을 보존한다. 기기 기록이 비어 있으면 백업 없이 로그인할 수 있다.

## 사람이 읽기 쉬운 코드

코드를 작성하거나 수정할 때 [코드 컨벤션](docs/code-conventions.md)을 따른다.

- 대상과 역할이 드러나는 이름을 쓴다: `movie`, `filmLog`, `userId`, `groupId`, `selectedListId`.
- 함수는 동작과 대상을 표현한다. 조회·저장·삭제, 순수 판정·예외를 던지는 검사를 이름으로 구분한다.
- 한 줄에 여러 상태 선언·문장·분기·긴 JSX를 압축하지 않는다. 중첩 삼항 연산자를 피한다.
- 불리언, ID, 단위, 페이지 인덱스가 이름에서 구분되게 한다. 모호한 선택적 인자·불리언 조합은 옵션 객체를 검토한다.
- UI 안에 복잡한 이벤트 처리를 넣지 않는다. 서로 다른 상태·작업이 모인 컴포넌트는 책임별로 분리한다.
- DB·JSON·localStorage·API 계약을 이름 정리만을 위해 바꾸지 않는다. 기존 동작과 다른 작업의 변경을 보존한다.
- 포맷 변경, 이름 변경, 기능 변경을 구분하고 변경에 맞는 기존 테스트·타입 검사·lint를 수행한다.

기존 개선 지점은 [2026-12-08 가독성 점검](docs/readability-audit-2026-12-08.md)을 참고한다.
