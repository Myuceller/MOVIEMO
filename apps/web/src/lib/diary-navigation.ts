export function isDiaryMonth(value: string | null | undefined): value is string {
  return typeof value === "string" && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value);
}

export function readDiaryMonthFromUrl(url: URL, currentMonth: string) {
  const requestedMonth = url.searchParams.get("month");
  return isDiaryMonth(requestedMonth) ? requestedMonth : currentMonth;
}

export function buildDiaryMonthUrl(currentUrl: URL, selectedMonth: string, currentMonth: string) {
  const nextUrl = new URL(currentUrl);
  if (selectedMonth === currentMonth) {
    nextUrl.searchParams.delete("month");
  } else {
    nextUrl.searchParams.set("month", selectedMonth);
  }
  return nextUrl;
}
