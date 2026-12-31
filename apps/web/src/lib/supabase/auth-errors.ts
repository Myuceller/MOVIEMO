import { defineMessage } from "@moviemo/i18n";

const timeoutMessage = defineMessage("인증 요청 시간이 초과됐어요. 다시 시도해 주세요.");
const fallbackMessage = defineMessage("인증을 완료하지 못했어요. 새로고침 후 다시 시도해 주세요.");

const messagesByCode: Record<string, string> = {
  supabase_not_configured: "Supabase 연결 설정이 필요합니다.",
  invalid_credentials: "이메일 또는 비밀번호를 확인해 주세요.",
  email_not_confirmed: "메일로 받은 인증번호를 입력해 주세요.",
  user_already_exists: "이미 가입한 이메일입니다. 로그인해 주세요.",
  email_exists: "이미 가입한 이메일입니다. 로그인해 주세요.",
  weak_password: "더 안전한 비밀번호를 입력해 주세요.",
  validation_failed: "입력한 이메일과 비밀번호를 확인해 주세요.",
  signup_disabled: "현재 회원가입을 사용할 수 없습니다.",
  provider_disabled: "이 로그인 방식이 아직 활성화되지 않았습니다.",
  email_provider_disabled: defineMessage("현재 이메일 로그인을 사용할 수 없어요."),
  captcha_failed: defineMessage("보안 확인에 실패했어요. 새로고침 후 다시 시도해 주세요."),
  request_timeout: timeoutMessage,
  over_request_rate_limit: "요청이 많습니다. 잠시 후 다시 시도해 주세요.",
  over_email_send_rate_limit: "이메일 전송이 많습니다. 잠시 후 다시 시도해 주세요.",
  email_address_not_authorized: "개발용 이메일 발송이 제한되어 있습니다. Supabase의 SMTP 설정을 확인해 주세요.",
  flow_state_not_found: "인증을 요청했던 브라우저에서 링크를 열거나 다시 요청해 주세요.",
  flow_state_expired: "인증 링크가 만료되었습니다. 다시 요청해 주세요.",
  otp_expired: "인증 링크가 만료되었거나 이미 사용되었습니다. 다시 요청해 주세요.",
  same_password: "기존과 다른 비밀번호를 입력해 주세요.",
};

export function authMessage(error: unknown): string {
  if (!error || typeof error !== "object") return fallbackMessage;
  const code = "code" in error ? error.code : undefined;
  if (typeof code === "string" && Object.hasOwn(messagesByCode, code)) return messagesByCode[code];

  const status = "status" in error && typeof error.status === "number" ? error.status : undefined;
  const name = "name" in error ? error.name : undefined;
  if (status === 429) return messagesByCode.over_request_rate_limit;
  if (status === 408 || name === "TimeoutError") return timeoutMessage;
  if (status !== undefined && status >= 500 && status < 600) {
    return defineMessage("인증 서버에 문제가 있어요. 잠시 후 다시 시도해 주세요.");
  }
  // Supabase는 HTTP 응답을 받지 못한 경우와 일부 5xx 응답에 같은 오류 이름을 쓴다.
  if (name === "AuthRetryableFetchError" && status === 0) {
    return defineMessage("인증 서버의 응답이 없어요. 네트워크 연결을 확인해 주세요.");
  }
  if (name === "AbortError") return defineMessage("인증 요청이 중단됐어요. 다시 시도해 주세요.");
  if (name === "QuotaExceededError") {
    return defineMessage("브라우저 저장 공간이 부족해요. 여유 공간을 확인해 주세요.");
  }
  if (name === "SecurityError") {
    return defineMessage("브라우저에서 접근을 차단했어요. 사이트 권한을 확인해 주세요.");
  }
  return fallbackMessage;
}
