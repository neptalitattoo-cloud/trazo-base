import js from "@eslint/js";
import ts from "typescript-eslint";
export default [
  {
    ignores: [
      "dist/**",
      ".cache/**",
      "test-results/**",
      "playwright-report/**",
    ],
  },
  js.configs.recommended,
  {
    files: ["e2e/**/*.mjs"],
    languageOptions: {
      globals: {
        Buffer: "readonly",
        Headers: "readonly",
        Request: "readonly",
        Response: "readonly",
        fetch: "writable",
      },
    },
  },
  ...ts.configs.recommended,
];
