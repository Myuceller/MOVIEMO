import { getClientLocale } from "@moviemo/i18n/store";
import { defineMessage, getTranslator } from "@moviemo/i18n";
import { failureCode } from "./recovery";

const messages: Record<string, string> = {
  CONSENT_REQUIRED: defineMessage("현재 약관의 필수 항목을 확인해 주세요. 문서가 변경된 경우 앱을 업데이트해 주세요."),
  CONSENT_SAVE_FAILED: defineMessage("동의 내용을 저장하지 못했어요. 잠시 후 다시 시도해 주세요."),
  SIGNUP_CONSENT_REQUIRED: defineMessage("가입을 마치려면 필수 항목에 동의해 주세요."),
  INVALID_SESSION: defineMessage("인증이 만료됐어요. 계정을 다시 연결해 주세요."),
  insecure_origin: defineMessage("계정을 연결하려면 HTTPS 서버가 필요해요. 지금은 기기에 기록할 수 있어요."),
  supabase_not_configured: defineMessage("계정 연결 설정을 불러오지 못했어요. 잠시 후 다시 시도해 주세요."),
  legacy_guest_session: defineMessage("이전 테스트 앱에서 진행하던 기록 이전은 자동으로 마칠 수 없어요. 새로 연결하기 전에 계정 문의에서 처리 상태를 확인해 주세요."),
  session_storage_unavailable: defineMessage("기기에 저장된 계정을 읽거나 저장할 수 없어요. 잠금을 해제한 뒤 다시 시도해 주세요."),
  account_changed: defineMessage("사용 중인 계정이 바뀌었어요. 화면을 닫고 다시 열어 주세요."),
  anonymous_provider_disabled: defineMessage("지금은 게스트 계정을 만들 수 없어요. 기기에 계속 기록하거나 계정을 연결해 주세요."),
  merge_pending: defineMessage("이전 요청 결과를 확인하지 못했어요. 같은 계정으로 다시 시도해 주세요."),
  signup_pending: defineMessage("인증은 마쳤지만 가입 동의를 확인하지 못했어요. 연결 상태를 확인한 뒤 가입을 마쳐 주세요."),
  signup_account_mismatch: defineMessage("가입할 때 인증한 계정과 달라요. 처음 인증한 계정으로 다시 로그인해 주세요."),
  guest_session_expired: defineMessage("게스트 인증이 만료되어 이전 게스트로 돌아갈 수 없어요. 새로 연결하기 전에 계정 문의에서 도움을 받아 주세요."),
  merge_conflict: defineMessage("이전 요청에 사용한 계정으로 다시 로그인해 주세요."),
  manual_linking_disabled: defineMessage("지금은 게스트 계정에 소셜 계정을 연결할 수 없어요. 이메일로 가입하거나 나중에 다시 시도해 주세요."),
  link_failed: defineMessage("소셜 계정을 연결하지 못했어요. 이미 가입했다면 ‘기존 계정으로 로그인’을 선택해 주세요."),
  identity_already_exists: defineMessage("이미 가입한 계정이에요. ‘기존 계정으로 로그인’을 선택해 주세요."),
  invalid_credentials: defineMessage("이메일 또는 비밀번호를 확인해 주세요."),
  email_not_confirmed: defineMessage("가입 확인을 마친 다음 다시 연결해 주세요."),
  email_exists: defineMessage("이미 가입한 이메일이에요. 기존 계정으로 로그인해 주세요."),
  user_already_exists: defineMessage("이미 가입한 이메일이에요. 기존 계정으로 로그인해 주세요."),
  weak_password: defineMessage("더 안전한 비밀번호를 사용해 주세요."),
  same_password: defineMessage("이전과 다른 비밀번호를 사용해 주세요."),
  over_request_rate_limit: defineMessage("요청이 많아요. 잠시 뒤 다시 시도해 주세요."),
  over_email_send_rate_limit: defineMessage("이메일을 여러 번 보냈어요. 잠시 뒤 다시 시도해 주세요."),
  invalid_signup_code: defineMessage("메일에 있는 숫자 6자리를 입력해 주세요."),
  validation_failed: defineMessage("번호가 틀렸거나 만료됐어요. 최근 메일을 확인해 주세요."),
  otp_expired: defineMessage("인증번호나 링크를 확인하고 만료됐다면 다시 요청해 주세요."),
  oauth_failed: defineMessage("인증을 완료하지 못했어요. 다시 시도해 주세요."),
  apple_not_configured: defineMessage("현재 무비모에서 Apple 로그인을 준비 중이에요. 다른 방법으로 연결해 주세요."),
  apple_sign_in_failed: defineMessage("Apple 인증을 완료하지 못했어요. 기기의 Apple 계정과 네트워크를 확인한 뒤 다시 시도해 주세요."),
  apple_account_mismatch: defineMessage("무비모에 연결한 Apple 계정으로 다시 인증해 주세요."),
  unsupported: defineMessage("소셜 계정 연결은 기기에 설치한 무비모 앱에서 이용할 수 있어요."),
  timeout: defineMessage("인증 시간이 지났어요. 다시 시도해 주세요."),
  cancel: defineMessage("계정 연결을 취소했어요."),
  invalid_archive: defineMessage("저장된 기록을 확인할 수 없어 백업을 멈췄어요."),
  backup_target_changed: defineMessage("이전에 백업을 시작한 계정으로 다시 연결해 주세요."),
  backup_log_conflict: defineMessage("같은 기록이 다른 기기에서 바뀌었어요. 기존 기록을 보존하기 위해 백업을 멈췄어요."),
  backup_unconfirmed: defineMessage("백업을 확인하지 못했어요. 기기 기록은 남아 있어요. 같은 계정으로 다시 시도해 주세요."),
  device_archive_conflict: defineMessage("기기 기록이 바뀌었어요. 계정 연결을 다시 시작해 주세요."),
  device_backup_pending: defineMessage("게스트 계정에 백업하던 기기 기록이 있어요. 홈에서 백업을 확인한 뒤 다시 연결해 주세요."),
  ARCHIVE_CONFLICT: defineMessage("다른 기기에서 기록을 저장했어요. 백업을 다시 눌러 최신 기록과 합쳐 주세요."),
  ARCHIVE_TOO_LARGE: defineMessage("기록이 많아 한 번에 백업할 수 없어요. 기기 기록은 그대로 남아 있어요."),
  invalid_email: defineMessage("이메일 주소를 확인해 주세요."),
  invalid_password: defineMessage("비밀번호를 8자 이상 입력하고 확인란에도 똑같이 입력해 주세요."),
  nickname_required: defineMessage("닉네임을 입력해 주세요."),
  nickname_taken: defineMessage("이미 사용 중인 닉네임이에요."),
  nickname_check: defineMessage("닉네임을 확인할 수 없어요. 다시 시도해 주세요."),
};

export function authMessage(error: unknown) {
  const code = failureCode(error);
  const t = getTranslator(getClientLocale());
  return messages[code] ? t(messages[code]) : t("계정을 연결하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.");
}
