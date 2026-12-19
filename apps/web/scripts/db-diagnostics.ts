import { getSystemErrorMap } from "node:util";

export type DatabaseStage =
  | "load-environment"
  | "connection-config"
  | "load-migrations"
  | "connect"
  | "check-schema"
  | "apply-migrations"
  | "close-pool";

const systemErrorCodes = new Set(
  Array.from(getSystemErrorMap().values(), ([code]) => code),
);
const passwordHint = "DB 비밀번호 인증 실패. DATABASE_URL의 비밀번호와 URL 인코딩을 확인하세요.";
const timeoutHint = "DB 연결 시간이 초과되었습니다. 프로젝트 상태와 네트워크를 확인하세요.";
const connectionResetHint = "DB 연결이 끊겼습니다. 프로젝트와 네트워크 상태를 확인하세요.";
const errorHints = new Map<string, string>([
  ["28P01", passwordHint],
  ["28000", "DB 인증 실패. 연결 계정과 프로젝트 설정을 확인하세요."],
  ["42501", "DB 권한 부족. 해당 작업에 사용하는 연결 계정의 권한을 확인하세요."],
  ["ENOTFOUND", "DB 호스트를 찾지 못했습니다. 연결 주소와 네트워크를 확인하세요."],
  ["EAI_AGAIN", "DB 주소의 DNS 조회에 실패했습니다. 네트워크와 DNS 상태를 확인하세요."],
  ["ECONNREFUSED", "DB 연결이 거절되었습니다. 프로젝트 상태와 연결 주소·포트를 확인하세요."],
  ["ECONNRESET", connectionResetHint],
  ["ETIMEDOUT", timeoutHint],
  ["ENETUNREACH", "DB 네트워크에 연결할 수 없습니다. 연결 주소와 네트워크를 확인하세요."],
  ["EHOSTUNREACH", "DB 호스트에 연결할 수 없습니다. 연결 주소와 네트워크를 확인하세요."],
  ["SELF_SIGNED_CERT_IN_CHAIN", "DB 인증서를 검증하지 못했습니다. 신뢰할 CA 인증서를 확인하세요."],
  ["DEPTH_ZERO_SELF_SIGNED_CERT", "DB 인증서를 검증하지 못했습니다. 신뢰할 CA 인증서를 확인하세요."],
  ["UNABLE_TO_VERIFY_LEAF_SIGNATURE", "DB 인증서 체인을 검증하지 못했습니다. CA 인증서를 확인하세요."],
  ["UNABLE_TO_GET_ISSUER_CERT_LOCALLY", "DB 발급자 인증서를 검증하지 못했습니다. CA 인증서를 확인하세요."],
  ["CERT_HAS_EXPIRED", "DB 인증서가 만료되었습니다. 프로젝트 인증서를 확인하세요."],
  ["CERT_NOT_YET_VALID", "DB 인증서가 아직 유효하지 않습니다. 인증서와 시스템 시간을 확인하세요."],
  ["ERR_TLS_CERT_ALTNAME_INVALID", "DB 인증서와 연결 호스트가 일치하지 않습니다."],
  ["ERR_INVALID_URL", "DB 연결 URL을 읽을 수 없습니다. DATABASE_URL의 형식과 URL 인코딩을 확인하세요."],
  ["57014", "DB 작업이 취소되었습니다. 실행 시간 제한과 DB 상태를 확인하세요."],
  ["53300", "DB 연결 수 한도를 초과했습니다. Pooler와 연결 수를 확인하세요."],
]);

const stageHints: Record<DatabaseStage, string> = {
  "load-environment": "환경 변수 파일을 확인하세요.",
  "connection-config": "DATABASE_URL 설정과 URL 형식을 확인하세요.",
  "load-migrations": "db/migrations 디렉터리와 파일 읽기 권한을 확인하세요.",
  connect: "DB의 프로젝트 상태, 연결 주소, 네트워크와 인증 설정을 확인하세요.",
  "check-schema": "조회 권한과 DB 마이그레이션 이력을 확인하세요.",
  "apply-migrations": "마이그레이션 이력·권한·SQL을 확인하세요.",
  "close-pool": "DB 연결 종료 상태를 확인하세요.",
};

function isSafeErrorCode(code: unknown): code is string {
  if (typeof code !== "string" || code !== code.trim()) return false;
  // SQLSTATE, Node 오류 코드 형식 및 알려진 시스템·TLS 코드만 표시한다.
  return /^[A-Z0-9]{5}$/.test(code)
    || /^ERR_[A-Z][A-Z0-9_]{2,59}$/.test(code)
    || systemErrorCodes.has(code)
    || errorHints.has(code);
}

/** Error 자체나 메시지·스택·상세 필드는 로그로 보내지 않는다. */
export function formatDatabaseFailure(stage: DatabaseStage, error: unknown): string[] {
  const errorCodes = new Set<string>();
  const hints = new Set<string>();
  const pendingErrors: unknown[] = [error];
  const inspectedErrors = new Set<object>();
  const maxInspectedErrors = 12;

  // AggregateError와 cause에 실제 네트워크 코드가 있는 경우도 진단한다.
  while (pendingErrors.length > 0 && inspectedErrors.size < maxInspectedErrors) {
    const currentError = pendingErrors.shift();
    if (!currentError || typeof currentError !== "object" || inspectedErrors.has(currentError)) {
      continue;
    }
    inspectedErrors.add(currentError);

    if ("code" in currentError && isSafeErrorCode(currentError.code)) {
      errorCodes.add(currentError.code);
      const hint = errorHints.get(currentError.code);
      if (hint) hints.add(hint);
    }

    const message = currentError instanceof Error && typeof currentError.message === "string"
      ? currentError.message
      : "";
    if (/SASL.*signature|password authentication failed/i.test(message)) {
      hints.add(passwordHint);
    } else if (/tenant or user not found/i.test(message)) {
      hints.add("Pooler 계정을 찾지 못했습니다. Connect에서 복사한 주소와 사용자 이름을 확인하세요.");
    } else if (/connection timeout|timeout exceeded|timed out/i.test(message)) {
      hints.add(timeoutHint);
    } else if (/connection terminated unexpectedly/i.test(message)) {
      hints.add(connectionResetHint);
    }

    if ("cause" in currentError) {
      pendingErrors.push(currentError.cause);
    }
    if ("errors" in currentError && Array.isArray(currentError.errors)) {
      pendingErrors.push(...currentError.errors.slice(0, maxInspectedErrors));
    }
  }

  const codes = [...errorCodes].join(", ") || "UNKNOWN";
  let errorType = "UnknownError";
  if (error instanceof AggregateError) {
    errorType = "AggregateError";
  } else if (error instanceof Error) {
    errorType = "Error";
  }
  return [
    `DB 작업 실패 [stage=${stage}, code=${codes}, type=${errorType}]`,
    ...(hints.size > 0 ? hints : [stageHints[stage]]),
    "상세 안내: docs/database.md",
  ];
}
