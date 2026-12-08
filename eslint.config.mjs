import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import tseslint from "typescript-eslint";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
      "max-len": [
        "warn",
        { code: 160, ignoreStrings: true, ignoreUrls: true, ignoreTemplateLiterals: true },
      ],
    },
  },
  // A promise returned without await inside try/catch escapes the catch: its error becomes a
  // bare 500 instead of the route's own answer (Academy playback, 8 Dec). Type-aware, so it
  // runs only on server code.
  {
    files: ["app/**/route.ts", "lib/server/**/*.ts", "worker/**/*.ts"],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    plugins: { "@typescript-eslint": tseslint.plugin },
    rules: { "@typescript-eslint/return-await": ["error", "in-try-catch"] },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "mobile/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
