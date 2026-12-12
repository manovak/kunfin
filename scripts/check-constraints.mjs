// The CONSTRAINTS.md checks no standard tool covers (`npm run check:constraints`, part of `npm run check`):
//   G1 the personal-data register matches the migrations   G3 no real personal data in the repo
//   G4 a file's content is read only behind the access check   G5 every file route checks the sign-in first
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
// The database's migrations (db/migrations), in order.
const migrations = files.filter((p) => /^db\/migrations\/.+\.sql$/.test(p)).sort();
const code = files.filter((p) => (/^(app|components|lib)\/.+\.tsx?$/.test(p) || p === "proxy.ts") && !p.endsWith(".test.ts"));

// G1: every column of every table, replayed from the migrations in order.
const columns = new Map();
for (const path of migrations) {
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

// G3: no real personal data in the repo. Allowed: the fake OIBs, fake phone numbers and placeholder addresses listed in
// CONSTRAINTS.md.
const listed = (label, pattern) => new Set([...(new RegExp(`${label}[^\\n]*`).exec(constraints)?.[0] ?? "").matchAll(pattern)].map((m) => m[0].toLowerCase()));
const fakeOibs = listed("Fake OIBs allowed", /\b\d{11}\b/g);
// The UK's fiction range, +44 7700 900000 to 900999, while CONSTRAINTS.md allows it (Fake phone numbers allowed).
const fictionPhone = listed("Fake phone numbers allowed", /\+44 7700 900\d{3}/g).size > 0 ? /^\+447700900\d{3}$/ : /^$/;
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
  // Any grouping (+44 7700 900123, +44-7700-900-123, +447700900123): a + and 8 to 15 digits, the E.164 range. A \+ is
  // a regular expression, not a number.
  for (const m of body.matchAll(/(?<!\\)\+\d(?:[ -]?\d){7,14}\b/g)) {
    if (!fictionPhone.test(m[0].replace(/[ -]/g, ""))) fail("G3 no real personal data", `${path}:${lineOf(body, m.index)} has a phone number`);
  }
}

// G4: a stored file's content is read only in lib/data/files.ts, where every read checks the login and the company.
const FILE_DOOR = "lib/data/files.ts";
for (const path of code) {
  if (path === FILE_DOOR) continue;
  const body = read(path);
  for (const m of body.matchAll(/selectFrom\(\s*"stored_file"\s*\)[^;]*?\.(selectAll|select)\(([^)]*)\)/g)) {
    if (m[1] === "selectAll" || /\bcontent\b/.test(m[2])) fail("G4 files behind the access check", `${path}:${lineOf(body, m.index)} reads a file's content outside ${FILE_DOOR}`);
  }
}

// G5: every route that sends a file (fileResponse) asks who is signed in first and answers 401 without them, and
// fileResponse keeps the file out of shared caches.
let fileRoutes = 0;
for (const path of code) {
  if (path === "lib/file-response.ts") continue;
  const body = read(path);
  const send = body.search(/\bfileResponse\(/);
  if (send < 0) continue;
  fileRoutes++;
  const guard = body.search(/if \(!actor\) return new Response\([^)]*status: 401/);
  if (guard < 0 || guard > send) fail("G5 file routes check the sign-in", `${path}:${lineOf(body, send)} sends a file without first answering 401 to someone not signed in`);
}
if (!read("lib/file-response.ts").includes('"Cache-Control": "private, no-store"')) fail("G5 file routes check the sign-in", 'lib/file-response.ts must send "Cache-Control": "private, no-store"');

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
  `CONSTRAINTS.md: all pass (G1 ${checkedColumns} personal-data-like columns, G3 ${files.length} files, G4 ${code.length} code files, G5 ${fileRoutes} file routes, D5 ${arbitrary} arbitrary values)`,
);
for (const note of notes) console.log(`  note: ${note}`);
