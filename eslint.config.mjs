import { defineConfig, globalIgnores } from "eslint/config";
import eslint from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import evalScope from "./scripts/lib/lint-eval-scope.mjs";

export default defineConfig([
  // Unpatched upstream build output is checked by exact provenance in scripts/lint.mjs.
  globalIgnores([".next/**", ".wrangler/**", "dist/**", "out/**", "src/still/vendor/**", "cloudflare.d.ts", "outputs/**", "test-results/**", "playwright-report/**", "coverage/**", "work/**"]),
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    ignores: ["src/still/engine/**/*.ts"],
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { ignoreRestSiblings: true, argsIgnorePattern: "^_" }],
    },
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
        ...globals.serviceworker,
      },
    },
  },
  {
    files: ["src/still/engine/**/*.ts"],
    languageOptions: {
      globals: {
        AbortController: "readonly",
        AbortSignal: "readonly",
        TextEncoder: "readonly",
        structuredClone: "readonly",
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { ignoreRestSiblings: true, argsIgnorePattern: "^_" }],
      "no-undef": "error",
      "no-restricted-globals": [
        "error",
        "window",
        "document",
        "localStorage",
        "sessionStorage",
        "fetch",
        "navigator",
        "process",
        "Buffer",
        "crypto",
        "caches",
        "indexedDB",
        "setTimeout",
        "setInterval",
        "globalThis",
        "self",
        "WebSocket",
        "XMLHttpRequest",
      ],
      "no-restricted-properties": [
        "error",
        {
          object: "Date",
          property: "now",
          message: "Inject a clock function (now: () => number) instead of calling Date.now() inside src/still/engine/.",
        },
      ],
    },
  },
  {
    files: ["src/still/engine/core.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ regex: ".*", message: "src/still/engine/core.ts must have zero imports." }] }],
    },
  },
  {
    files: ["src/still/engine/context.ts", "src/still/engine/async.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ regex: "^(?!\\./core\\.ts$).*", message: "Only ./core.ts may be imported from context.ts or async.ts." }] },
      ],
    },
  },
  {
    files: ["src/still/engine/index.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^(?!\\./(?:core|context|async)\\.ts$).*",
              message: "src/still/engine/index.ts may only re-export sibling engine modules.",
            },
          ],
        },
      ],
    },
  },
  { files: ['tests/**/*.{mjs,ts}'], plugins: { harness: { rules: { 'eval-scope': evalScope } } }, rules: { 'harness/eval-scope': 'error' } },
]);
