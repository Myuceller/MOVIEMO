import { appearanceModes, appearanceStorageKey, defaultAppearance } from "@moviemo/domain/appearance";

export * from "@moviemo/domain/appearance";

// Runs in the document head, before the saved appearance could flash during hydration.
export const appearanceInitializationScript = `(() => {
  let appearance = ${JSON.stringify(defaultAppearance)};
  try {
    const stored = localStorage.getItem(${JSON.stringify(appearanceStorageKey)});
    if (${JSON.stringify(appearanceModes)}.includes(stored)) appearance = stored;
  } catch {
    // Blocked storage still allows the system appearance.
  }
  document.documentElement.dataset.theme = appearance;
})();`;
