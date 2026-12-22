interface Watcher {
  id: string;
  name: string;
}

export function describeWatchers(watchers: Watcher[], members: Watcher[]) {
  if (!watchers.length) return "함께 본 사람 미등록";

  const isEveryone = members.length > 1
    && watchers.length === members.length
    && members.every((member) => watchers.some((watcher) => watcher.id === member.id));
  if (isEveryone) return "모두 함께";

  return watchers.map((watcher) => watcher.name).join(", ");
}

/** "12월 14일", with the year once it is not this one. */
export function formatWatchedDate(createdAt: string, now = new Date()) {
  const date = new Date(createdAt);
  const day = `${date.getMonth() + 1}월 ${date.getDate()}일`;
  return date.getFullYear() === now.getFullYear() ? day : `${date.getFullYear()}년 ${day}`;
}
