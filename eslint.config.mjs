import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig([
  {
    files: ["packages/**/*.ts", "scripts/**/*.mjs"],
    extends: [tseslint.configs.recommended],
  },
]);
