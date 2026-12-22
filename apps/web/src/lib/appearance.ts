export const appearanceModes = ["system", "light", "dark"] as const;
export type AppearanceMode = (typeof appearanceModes)[number];

export const appearanceStorageKey = "moviemo:appearance:v1";
export const defaultAppearance: AppearanceMode = "system";

export function parseAppearanceMode(value: string | null | undefined): AppearanceMode {
  if (value === "light" || value === "dark") return value;
  return defaultAppearance;
}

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
