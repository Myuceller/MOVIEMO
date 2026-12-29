// 현재 한국 표준시는 연중 UTC+9다. 과거 날짜의 시간대 변환에는 사용하지 않는다.
export const SEOUL_OFFSET_MS = 9 * 60 * 60 * 1000;

// 영화 편수와 원화 가격은 정수다. 첫 화면에서 로케일 데이터 전체를 초기화하지 않는다.
export function formatKoreanInteger(value: number) {
  if (!Number.isSafeInteger(value) || value < 0 || Object.is(value, -0)) {
    return value.toLocaleString("ko-KR");
  }
  if (value < 1000) return String(value);

  const digits = String(value);
  let grouped = "";
  let end = digits.length;
  while (end > 3) {
    grouped = "," + digits.slice(end - 3, end) + grouped;
    end -= 3;
  }
  return digits.slice(0, end) + grouped;
}
