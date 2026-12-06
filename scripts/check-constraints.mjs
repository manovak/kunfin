// The CONSTRAINTS.md checks no standard tool covers (`npm run check:constraints`, part of `npm run check`):
//   G1 the personal-data register matches the migrations   G3 no real personal data in the repo
//   G4 storage buckets stay private   G5 signed file links stay short   G6 server functions run in the EU
//   D5 the arbitrary-value count does not grow
// It prints the rule and the location, never the matched value (that may be personal data). Exit 0 = pass, 1 = fail.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const failures = [];
const notes = [];
const fail = (rule, where) => failures.push(`${rule}: ${where}`);
const read = (path) => readFileSync(path, "utf8");
const lineOf = (body, index) => body.slice(0, index).split("\n").length;
const constraints = read("CONSTRAINTS.md");
// Committed files plus new ones not committed yet (ignored files such as .env.local stay out).
const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean);
const migrations = files.filter((p) => /^supabase\/migrations\/.+\.sql$/.test(p)).sort();
// The MySQL/MariaDB migrations (db/migrations), read for G1 as well: a table's columns are those of either.
const dbMigrations = files.filter((p) => /^db\/migrations\/.+\.sql$/.test(p)).sort();
const code = files.filter((p) => (/^(app|components|lib)\/.+\.tsx?$/.test(p) || p === "proxy.ts") && !p.endsWith(".test.ts"));

// G1: every column of every table, replayed from the migrations in order.
const columns = new Map();
for (const path of migrations) {
  const sql = read(path).replace(/--.*$/gm, "");
  for (const m of sql.matchAll(/create table (?:if not exists )?public\.(\w+)\s*\(([\s\S]*?)\n\);/g)) {
    const set = new Set();
    for (const line of m[2].split("\n")) {
      const column = /^\s*([a-z_][a-z0-9_]*)\s+(uuid|text|varchar|integer|bigint|smallint|numeric|boolean|date|timestamptz|timestamp|jsonb|json)\b/.exec(line);
      if (column) set.add(column[1]);
    }
    columns.set(m[1], set);
  }
  for (const m of sql.matchAll(/alter table (?:only )?public\.(\w+)\s([\s\S]*?);/g)) {
    const set = columns.get(m[1]) ?? new Set();
    for (const c of m[2].matchAll(/add column (?:if not exists )?(\w+)/g)) set.add(c[1]);
    for (const c of m[2].matchAll(/drop column (?:if exists )?(\w+)/g)) set.delete(c[1]);
    for (const c of m[2].matchAll(/rename column (\w+) to (\w+)/g)) if (set.delete(c[1])) set.add(c[2]);
    columns.set(m[1], set);
  }
}
for (const path of dbMigrations) {
  const sql = read(path).replace(/--.*$/gm, "");
  for (const m of sql.matchAll(/create table (?:if not exists )?(\w+)\s*\(([\s\S]*?)\n\)\s*engine/g)) {
    const set = columns.get(m[1]) ?? new Set();
    for (const line of m[2].split("\n")) {
      const column = /^\s*`?([a-z_][a-z0-9_]*)`?\s+(varchar|char|text|longtext|json|int|integer|bigint|smallint|tinyint|decimal|boolean|date|datetime|timestamp)\b/.exec(line);
      if (column) set.add(column[1]);
    }
    columns.set(m[1], set);
  }
  for (const m of sql.matchAll(/alter table (\w+)\s([\s\S]*?);/g)) {
    const set = columns.get(m[1]) ?? new Set();
    for (const c of m[2].matchAll(/add column (?:if not exists )?`?(\w+)`?/g)) set.add(c[1]);
    for (const c of m[2].matchAll(/drop column (?:if exists )?`?(\w+)`?/g)) set.delete(c[1]);
    for (const c of m[2].matchAll(/rename column `?(\w+)`? to `?(\w+)`?/g)) if (set.delete(c[1])) set.add(c[2]);
    columns.set(m[1], set);
  }
}
const register = new Set([...constraints.matchAll(/^\|\s*`(\w+\.\w+)`\s*\|/gm)].map((m) => m[1]));
// Names that usually mean a person; any column like this needs a decision in the register, whatever its table.
const PERSON_LIKE = /(^|_)(name|first_name|last_name|phone|mobile|email|oib|address|street|birth|dob|iban|passport|id_card|nationality|gender)(_|$)/;
const TENANT_TECHNICAL = new Set(["id", "lease_id", "created_at", "removed_at"]);
let checkedColumns = 0;
for (const [table, set] of columns) {
  for (const column of set) {
    const key = `${table}.${column}`;
    if ((table === "tenant" && !TENANT_TECHNICAL.has(column)) || PERSON_LIKE.test(column)) {
      checkedColumns++;
      if (!register.has(key)) fail("G1 personal-data register", `${key} is not in the register in CONSTRAINTS.md (a new personal-data field needs the owner's approval)`);
    }
  }
}
for (const key of register) {
  const [table, column] = key.split(".");
  if (!columns.get(table)?.has(column)) fail("G1 personal-data register", `${key} is in the register but not in the database (remove the row)`);
}

