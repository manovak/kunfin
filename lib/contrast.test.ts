import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Text/background pairs that must stay readable: WCAG AA, 4.5:1 for normal text.
const PAIRS = [
  ["ink", "canvas"],
  ["ink", "surface"],
  ["ink", "surface-2"],
  ["muted", "canvas"],
  ["muted", "surface"],
  ["muted", "surface-2"],
  ["on-primary", "primary"],
  ["brand", "surface"],
  ["brand", "canvas"],
  ["on-brand", "brand"],
  ["on-brand-soft", "brand-soft"],
  // Coming up's highlighted lines: text on soft blue and soft red, and their white chips.
  ["ink", "brand-soft"],
  ["muted", "brand-soft"],
  ["ink", "danger-soft"],
  ["muted", "danger-soft"],
  ["danger", "danger-soft"],
  ["on-brand-soft", "surface"],
  ["danger", "surface"],
  ["danger", "canvas"],
  ["on-danger-soft", "danger-soft"],
  ["on-planned-soft", "planned-soft"],
  ["on-home-soft", "home-soft"],
  ["on-good-soft", "good-soft"],
  ["on-photo", "shade"],
  ["qr-ink", "qr-paper"],
  // A company's initials in the rail.
  ["on-company", "company-1"],
  ["on-company", "company-2"],
  ["on-company", "company-3"],
  ["on-company", "company-4"],
  ["on-company", "company-5"],
  // The rail's red count of what needs you.
  ["on-primary", "danger"],
] as const;

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const tokens = new Map<string, [string, string]>();
for (const m of css.matchAll(/--([a-z0-9-]+):\s*light-dark\((#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)/g)) {
  tokens.set(m[1], [m[2], m[3]]);
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test("contrast formula matches known values", () => {
  assert.equal(contrast("#000000", "#ffffff").toFixed(1), "21.0");
  assert.equal(contrast("#777777", "#ffffff").toFixed(2), "4.48");
});

for (const [mode, index] of [["light", 0], ["dark", 1]] as const) {
  test(`${mode} theme: every text/background pair is at least 4.5:1`, () => {
    for (const [fg, bg] of PAIRS) {
      const f = tokens.get(fg)?.[index];
      const b = tokens.get(bg)?.[index];
      assert.ok(f && b, `missing token --${fg} or --${bg} in globals.css`);
      const ratio = contrast(f, b);
      assert.ok(ratio >= 4.5, `${mode}: --${fg} on --${bg} is only ${ratio.toFixed(2)}:1`);
    }
  });
}
