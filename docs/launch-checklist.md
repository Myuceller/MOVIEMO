# 무비모 출시 점검표

2026년 12월 25일 기준. 국내 무료 웹과 iOS·Android 앱을 대상으로 한다. 체크된 항목은 저장소에 구현된 범위를 표시한다. 운영 설정과 실제 법 적용 범위, 마켓 승인 여부는 각각 확인한다.

## 진행 순서

| 순서 | 작업 | 통과 기준 |
| --- | --- | --- |
| 1 | [코드와 설정 점검](launch-check.md) | 깨끗한 설치 후 lint, 타입, 테스트, 웹 빌드와 앱 양쪽 번들이 통과하고 출시 환경의 필수 설정 오류를 해소한다. |
| 2 | [격리 DB 검증](database.md#0029-리스트-둘러보기와-저장) | 0029까지 순서대로 적용한다. 신규 가입, 기존 회원, 공개 범위, 리스트 소개·저장·공개 해제, 차단, 탈퇴, 복구를 격리 계정으로 재현한다. |
| 3 | [회원 보호와 운영 준비](launch-operations.md) | 신고 검토, 제한 해제, 메일 회신, 카카오 알림, 개인정보 파기와 복구를 담당자가 연습한다. |
| 4 | [웹 공개](deployment.md) | 약관 변경을 안내하고 운영 DB와 API를 먼저 준비한다. 실제 도메인에서 회원·비회원 경로를 확인한다. |
| 5 | [앱 검증과 마켓 등록](mobile-release.md) | 서명한 iOS·Android 앱을 실기기에서 확인한 뒤 개인정보·지원·삭제 URL, 심사 자료와 함께 제출한다. |

운영 계정과 기존 테스트 계정은 점검 과정에서 삭제하지 않는다. 탈퇴 검증은 격리 환경에서 새로 만든 전용 계정만 사용한다.

## 웹 공개 전

- [x] 비회원도 이용약관, 개인정보 처리방침, 문의와 신고, 탈퇴 안내를 열 수 있다. 신규 가입에서는 만 14세 이상 확인, 약관 동의, 처리방침 확인을 구분한다. 선택 통계 동의와 철회는 별도로 제공한다.
- [x] 계정 설정과 가입 마무리 화면에서 [직접 탈퇴](../apps/web/src/app/account/delete/page.tsx)로 이동할 수 있다. 재로그인과 문구 확인을 거쳐 본인 기록을 정리한다. 일부만 처리된 경우 [대기 목록과 복구 절차](database.md#0025-탈퇴-정리)가 있다.
- [x] [문의와 신고](../apps/web/src/app/support/page.tsx)에서 계정, 개인정보, 게시물·회원 신고, 이의신청 메일을 작성할 수 있다. 메일 앱에서 이용자가 직접 전송한다. 발송 전에는 접수되지 않는다.
- [x] [TMDB 공식 로고 및 고지](https://developer.themoviedb.org/docs/faq)를 푸터에 표시한다. 시청처 화면의 [JustWatch 출처](https://developer.themoviedb.org/reference/movie-watch-providers)도 유지한다.
- [x] 회원은 프로필과 감상 기록, 그룹 공유 글을 신고할 수 있다. 계정 설정에서 본인이 신고한 내역과 차단 목록을 확인한다. [운영자 도구](moderation.md)에서 신고를 검토하고 조치하거나 기각한다. 제한 기간은 7일이며 조기 해제할 수 있다.
- [x] 친구·그룹·링크·검색에 [회원 차단](permissions-review.md)을 적용했다. 비공개 원문은 유지하고 일부 위협·반복 광고를 공유 화면에서 거른다. 차단해도 같은 그룹 명단에는 남고 전체 공개 글은 비회원이 열람할 수 있다.
- [x] [카카오 연결 해제 수신과 수동 검토](kakao-unlink.md)를 구현했다. 운영 설정과 테스트 알림 확인은 별도다.
- [x] `npm run launch:check`로 공개 설정과 서버 키 혼용 등을 검사한다. `-- --database`를 추가하면 DB 이력과 미처리 건수만 별도로 조회한다.
- [ ] 격리한 Supabase 프로젝트에서 [마이그레이션과 키 설정](deployment.md)을 확인하고 아래 탈퇴 검증을 통과한다. 운영 DB 변경과 운영 배포는 별도 작업이다. 미리보기에는 운영 관리자 키와 운영 DB를 연결하지 않는다.
- [ ] [카카오 연결 해제](https://developers.kakao.com/docs/ko/kakaologin/rest-api)를 같은 앱의 테스트 계정으로 확인한다. 카카오 쪽에서 먼저 연결을 해제했을 때 받을 [웹훅](https://developers.kakao.com/docs/ko/kakaologin/callback)을 등록하고 검토 대기열에 한 건만 생성되는지 확인한다. Google 로그인은 [브랜드·권한·토큰 폐기 정책](https://developers.google.com/identity/protocols/oauth2/policies)과 실제 토큰 저장 범위를 대조한다. 무비모 탈퇴 화면에서는 Google 연결 관리 방법을 안내하며 외부 계정 자체는 삭제하지 않는다.
- [ ] 약관 변경 사유와 적용일을 공지하고 재동의 필요성을 검토한다. [운영 설정](policy-operations.md)과 공개 문구를 대조한다. 개인 휴대폰은 공개하지 않는다. 책임자와 이메일 외에 업무용 연락 수단이 필요한지 [개인정보 보호법 제30조](https://www.law.go.kr/LSW/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1025127653)를 기준으로 확인한다.
- [ ] [파기 기준](https://www.law.go.kr/LSW/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1029335641)에 맞춰 미완료 가입, 발송함의 인증 메일 사본, 처리한 문의, 미완료 탈퇴 건의 담당자와 점검 주기를 정한다. 인증번호 만료나 로그아웃으로 삭제됐다고 간주하지 않는다. 기존 계정에 자동 삭제를 적용하기 전 가입 상태와 제외 대상을 별도로 검증한다.
- [ ] 권한을 최소화하고 관리자 계정의 다중 인증, 접근기록 보관·점검, 유출 대응 담당자와 통지·신고 절차를 확인한다. [안전성 확보조치 기준](https://www.law.go.kr/LSW/admRulLsInfoP.do?admRulId=73493&efYd=0)에 따른 관리자 접근기록을 이용자 통계·단기 런타임 로그와 구분한다. DB와 사진 복구를 연습하고 복구 후 탈퇴 자료가 되살아나지 않도록 확인한다.

### 탈퇴 검증 시나리오

테스트 계정만 쓴다. 검증 결과에 실제 토큰이나 개인정보를 붙이지 않는다.

| 상황 | 확인할 결과 |
| --- | --- |
| 비회원, 가입 동의 전 소셜 계정, 이메일 없는 카카오 계정 | 비회원은 안내와 문의로 이동한다. 로그인한 본인은 동의·추가 가입 없이 탈퇴할 수 있다. |
| 오래된 로그인, 다른 탭에서 계정 전환, 확인 문구 불일치 | 삭제하지 않는다. 다시 로그인한 뒤 이전 요청이 자동으로 실행되지 않는다. |
| 리뷰·찜·리스트·티어표·사진·그룹이 있는 계정 | 다른 계정은 보존한다. 본인의 공개 링크는 더 이상 열리지 않는다. 방장은 승계하거나 그룹을 닫는다. 투표 제목과 영화 후보에 작성자 ID가 남지 않는다. |
| 사진 삭제 실패 또는 Auth 응답 유실 | 완전 삭제를 표시하지 않는다. 대기 목록에서 확인하고 [복구 절차](database.md#탈퇴-계정-정리)를 수행한다. |
| 탈퇴 후 이전 세션과 다른 브라우저 | 기존 인증으로 새 기록을 만들 수 없다. 기기에만 보관한 자료와 백업 파일은 사용자가 직접 정리한다. |

### 문의와 신고를 받았을 때

1. 대상 주소·닉네임, 사유와 회신 방법을 확인한다. 비밀번호나 인증번호를 요구하지 않는다. 개인정보 요청은 필요한 범위에서 본인 또는 대리 권한을 확인하고 [권리행사와 이의 절차](https://www.law.go.kr/LSW/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1022695287)를 안내한다.
2. 개인정보 노출, 위협, 저작권 침해 등 긴급도를 구분한다. [권리침해 게시물](https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1035328523)과 [저작권 중단·재개](https://www.law.go.kr/LSW/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1029423165)에 맞는 절차를 확인한다. 외부에 신고자 정보를 노출하지 않는다.
3. 필요한 조치와 결과를 관계자에게 알리고 이의신청을 받는다. 오조치는 되돌리고 처리가 끝나면 필요 없는 자료를 정리한다. 문의함 수신, 회신과 미처리 건 확인을 실제 운영 전에 연습한다.

## 앱 마켓 제출 전

[앱 출시까지 남은 일](mobile-launch-checklist.md)에서 최신 웹과의 차이, 운영 API 확인 결과, iPhone·Android 실기기별 검사 결과를 관리한다.

- [x] 모바일에서 만 14세 이상 확인·가입 동의, 미완료 계정 정리, 계정 백업과 직접 탈퇴를 제공한다. 비회원도 약관·개인정보·문의·웹 탈퇴 안내를 연다.
- [x] 앱 내 회원·감상 기록·그룹 공유 글의 신고, 차단·해제와 내 신고 상태 확인을 제공한다. 카메라·마이크 등 사용하지 않는 권한을 제외했다.
- [ ] 사진·그룹 활동을 포함한 신고 경로, 필터 누락과 오탐, 운영자의 처리·통지·이의 절차를 실제 앱에서 점검한다. [Apple 1.2](https://developer.apple.com/app-store/review/guidelines/#user-generated-content)와 [Google Play 사용자 제작 콘텐츠](https://support.google.com/googleplay/android-developer/answer/9876937?hl=ko)를 확인한다.
- [ ] 앱 설정에서 직접 삭제를 검증하고 앱을 재설치하지 않아도 열리는 운영 도메인의 `/account/delete`를 등록한다. 수동 처리 시 예상 기간과 완료 안내를 준비한다. [Apple 계정 삭제](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion), [Google Play 계정 삭제](https://support.google.com/googleplay/android-developer/answer/13327111?hl=ko)
- [ ] 외부 로그인 사용 시 [Apple 4.8](https://developer.apple.com/app-store/review/guidelines/#login-services)의 동등한 로그인 선택지와 예외를 확인한다. 추적, 사진 접근, 분석 SDK 실제 동작을 [App Store 개인정보](https://developer.apple.com/app-store/app-privacy-details/)와 [Google Play 데이터 보안](https://support.google.com/googleplay/android-developer/answer/10787469?hl=ko) 양식에 맞춘다.
- [ ] 실제 기기에서 권한 거절·철회, 소셜 로그인 복귀, 탈퇴와 계정 전환을 검사한다. 심사용 테스트 계정, 지원 URL, 콘텐츠 등급과 대상 연령을 준비한다.

## 광고·결제 추가 전

수익화 방식이 정해지면 [TMDB 상업용 이용 조건](https://developer.themoviedb.org/docs/faq)과 [Vercel 플랜](https://vercel.com/pricing), 광고 식별자·맞춤형 광고 동의, 결제·청약철회·환불·법정 보존 의무와 마켓 결제 정책을 다시 검토한다.
