// ESLint for CONSTRAINTS.md: the project's own rules (eslint.config.mjs, unchanged) plus the GDPR and design-system
// rules. Kept in its own file so eslint.config.mjs stays as it is (a config-protection hook guards it).
// Run with `npm run lint:constraints` (part of `npm run check`).
import { defineConfig } from "eslint/config";
import base from "./eslint.config.mjs";

// Design system: colours come only from the tokens in app/globals.css (light and dark), never as raw values or
// Tailwind's own palette (bg-red-500, text-white …).
const RAW_COLOUR = "#[0-9a-fA-F]{3,8}\\b|\\b(rgba?|hsla?|oklch|oklab)\\(";
const PALETTE =
  "\\b(bg|text|border|ring|outline|fill|stroke|from|via|to|accent|decoration|divide|shadow|caret|placeholder)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(-[0-9]{2,3})?\\b";
const TOKENS_ONLY = "Design system (CONSTRAINTS.md D1): use a colour token from app/globals.css (bg-primary, text-muted …).";
const inStrings = (pattern) => [
  { selector: `Literal[value=/${pattern}/]`, message: TOKENS_ONLY },
  { selector: `TemplateElement[value.raw=/${pattern}/]`, message: TOKENS_ONLY },
];
const ONE_FONT = "Design system (CONSTRAINTS.md D4): one font, IBM Plex Sans, loaded in app/layout.tsx.";
const FONTS = ["next/font/google", "next/font/local"].map((name) => ({ name, message: ONE_FONT }));
// Access (docs/security.md): the database is reached only through lib/data/, whose functions check the signed-in
// person's role for each row's company. Its client and drivers are imported nowhere else.
const ONE_DOOR = "Access (docs/security.md): read and write data through a function in lib/data/, which checks the person's role.";
const DATABASE = [{ regex: "(^|/)db/client(\\.ts)?$", message: ONE_DOOR }, { group: ["kysely", "kysely/*", "mysql2", "mysql2/*"], message: ONE_DOOR }];
// Accessibility (A1): the jsx-a11y plugin that eslint.config.mjs already loads (with eslint-config-next), all of its
// strict rules instead of the few Next.js turns on.
const jsxA11y = base.find((config) => config.plugins?.["jsx-a11y"])?.plugins["jsx-a11y"];
if (!jsxA11y) throw new Error("eslint.config.mjs no longer loads eslint-plugin-jsx-a11y (CONSTRAINTS.md A1).");

export default defineConfig([
  ...base,
  {
    files: ["app/**/*.{ts,tsx}", "components/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}", "proxy.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      // GDPR (G2): server logs sit outside the app's access rules, so nothing is logged from app code.
      "no-console": "error",
      // Design system (D1, D3, D4).
      "no-restricted-syntax": ["error", ...inStrings(RAW_COLOUR), ...inStrings(PALETTE)],
      "react/forbid-dom-props": ["error", { forbid: [{ propName: "style", message: "Design system (CONSTRAINTS.md D3): use token classes, not inline styles." }] }],
      "no-restricted-imports": ["error", { paths: FONTS, patterns: DATABASE }],
    },
  },
  { files: ["app/layout.tsx"], rules: { "no-restricted-imports": ["error", { patterns: DATABASE }] } },
  { files: ["lib/data/**/*.ts", "lib/db/**/*.ts"], rules: { "no-restricted-imports": ["error", { paths: FONTS }] } },
  { files: ["app/**/*.tsx", "components/**/*.tsx"], rules: jsxA11y.flatConfigs.strict.rules },
]);