// G3: no real personal data in the repo. Allowed: the fake OIBs and placeholder addresses listed in CONSTRAINTS.md.
const listed = (label, pattern) => new Set([...(new RegExp(`${label}[^\\n]*`).exec(constraints)?.[0] ?? "").matchAll(pattern)].map((m) => m[0].toLowerCase()));
const fakeOibs = listed("Fake OIBs allowed", /\b\d{11}\b/g);
const placeholderEmails = listed("Placeholder addresses allowed", /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi);
const PLACEHOLDER_DOMAIN = /(^|\.)(example\.(com|org|net)|invalid|test|localhost)$/;
// The OIB check digit (ISO 7064, MOD 11,10), as in lib/validate.ts.
const validOib = (s) => {
  let a = 10;
  for (let i = 0; i < 10; i++) {
    a = (a + Number(s[i])) % 10 || 10;
    a = (a * 2) % 11;
  }
  return (11 - a) % 10 === Number(s[10]);
};
for (const path of files) {
  if (path === "package-lock.json") continue;
  let body;
  try {
    body = read(path);
  } catch {
    continue; // deleted in the working tree
  }
  if (body.includes("\0")) continue; // binary
  for (const m of body.matchAll(/\b\d{11}\b/g)) {
    if (validOib(m[0]) && !fakeOibs.has(m[0])) fail("G3 no real personal data", `${path}:${lineOf(body, m.index)} has what looks like a real OIB`);
  }
  for (const m of body.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) {
    const email = m[0].toLowerCase();
    if (!PLACEHOLDER_DOMAIN.test(email.split("@")[1]) && !placeholderEmails.has(email)) fail("G3 no real personal data", `${path}:${lineOf(body, m.index)} has an email address`);
  }
  for (const m of body.matchAll(/\+\d{3}[ -]?\d{2}[ -]?\d{3}[ -]?\d{3,4}\b/g)) fail("G3 no real personal data", `${path}:${lineOf(body, m.index)} has a phone number`);
}

// G4: buckets are created private and never made public.
for (const path of migrations) {
  const sql = read(path).replace(/--.*$/gm, "");
  for (const m of sql.matchAll(/insert into storage\.buckets[\s\S]*?;/g)) {
    if (/values\s*\(\s*'[^']*'\s*,\s*'[^']*'\s*,\s*(\w+)/.exec(m[0])?.[1] !== "false") fail("G4 private files", `${path}:${lineOf(sql, m.index)} creates a bucket that is not private`);
  }
  for (const m of sql.matchAll(/update storage\.buckets[\s\S]*?;/g)) {
    if (/\bpublic\s*=\s*true/.test(m[0])) fail("G4 private files", `${path}:${lineOf(sql, m.index)} makes a bucket public`);
  }
}

// G5: signed links last at most 60 s for one document, 600 s for the backup's batch; the lifetime is a plain number.
let links = 0;
for (const path of code) {
  const body = read(path);
  for (const m of body.matchAll(/createSignedUrl(s?)\(([^;]*?)\)/g)) {
    links++;
    const seconds = m[2].split(",")[1]?.trim() ?? "";
    const limit = m[1] ? 600 : 60;
    if (!/^\d+$/.test(seconds) || Number(seconds) > limit) fail("G5 short links", `${path}:${lineOf(body, m.index)} must give a lifetime of at most ${limit} seconds, written as a number`);
  }
}

// G6: the server functions that render tenant data run in the EU. Other hosts ignore vercel.json.
const EU_REGIONS = new Set(["fra1", "cdg1", "dub1", "arn1"]); // Frankfurt, Paris, Dublin, Stockholm
let regions = [];
try {
  regions = JSON.parse(read("vercel.json")).regions ?? [];
} catch {
  // missing or not valid JSON: reported below
}
if (regions.length === 0 || regions.some((r) => !EU_REGIONS.has(r))) {
  fail("G6 EU processing", `vercel.json must set "regions" to EU regions only (${[...EU_REGIONS].join(", ")})`);
}

// D5: arbitrary values in class names (rounded-[28px]) may not grow. Variants such as has-[:checked]: don't count.
let arbitrary = 0;
for (const path of code) arbitrary += [...read(path).matchAll(/(?<![\w-])[a-z][a-z0-9-]*-\[[^\]\s"'`]+\](?!:)/g)].length;
const recorded = Number(/^\|\s*Arbitrary Tailwind values[^|]*\|\s*(\d+)/m.exec(constraints)?.[1] ?? NaN);
if (Number.isNaN(recorded)) fail("D5 arbitrary values", "no recorded count in CONSTRAINTS.md");
else if (arbitrary > recorded) fail("D5 arbitrary values", `${arbitrary} in the code, more than the ${recorded} recorded (use a token instead)`);
else if (arbitrary < recorded) notes.push(`D5: ${arbitrary} arbitrary values, below the recorded ${recorded}: lower the number in CONSTRAINTS.md`);

if (failures.length > 0) {
  console.error(`CONSTRAINTS.md: ${failures.length} failing\n${failures.map((f) => `  - ${f}`).join("\n")}`);
  process.exit(1);
}
console.log(
  `CONSTRAINTS.md: all pass (G1 ${checkedColumns} personal-data-like columns, G3 ${files.length} files, G4 ${migrations.length} migrations, G5 ${links} signed links, G6 regions ${regions.join(", ")}, D5 ${arbitrary} arbitrary values)`,
);
for (const note of notes) console.log(`  note: ${note}`);
