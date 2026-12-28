export function readListLocation(hash: string) {
  const match = /^#(lists|saved-lists)(?:\/([a-z0-9-]{1,64}))?$/.exec(hash);
  if (!match) return null;
  return { saved: match[1] === "saved-lists", listId: match[2] || null };
}
