// A key can contain user-controlled IDs. Only translate the application prefix.
export function legacyStorageKey(key: string): string {
  return key.replace(/^moviemo(?=[.:-])/, "scenelog");
}

// Reads stay side-effect free, including React snapshots and backup downloads.
export function readStoredValue(storage: Pick<Storage, "getItem">, key: string) {
  return storage.getItem(key) ?? storage.getItem(legacyStorageKey(key));
}

export function removeStoredValue(storage: Pick<Storage, "removeItem">, key: string) {
  // Remove the fallback first so an interrupted delete cannot restore an older draft.
  storage.removeItem(legacyStorageKey(key));
  storage.removeItem(key);
}

export function listStoredKeys(keys: string[], prefix: string): string[] {
  const matches = new Set<string>();
  for (const key of keys) {
    const currentKey = key.replace(/^scenelog(?=[.:-])/, "moviemo");
    if (currentKey === prefix || currentKey.startsWith(`${prefix}:`)) {
      matches.add(currentKey);
    }
  }
  return [...matches];
}
