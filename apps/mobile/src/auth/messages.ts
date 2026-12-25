import { failureCode } from "./recovery";

const messages: Record<string, string> = {
  CONSENT_REQUIRED: "현재 약관의 필수 항목을 확인해 주세요. 문서가 변경된 경우 앱을 업데이트해 주세요.",
  CONSENT_SAVE_FAILED: "동의 내용을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.",
  SIGNUP_CONSENT_REQUIRED: "가입 동의를 완료한 후 기록을 옮길 수 있어요.",
  INVALID_SESSION: "인증이 만료됐어요. 계정을 다시 연결해 주세요.",
  insecure_origin: "계정을 연결하려면 HTTPS 서버가 필요해요. 지금은 기기에 기록할 수 있어요.",
  supabase_not_configured: "계정 연결 설정을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.",
  legacy_guest_session: "이전 테스트 앱의 익명 계정은 자동으로 옮길 수 없어요. 서버에 보관한 기록이 있다면 새로 연결하기 전에 계정 문의를 이용해 주세요. 이 기기의 기록은 그대로 남아요.",
  session_storage_unavailable: "기기에 저장된 계정을 읽거나 저장할 수 없어요. 잠금을 해제한 뒤 다시 시도해 주세요.",
  account_changed: "사용 중인 계정이 바뀌었어요. 화면을 닫고 다시 열어 주세요.",
  merge_pending: "연결 결과를 확인할 수 없어요. 같은 계정으로 다시 시도해 주세요.",
  merge_failed: "기록을 합치지 못했어요. 계정을 확인하고 다시 시도해 주세요.",
  merge_conflict: "다른 계정에 합친 기록이에요. 처음 연결한 계정으로 다시 시도해 주세요.",
  manual_linking_disabled: "‘기존 계정 연결’을 선택해 기록을 합칠 수 있어요.",
  link_failed: "연결하지 못했어요. 사용한 적이 있다면 ‘기존 계정 연결’을 선택해 주세요.",
  identity_already_exists: "이미 연결된 계정이에요. ‘기존 계정 연결’을 선택해 주세요.",
  invalid_credentials: "이메일 또는 비밀번호를 확인해 주세요.",
  email_not_confirmed: "가입 확인을 마친 다음 다시 연결해 주세요.",
  email_exists: "가입한 이메일이에요. 기존 계정으로 연결해 주세요.",
  user_already_exists: "가입한 이메일이에요. 기존 계정으로 연결해 주세요.",
  weak_password: "더 안전한 비밀번호를 사용해 주세요.",
  same_password: "이전과 다른 비밀번호를 사용해 주세요.",
  over_request_rate_limit: "요청이 많아요. 잠시 뒤 다시 시도해 주세요.",
  over_email_send_rate_limit: "이메일을 여러 번 보냈어요. 잠시 뒤 다시 시도해 주세요.",
  otp_expired: "인증번호나 링크를 확인하고 만료됐다면 다시 요청해 주세요.",
  oauth_failed: "인증을 완료하지 못했어요. 다시 시도해 주세요.",
  unsupported: "소셜 계정 연결은 기기에 설치한 무비모 앱에서 이용할 수 있어요.",
  timeout: "인증 시간이 지났어요. 다시 시도해 주세요.",
  cancel: "계정 연결을 취소했어요.",
  invalid_archive: "저장된 기록을 확인할 수 없어 백업을 멈췄어요.",
  backup_target_changed: "이전에 백업을 시작한 계정으로 다시 연결해 주세요.",
  backup_log_conflict: "같은 기록이 다른 기기에서 바뀌었어요. 기존 기록을 보존하기 위해 백업을 멈췄어요.",
  backup_unconfirmed: "백업을 확인하지 못했어요. 기기 기록은 남아 있어요. 같은 계정으로 다시 시도해 주세요.",
  device_archive_conflict: "기기 기록이 바뀌었어요. 계정 연결을 다시 시작해 주세요.",
  ARCHIVE_CONFLICT: "다른 기기에서 기록을 저장했어요. 백업을 다시 눌러 최신 기록과 합쳐 주세요.",
  ARCHIVE_TOO_LARGE: "기록이 많아 한 번에 백업할 수 없어요. 기기 기록은 그대로 남아 있어요.",
  invalid_email: "이메일 주소를 확인해 주세요.",
  invalid_password: "비밀번호를 8자 이상 입력하고 확인란에도 똑같이 입력해 주세요.",
  nickname_required: "닉네임을 입력해 주세요.",
  nickname_taken: "이미 사용 중인 닉네임이에요.",
  nickname_check: "닉네임을 확인할 수 없어요. 다시 시도해 주세요.",
};

export function authMessage(error: unknown) {
  const code = failureCode(error);
  return messages[code] ?? "계정을 연결하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.";
}
