# 카카오 연결 해제 알림

카카오에서 먼저 연결을 끊었을 때 무비모 운영자가 후속 처리를 검토하는 경로다. 웹훅은 무비모 탈퇴 의사를 추정하지 않는다. 계정, 영화 기록, 다른 로그인 수단, 세션을 자동으로 삭제하거나 변경하지 않는다. 회원이 직접 요청하는 [무비모 탈퇴](../apps/web/src/server/account-cleanup/withdraw.ts)는 기존 절차를 따른다.

## 배포 설정

1. Supabase Auth가 있는 대상 DB에 `0028_kakao_unlink_requests.sql`까지 적용한다. 서버 DB 역할은 `auth.identities`와 `auth.users` 조회 및 `moviemo.kakao_unlink_requests` 쓰기가 가능해야 한다.
2. 서버 전용 환경변수 `KAKAO_APP_ID`에 해당 앱의 숫자 ID, `KAKAO_ADMIN_KEY`에 같은 앱의 대표 어드민 키를 넣는다. 앱과 웹 클라이언트 번들에 두 값을 포함하지 않는다.
3. [카카오 로그인 웹훅 문서](https://developers.kakao.com/docs/ko/kakaologin/callback)에 따라 카카오디벨로퍼스의 해당 앱에서 **웹훅 → 연결 해제 웹훅**을 선택한다. 메서드는 POST, URL은 서비스의 HTTPS 원본 주소에 `/api/auth/kakao-unlink`를 붙인다. 계정 상태 변경 웹훅은 다른 규격을 사용한다.
4. 테스트 앱에서 카카오 연결을 직접 끊고 3초 안에 200 응답이 오는지 확인한다. 등록된 테스트 계정은 아래 대기열에서 확인한다. 카카오의 회원번호, 인증 헤더와 폼 본문을 로깅하지 않는다.

## 접수와 운영자 검토

- 서버는 `Authorization`의 `KakaoAK` 키와 앱 ID를 확인한다. 4,096바이트 이내의 URL 인코딩 폼에서 `app_id`, `user_id`, `referrer_type`과 선택적인 `group_user_token`만 받는다.
- 유효한 요청에는 HTTP 200으로 응답하고 응답 후 [Supabase의 카카오 연결 정보](https://supabase.com/docs/guides/auth/identities)를 대조한다. 활성 회원의 `provider = 'kakao'`와 `provider_id`가 일치할 때만 내부 회원 UUID와 최초 접수 시각을 남긴다. 미가입, 익명, 탈퇴 계정은 건너뛴다. 같은 회원의 재전송은 검토 중 한 건으로 유지한다.
- 서버의 DB 접근 권한이 있는 담당자가 저장소 루트에서 `npm run account:unlink -- --pending`으로 오래된 순서대로 100건까지 확인한다. 접수 당일에 다른 로그인 수단과 재연결 여부, 별도 탈퇴 요청을 확인한다. 이 화면의 회원 UUID를 공개 채널에 붙이지 않는다.
- 처리를 마치면 `USER_ID`에 확인한 내부 회원 UUID를 담아 `npm run account:unlink -- "$USER_ID" --acknowledge`를 실행한다. 확인한 알림만 즉시 삭제된다. 검토 전이라도 [Auth 계정이 삭제되면](https://supabase.com/docs/guides/auth/managing-user-data) 해당 알림도 함께 삭제된다. 확인 후 다시 도착하는 요청은 새 알림으로 처리한다.
- HTTP 200은 웹훅 수신 여부만 표시한다. DB 연결 실패나 실행 환경 중단 시 검토 대기열에 남지 않을 수 있다. 운영 환경에서 `카카오 연결 해제 검토 대기열 저장 실패`와 응답 후 작업의 시간 초과를 감시한다. 오류가 발생하면 DB 권한과 마이그레이션, 웹훅 설정을 확인하고 카카오 발송 내역과 대조한다. 알림 자동 재처리는 제공하지 않는다.
