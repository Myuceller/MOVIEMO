import { defineConfig, globalIgnores } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores(["apps/mobile/{.expo,dist,ios,android}/**", "apps/mobile/expo-env.d.ts"]),
  {
    files: ["apps/mobile/**/*.{ts,tsx}", "packages/**/*.ts", "scripts/**/*.mjs"],
    extends: [tseslint.configs.recommended],
  },
  {
    files: ["apps/mobile/**/*.{ts,tsx}"],
    extends: [reactHooks.configs.flat.recommended],
  },
]);
