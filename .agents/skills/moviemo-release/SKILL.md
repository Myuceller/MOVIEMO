---
name: moviemo-release
description: "무비모 웹 배포와 iOS·Android 제출 전후의 준비 상태, 출시 체크리스트와 남은 일을 확인한다. 환경 설정, CI, 운영 URL, 실기기 검증의 근거를 구분한다."
---

# 무비모 출시 점검

점검은 읽기 전용으로 시작한다. 대상(웹·앱·둘 다), 브랜치·커밋, 환경과 확인 시점을 표시한다. 이전 문서의 상태와 이번에 관찰한 결과를 구분한다. 점검 요청으로 DB 변경, 계정 정리, 서명 빌드, 스토어 제출이나 배포를 실행하지 않는다.

## 공통

- [출시 점검표](../../../docs/launch-checklist.md)와 [설정 검사](../../../docs/launch-check.md)를 기준으로 `npm run launch:check`를 실행한다. 현재 프로세스와 웹 환경을 읽는다. 종료 코드 0이어도 검토와 생략 항목을 따로 적는다. 로컬에 없는 변수를 Vercel·EAS에서도 빠졌다고 단정하지 않는다.
- DB 상태까지 요청되고 연결 대상과 접근 권한이 확인된 경우에만 `npm run launch:check -- --database`로 이력·체크섬과 대기 건수를 읽는다. [마이그레이션 폴더](../../../db/migrations/)의 현재 마지막 파일과 비교한다. URI, 키, 연락처, 신고 본문이나 계정 ID는 출력하지 않는다.

## 대상별 근거

- **웹** · [배포 절차](../../../docs/deployment.md)와 [CI](../../../.github/workflows/ci-cd.yml)를 확인한다. 요청한 커밋의 검사, Vercel 빌드, 운영 도메인 전환, 실제 응답을 분리한다. 운영 확인 시 로그인 없이 `/terms`, `/privacy`, `/support`, `/account/delete`의 상태와 페이지 제목을 확인한다.
- **앱** · [앱 점검표](../../../docs/mobile-launch-checklist.md)와 [출시 절차](../../../docs/mobile-release.md)를 대조한다. 대상 서버의 `/api/auth/mobile-config`와 `/api/public/policy-contact`는 상태와 필요한 JSON 필드 형식만 확인한다. 과거 응답을 현재 결과로 재사용하지 않는다. `npm run build:mobile`은 iOS·Android JS와 에셋만 생성한다. 서명·실기기 설치·로그인 복귀·기록 동기화·신고·탈퇴·스토어 제출을 각각 확인한다.
- **운영** · 필요할 때만 [운영 점검](../../../docs/launch-operations.md)과 [카카오 웹훅](../../../docs/kakao-unlink.md)을 확인한다. 대기 건수만으로 실제 수신·처리 성공을 판단하지 않는다.

가장 먼저 해결할 항목과 다음 확인 방법을 적는다. 결과에는 대상별로 통과·실패·미확인과 근거를 남기고, 접근할 수 없는 콘솔이나 기기는 미확인으로 표시한다.
