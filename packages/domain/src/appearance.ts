export const appearanceModes = ["system", "light", "dark"] as const;
export type AppearanceMode = (typeof appearanceModes)[number];

export const appearanceStorageKey = "moviemo:appearance:v1";
export const defaultAppearance: AppearanceMode = "system";

export function parseAppearanceMode(value: string | null | undefined): AppearanceMode {
  if (value === "light" || value === "dark") return value;
  return defaultAppearance;
}
