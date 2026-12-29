import { getTranslator, type Locale } from "@moviemo/i18n";

interface Watcher {
  id: string;
  name: string;
}

export function describeWatchers(
  watchers: Watcher[],
  members: Watcher[],
  t = getTranslator("ko"),
) {
  if (!watchers.length) return t("함께 본 사람 미등록");

  const isEveryone = members.length > 1
    && watchers.length === members.length
    && members.every((member) => watchers.some((watcher) => watcher.id === member.id));
  if (isEveryone) return t("모두 함께");

  return watchers.map((watcher) => watcher.name).join(", ");
}

/** "12월 14일", with the year once it is not this one. */
export function formatWatchedDate(createdAt: string, now = new Date(), locale: Locale = "ko") {
  const date = new Date(createdAt);
  if (locale === "en") {
    return date.toLocaleDateString(locale, {
      year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
      month: "short",
      day: "numeric",
    });
  }
  const day = `${date.getMonth() + 1}월 ${date.getDate()}일`;
  return date.getFullYear() === now.getFullYear() ? day : `${date.getFullYear()}년 ${day}`;
}
