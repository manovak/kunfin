import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { addDays } from "./lease-rules.ts";
import { demoData } from "./demo-data.ts";

// The demo's data is counted from today, so it must hold on any day: built for every day of two years (a leap day, month
// ends, New Year), each time checked against the rules the database and the app keep.
type Row = Record<string, unknown>;
const people = { admin: "a", owner: "o", editor: "e", viewer: "v" };
const s = (v: unknown) => String(v);

function problems(today: string): string[] {
  const { tables, files } = demoData(today, people);
  const out: string[] = [];
  // Every document and photo has its file, and a document is the property's own (a category) or one thing's (a link).
  const paths = new Set(files.map((f) => f.path));
  for (const d of (tables.document ?? []) as Row[]) {
    if (!paths.has(s(d.path))) out.push(`document ${s(d.name)} has no file`);
    const links = ["lease_id", "contract_id", "maintenance_id", "expense_id", "utility_id"].filter((k) => d[k] != null).length;
    if (links > 1 || (links === 0) !== (d.category != null)) out.push(`document ${s(d.name)}: a category or one link`);
  }
  for (const p of (tables.property ?? []) as Row[]) if (p.photo_path && !paths.has(s(p.photo_path))) out.push(`${s(p.street)}'s photo has no file`);
  const rows = (name: keyof typeof tables) => (tables[name] ?? []) as Row[];
  const unique = (name: keyof typeof tables, key: (r: Row) => string) => {
    const seen = new Set<string>();
    for (const r of rows(name)) {
      if (seen.has(key(r))) out.push(`${name}: twice ${key(r)}`);
      seen.add(key(r));
    }
  };
  const firstOfMonth = (name: keyof typeof tables, column: string) => {
    for (const r of rows(name)) if (r[column] != null && !s(r[column]).endsWith("-01")) out.push(`${name}.${column} ${s(r[column])} isn't a 1st`);
  };

  // Leases of a property never share a day; each starts with its first rent; months received are past and inside it.
  const leases = rows("lease");
  for (const p of rows("property")) {
    const own = leases.filter((l) => l.property_id === p.id).sort((a, b) => s(a.start_date).localeCompare(s(b.start_date)));
    for (let i = 1; i < own.length; i++) if (own[i - 1].end_date == null || s(own[i - 1].end_date) >= s(own[i].start_date)) out.push(`leases overlap at ${s(p.street)}`);
    const stays = rows("booking").filter((b) => b.property_id === p.id && b.cancelled_at == null).sort((a, b) => s(a.check_in).localeCompare(s(b.check_in)));
    for (let i = 1; i < stays.length; i++) if (s(stays[i - 1].check_out) > s(stays[i].check_in)) out.push(`bookings overlap at ${s(p.street)}`);
  }
  for (const l of leases) {
    const rents = rows("rent_period").filter((r) => r.lease_id === l.id).map((r) => s(r.valid_from)).sort();
    if (rents[0] !== l.start_date) out.push(`lease ${s(l.start_date)} starts without its rent`);
    if (l.end_date != null && s(l.end_date) < s(l.start_date)) out.push("lease ends before it starts");
    if (Number(l.deposit_returned_cents ?? 0) > Number(l.deposit_cents ?? 0)) out.push("more deposit returned than paid");
  }
  for (const r of rows("rent_payment")) {
    if (s(r.month) > today) out.push(`rent for ${s(r.month)} received ahead`);
    const l = leases.find((x) => x.id === r.lease_id);
    if (l && (s(r.month) < s(l.start_date).slice(0, 8) + "01" || (l.end_date != null && s(r.month) > s(l.end_date)))) out.push(`rent for ${s(r.month)} outside its lease`);
  }
  for (const b of rows("booking")) if (s(b.check_out) <= s(b.check_in)) out.push("a stay ends before it starts");
  for (const r of rows("reminder")) {
    if (s(r.starts_on) > s(r.due_on)) out.push(`reminder "${s(r.title)}" starts after it's due`);
    if (r.done_at && s(r.due_on) > today) out.push(`reminder "${s(r.title)}" done ahead`);
    if (!r.done_at && s(r.due_on) < today) out.push(`reminder "${s(r.title)}" already overdue`);
  }
  for (const m of rows("maintenance")) if (s(m.done_on) > today) out.push("a job done in the future");

  firstOfMonth("contract_amount", "valid_from");
  firstOfMonth("rent_payment", "month");
  firstOfMonth("tenant_bill", "month");
  firstOfMonth("provider", "valid_from");
  unique("rent_period", (r) => `${s(r.lease_id)} ${s(r.valid_from)}`);
  unique("contract_amount", (r) => `${s(r.contract_id)} ${s(r.valid_from)}`);
  unique("rent_payment", (r) => `${s(r.lease_id ?? r.home_lease_id)} ${s(r.month)}`);
  unique("home_rent", (r) => `${s(r.home_lease_id)} ${s(r.valid_from)}`);
  unique("property_use", (r) => `${s(r.property_id)} ${s(r.valid_from)}`);
  return out;
}

// The photos are in kunfin-hub only (not MIT: demo/photos/SOURCES.md); the public kunfin's demo has none.
const noPhotos = !existsSync(path.join("demo", "photos")) ? "demo/photos is in kunfin-hub only" : false;

test("demoData: every photo it names is in demo/photos, as a JPEG", { skip: noPhotos }, () => {
  const { files } = demoData("2027-06-15", people);
  const photos = files.flatMap((f) => ("photo" in f ? [f.photo] : []));
  assert.ok(photos.length >= 8);
  for (const photo of photos) assert.deepEqual([...readFileSync(path.join("demo", "photos", photo)).subarray(0, 3)], [0xff, 0xd8, 0xff], photo);
});

test("demoData: every tenant, contractor contact and landlord contact has a phone, all different, all in the UK's fiction range (G3)", () => {
  const { tables } = demoData("2027-06-15", people);
  const phones = [...(tables.tenant ?? []), ...(tables.company_contact ?? []), ...(tables.home_lease_contact ?? [])].map((row: Row) => s(row.phone));
  assert.ok(phones.length > 0);
  for (const phone of phones) assert.match(phone, /^\+447700900\d{3}$/);
  assert.equal(new Set(phones).size, phones.length);
});

test("demoData: every day of two years gives data that keeps the rules", () => {
  const found = new Map<string, string>();
  for (let day = "2027-01-01"; day <= "2028-12-31"; day = addDays(day, 1)) {
    for (const problem of problems(day)) if (!found.has(problem)) found.set(problem, day);
  }
  assert.deepEqual([...found].map(([problem, day]) => `${day}: ${problem}`), []);
});
