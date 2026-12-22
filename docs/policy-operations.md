# 무비모 개인정보 처리 국가와 보유기간 확인 방법

2026-12-22 기준 운영자용 안내다. 아래 표를 **접근이 제한된 내부 문서에 복사**하고, 현재 운영 배포와 연결된 프로젝트를 기준으로 채운다. 설정을 변경하거나 테스트 메일을 발송할 필요는 없다. 비밀번호·토큰·DB 주소·회원 정보나 설정 화면 전체를 저장소에 올리지 않는다.

## 공개할 운영자 정보 설정

로컬에서는 `apps/web/.env.local`에, 배포할 때는 Vercel의 해당 환경에 `POLICY_OPERATOR_NAME`(운영자 이름), `POLICY_CONTACT_EMAIL`(문의 이메일), `POLICY_CONTACT_PHONE`(문의 전화번호)을 설정한다. 실제 값은 Git에 올리지 않는다.

세 값은 빌드 시 `/terms`와 `/privacy`에 공개된다. 하나라도 비어 있으면 전체 연락처 대신 확인 중이라는 안내가 나온다. 값을 변경한 뒤에는 다시 빌드하고 공개 전에 두 페이지 하단의 문의처를 확인한다.

## 1. 운영 프로젝트부터 구분하기

[Vercel](https://vercel.com/dashboard)에서 무비모 프로젝트의 **Deployments → 현재 Production 배포**를 확인한다. **Settings → Environment Variables**에서 Production에 적용된 `NEXT_PUBLIC_SUPABASE_URL`의 프로젝트와 `NEXT_PUBLIC_POSTHOG_HOST`의 호스트를 확인한다. 설정이 배포 후 바뀌었다면 해당 배포 시점과 대조한다. 값이 가려져 있으면 담당자에게 프로젝트와 리전만 확인받는다. [Vercel 환경변수 안내](https://vercel.com/docs/environment-variables)

[배포 문서](deployment.md#운영-확인과-실패-대응)에 적힌 Vercel 함수 `sin1`과 Supabase DB `ap-southeast-1`은 모두 싱가포르다. 로컬 개발용 PostHog 주소는 `us.i.posthog.com`이었다. 이 세 값만으로 운영 환경의 백업·로그·메일·통계 처리 국가까지 확정할 수 없다.

## 2. 서비스별로 볼 곳

### Supabase

1. [대시보드](https://supabase.com/dashboard)에서 운영 프로젝트를 고르고 **Project Settings → Infrastructure**에서 기본 DB와 읽기 복제본의 리전을 확인한다. 지역명이 넓게 표시되면 [리전 목록](https://supabase.com/docs/guides/platform/regions)과 실제 리전 코드를 대조한다.
2. **Database → Backups**에서 일별 백업과 시점 복구(PITR)의 사용 여부·복구 가능 기간을 각각 확인한다. [DB 백업](https://supabase.com/docs/guides/platform/backups)에는 Storage의 사진 파일 자체가 들어가지 않는다. 사진, 별도 내보낸 백업 및 캐시의 삭제 조건은 따로 확인한다.
3. **Logs**의 API·DB 로그는 [요금제별 보관 기준](https://supabase.com/docs/guides/observability/logs)을 확인한다. **Authentication → Configuration → Audit Logs**에서 [인증 감사 로그](https://supabase.com/docs/guides/auth/audit-logs)를 DB에도 저장하는지 보고, 저장한다면 해당 테이블의 정리 주기도 확인한다. 회원 원본 기록의 보유기간은 [무비모 탈퇴 절차](database.md#탈퇴-계정-정리)와 실제 삭제 시점으로 별도 결정한다.

### 인증 메일

1. Supabase **Authentication → Hooks**에서 [Send Email Hook](https://supabase.com/docs/guides/auth/auth-hooks/send-email-hook)이 켜져 있으면 해당 함수가 호출하는 발송사를 확인한다. 이 경우 SMTP 설정은 발송에 쓰이지 않는다.
2. 훅이 꺼져 있으면 **Authentication → Emails → SMTP Settings**에서 [사용자 지정 SMTP](https://supabase.com/docs/guides/auth/auth-smtp)의 사용 여부와 Host를 확인한다. 꺼져 있으면 기본 발송 서비스의 실제 처리업체를 Supabase에 확인한다. [가입 메일 설정](supabase.md#가입-확인-메일-발송)의 예시나 보낸 사람 주소로 발송사를 추정하지 않는다.
3. 발송사 콘솔에서 발송 리전, 수신 주소·본문·발송 이력·반송 목록별 보관과 삭제 조건을 찾는다. 인증번호 유효기간은 발송 로그 보관기간과 다르다.

### PostHog

- 운영 호스트와 프로젝트를 대조한다. [PostHog Cloud 리전](https://posthog.com/blog/posthog-cloud-eu)은 `us.i.posthog.com`이면 미국, `eu.i.posthog.com`이면 독일이다. 호스트가 비어 있다면 운영 배포의 통계와 서버 로그 전송이 모두 꺼져 있는지 확인한다.
- [프로젝트 설정](https://posthog.com/docs/settings/projects)의 **Settings → Project → Product analytics → Events retention**에서 적용 개월 수를 읽는다. 조직 기본값을 따르는 경우 [Settings → Organization → General → Events retention](https://posthog.com/docs/settings/organizations)을 확인한다. IP 저장 여부는 **Settings → Project → General → IP data capture configuration**에서 확인한다.
- 선택 통계 이벤트와 서버 운영 로그는 [보관 기준](https://posthog.com/docs/privacy/data-storage)이 다르다. 로그별 별도 설정과 만료 후 실제 삭제까지 걸리는 시간도 확인한다.

### Vercel

**Settings → Functions**와 실제 [배포 요약의 함수별 리전](https://vercel.com/docs/functions/configuring-functions/region)을 [리전 목록](https://vercel.com/docs/regions)과 대조한다. 프로젝트 **Logs**에서 [런타임 로그](https://vercel.com/docs/logs/runtime)의 요금제·추가 옵션과 외부 전송 여부를 확인한다. 화면에서 선택 가능한 날짜 범위만으로 실제 파기일을 정하지 않는다.

## 3. 복사해서 채울 확인표

여러 국가나 보관 기준이 있으면 행을 나눈다. 서비스가 꺼져 있는 경우 확인 근거와 함께 ‘미사용’으로 표시한다.

| 대상 | 처리 법인·저장/접근 국가 | 보유기간·기산점 | 실제 파기 시점·예외 | 근거·확인일 |
| --- | --- | --- | --- | --- |
| Supabase 계정·DB 원본 | | | | |
| Supabase 사진·캐시 | | | | |
| Supabase DB 백업·PITR | | | | |
| Supabase 인증·API·DB 로그 | | | | |
| 인증 메일 발송사·재위탁사 | | | | |
| PostHog 선택 통계 | | | | |
| PostHog 서버 로그 | | | | |
| Vercel 함수·접속 로그·외부 전송 | | | | |

확인할 수 없는 칸에는 ‘확인 중’으로 남긴다. 공급사와 체결한 개인정보 처리 계약(DPA)과 재위탁사 목록을 대조한 뒤, 여전히 불명확하면 지원팀에 아래와 같이 문의한다. 답변을 받기 전에는 임의의 기간이나 국가를 공개본에 넣지 않는다.

> 현재 요금제와 리전에서 원본, 백업, 로그별로 어느 법인이 어떤 국가에서 저장하거나 원격 접근하나요? 각 보유기간은 언제부터 계산하며, 삭제 요청 또는 기간 만료 후 실제 파기까지 최장 얼마나 걸리나요? 재위탁사와 예외 조건을 확인할 수 있는 문서도 부탁드립니다.
