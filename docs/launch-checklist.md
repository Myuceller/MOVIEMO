# 무비모 출시 점검표

2026년 12월 23일 기준. 국내에서 무료 영화 기록 웹 서비스를 운영하는 경우를 먼저 다룬다. 앱 마켓 심사와 유료 전환 준비는 별도로 확인한다. 아래 체크는 저장소 구현 상태를 뜻한다. 실제 운영 설정과 법 적용 범위는 공개할 서비스와 사업 형태에 맞춰 검토한다.

## 웹 공개 전

- [x] 비회원도 이용약관, 개인정보 처리방침, 문의와 신고, 탈퇴 안내를 열 수 있다. 신규 가입에서는 만 14세 이상 확인, 약관 동의, 처리방침 확인을 구분한다. 선택 통계 동의와 철회는 별도로 제공한다.
- [x] 계정 설정과 가입 마무리 화면에서 [직접 탈퇴](../apps/web/src/app/account/delete/page.tsx)로 이동할 수 있다. 재로그인과 문구 확인을 거쳐 본인 기록을 정리한다. 일부만 처리된 경우 [대기 목록과 복구 절차](database.md#0025-탈퇴-정리)가 있다.
- [x] [문의와 신고](../apps/web/src/app/support/page.tsx)에서 계정, 개인정보, 게시물·회원 신고, 이의신청 메일을 작성할 수 있다. 메일 앱에서 이용자가 직접 전송한다. 발송 전에는 접수되지 않는다.
- [x] [TMDB 공식 로고 및 고지](https://developer.themoviedb.org/docs/faq)를 푸터에 표시한다. 시청처 화면의 [JustWatch 출처](https://developer.themoviedb.org/reference/movie-watch-providers)도 유지한다.
- [ ] 격리한 Supabase 프로젝트에서 [마이그레이션과 키 설정](deployment.md)을 확인하고 아래 탈퇴 검증을 통과한다. 운영 DB 변경과 운영 배포는 별도 작업이다. 미리보기에는 운영 관리자 키와 운영 DB를 연결하지 않는다.
- [ ] [카카오 연결 해제](https://developers.kakao.com/docs/ko/kakaologin/rest-api)를 같은 앱의 테스트 계정으로 확인한다. 카카오 쪽에서 먼저 연결을 해제했을 때 받을 [웹훅](https://developers.kakao.com/docs/ko/kakaologin/callback)과 처리 기준도 준비한다. Google 로그인은 [브랜드·권한·토큰 폐기 정책](https://developers.google.com/identity/protocols/oauth2/policies)과 실제 토큰 저장 범위를 대조한다. 무비모 탈퇴 화면에서는 Google 연결 관리 방법을 안내하며 외부 계정 자체는 삭제하지 않는다.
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

- [ ] 공개 리뷰·프로필·그룹에서 앱 내 신고 접수와 회원 차단·해제, 게시 전 필터, 운영자 검토·제재와 이의 처리를 구현한다. 차단 후 친구 요청·초대·검색·그룹·공개 링크가 각각 어떻게 보일지 먼저 정한다. 이메일 접수만으로 심사를 통과한다고 가정하지 않는다. [Apple 1.2](https://developer.apple.com/app-store/review/guidelines/#user-generated-content)와 [Google Play 사용자 제작 콘텐츠](https://support.google.com/googleplay/android-developer/answer/9876937?hl=ko)를 확인한다.
- [ ] 앱 설정에서 직접 삭제를 시작할 수 있게 하고, 앱을 재설치하지 않아도 열리는 운영 도메인의 `/account/delete`를 등록한다. 수동 처리 시 예상 기간과 완료 안내를 준비한다. [Apple 계정 삭제](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion), [Google Play 계정 삭제](https://support.google.com/googleplay/android-developer/answer/13327111?hl=ko)
- [ ] 외부 로그인 사용 시 [Apple 4.8](https://developer.apple.com/app-store/review/guidelines/#login-services)의 동등한 로그인 선택지와 예외를 확인한다. 추적, 사진 접근, 분석 SDK 실제 동작을 [App Store 개인정보](https://developer.apple.com/app-store/app-privacy-details/)와 [Google Play 데이터 보안](https://support.google.com/googleplay/android-developer/answer/10787469?hl=ko) 양식에 맞춘다.
- [ ] 실제 기기에서 권한 거절·철회, 소셜 로그인 복귀, 탈퇴와 계정 전환을 검사한다. 심사용 테스트 계정, 지원 URL, 콘텐츠 등급과 대상 연령을 준비한다.

## 광고·결제 추가 전

수익화 방식이 정해지면 [TMDB 상업용 이용 조건](https://developer.themoviedb.org/docs/faq)과 [Vercel 플랜](https://vercel.com/pricing), 광고 식별자·맞춤형 광고 동의, 결제·청약철회·환불·법정 보존 의무와 마켓 결제 정책을 다시 검토한다.
