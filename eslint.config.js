// @ts-check
import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/", "coverage/", "node_modules/"] },
  js.configs.recommended,
  {
    files: ["**/*.ts"],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    // The library imports only zod (CLAUDE.md rule 3). Anything else, including node: built-ins
    // and platform SDKs, must go through an interface.
    files: ["src/**/*.ts"],
    ignores: ["src/**/*.test.ts"],
    rules: {
      // Node-only globals type-check (tsconfig has Node's types) but don't exist on every runtime.
      "no-restricted-globals": [
        "error",
        ...[
          "process",
          "Buffer",
          "require",
          "module",
          "__dirname",
          "__filename",
          "global",
          "setImmediate",
        ].map((name) => ({
          name,
          message: "Node-only. The library must run on any runtime with fetch and Intl.",
        })),
      ],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^(?!zod$|\\.{1,2}/)",
              message:
                "The library imports only zod and its own files. Use an interface (docs/design.md).",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["**/*.js", "**/*.mjs"],
    languageOptions: {
      globals: { process: "readonly", console: "readonly", URL: "readonly", Response: "readonly" },
    },
  },
);
