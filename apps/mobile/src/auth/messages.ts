import { failureCode } from "./recovery";

const messages: Record<string, string> = {
  insecure_origin: "로그인하려면 앱 서버를 HTTPS 주소로 설정해 주세요.",
  supabase_not_configured: "이 빌드와 연결된 서버에서 로그인 설정을 확인할 수 없어요.",
  session_storage_unavailable: "기기에 저장된 계정을 읽거나 저장할 수 없어요. 잠금을 해제한 뒤 다시 시도해 주세요.",
  account_changed: "사용 중인 계정이 바뀌었어요. 화면을 닫고 다시 열어 주세요.",
  merge_pending: "연동 결과를 확인할 수 없어요. 같은 계정으로 다시 시도해 주세요.",
  merge_failed: "기록을 합치지 못했어요. 계정을 확인하고 다시 시도해 주세요.",
  merge_conflict: "다른 계정에 합친 기록이에요. 처음 연동한 계정으로 로그인해 주세요.",
  manual_linking_disabled: "직접 연동이 꺼져 있어요. 기존 계정으로 로그인해 기록을 합칠 수 있어요.",
  link_failed: "연동이 완료되지 않았어요. 가입한 적이 있다면 ‘기존 계정으로 로그인’을 이용해 주세요.",
  identity_already_exists: "이미 연결된 계정이에요. 기존 계정으로 로그인해 주세요.",
  invalid_credentials: "이메일 또는 비밀번호를 확인해 주세요.",
  email_not_confirmed: "가입 확인을 마친 다음 다시 로그인해 주세요.",
  email_exists: "가입한 이메일이에요. 로그인해 주세요.",
  user_already_exists: "가입한 이메일이에요. 로그인해 주세요.",
  weak_password: "더 안전한 비밀번호를 사용해 주세요.",
  same_password: "이전과 다른 비밀번호를 사용해 주세요.",
  over_request_rate_limit: "요청이 많아요. 잠시 뒤 다시 시도해 주세요.",
  over_email_send_rate_limit: "이메일을 여러 번 보냈어요. 잠시 뒤 다시 시도해 주세요.",
  otp_expired: "인증번호나 링크를 확인하고 만료됐다면 다시 요청해 주세요.",
  oauth_failed: "인증을 완료하지 못했어요. 다시 시도해 주세요.",
  unsupported: "소셜 로그인은 기기에 설치한 무비모 앱에서 이용할 수 있어요.",
  timeout: "인증 시간이 지났어요. 다시 시도해 주세요.",
  cancel: "로그인을 취소했어요.",
  invalid_email: "이메일 주소를 확인해 주세요.",
  invalid_password: "비밀번호를 8자 이상 입력하고 확인란에도 똑같이 입력해 주세요.",
  nickname_required: "닉네임을 입력해 주세요.",
  nickname_taken: "이미 사용 중인 닉네임이에요.",
  nickname_check: "닉네임을 확인할 수 없어요. 다시 시도해 주세요.",
};

export function authMessage(error: unknown) {
  const code = failureCode(error);
  return messages[code] ?? "로그인에 연결하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.";
}
