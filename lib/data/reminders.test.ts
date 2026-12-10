import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import { emptyTestDatabase } from "../db/test-database.ts";
import { NoAccess } from "./access.ts";
import { doneReminders, lastBackup, openDates, openReminder, startProgress } from "./reminders.ts";

// Reminders, renewals, the Done list and the last backup, read on an empty TEST_DATABASE_URL (skipped without it).
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url;

const ids = { admin: randomUUID(), viewer: randomUUID(), gone: randomUUID(), a: randomUUID(), b: randomUUID(), flat: randomUUID(), inB: randomUUID(), insurer: randomUUID() };
const rows = { tax: randomUUID(), open: randomUUID(), done: randomUUID(), doneByGone: randomUUID(), inB: randomUUID() };
const viewer = { userId: ids.viewer };
const admin = { userId: ids.admin };
const reminder = (id: string, organization_id: string, extra: object = {}) => ({ id, organization_id, title: "Check", due_on: "2026-12-20", starts_on: "2026-11-20", created_by: ids.admin, ...extra });

before(async () => {
  if (!url) return;
  await emptyTestDatabase(url);
  await migrate(url);
  await db().insertInto("organization").values([{ id: ids.a, slug: "company-a" }, { id: ids.b, slug: "company-b" }]).execute();
  await db()
    .insertInto("member")
    .values([
      { user_id: ids.admin, display_name: "Ana", is_admin: true },
      { user_id: ids.viewer, display_name: "Ivo" },
    ])
    .execute();
  await db().insertInto("membership").values({ organization_id: ids.a, user_id: ids.viewer, role: "viewer" }).execute();
  await db()
    .insertInto("property")
    .values([
      { id: ids.flat, organization_id: ids.a, street: "Cedrova 7", city: "Split" },
      { id: ids.inB, organization_id: ids.b, street: "Cedrova 9", city: "Split" },
    ])
    .execute();
  await db().insertInto("company").values({ id: ids.insurer, name: "Example Insurance" }).execute();
  await db()
    .insertInto("contract")
    .values([
      { id: rows.tax, property_id: ids.flat, kind: "tax", last_month: "2027-06-01" },
      { id: randomUUID(), property_id: ids.flat, kind: "insurance", company_id: ids.insurer, renewal_date: "2027-03-01" },
      { id: randomUUID(), property_id: ids.flat, kind: "insurance", renewal_date: "2026-03-01", last_month: "2026-02-01" },
      { id: randomUUID(), property_id: ids.inB, kind: "insurance", renewal_date: "2027-03-01" },
    ])
    .execute();
  await db()
    .insertInto("reminder")
    .values([
      reminder(rows.open, ids.a, { property_id: ids.flat, contract_id: rows.tax, repeat: "yearly" }),
      reminder(rows.done, ids.a, { done_at: new Date("2026-12-01T10:00:00Z"), done_by: ids.admin }),
      reminder(rows.doneByGone, ids.a, { due_on: "2026-11-15", starts_on: "2026-11-01", done_at: new Date("2026-11-15T10:00:00Z"), done_by: ids.gone }),
      reminder(rows.inB, ids.b, { property_id: ids.inB }),
    ])
    .execute();
  await db().insertInto("backup_log").values({ id: randomUUID(), created_by: ids.admin, created_at: new Date("2026-12-05T08:00:00Z") }).execute();
});
after(async () => {
  if (url) await db().destroy();
});

test("open: your companies' reminders with their cost's end, and running policies with their insurer", { skip }, async () => {
  const { reminders, policies } = await openDates(viewer);
  assert.deepEqual(reminders.map((r) => [r.id, r.contract?.last_month ?? null]), [[rows.open, "2027-06-01"]]);
  assert.deepEqual(policies.map((p) => [p.renewal_date, p.company?.name ?? null]), [["2027-03-01", "Example Insurance"]]);
  assert.equal((await openReminder(viewer, rows.open))?.id, rows.open);
  assert.equal(await openReminder(viewer, rows.done), null, "a done one only reopens from the Done list");
  assert.equal(await openReminder(viewer, rows.inB), null);
  assert.equal((await openDates(admin)).reminders.length, 2, "an administrator sees every company's");
});

test("done: the Done list with who ticked each off, and the calendar's days", { skip }, async () => {
  const list = await doneReminders(viewer, ids.a, { limit: 100 });
  assert.deepEqual(list.map((r) => [r.id, r.doneByName, r.doneByFormer]), [[rows.done, "Ana", false], [rows.doneByGone, null, true]]);
  assert.deepEqual((await doneReminders(viewer, ids.a, { from: "2026-12-01", to: "2026-12-31" })).map((r) => r.id), [rows.done]);
  await assert.rejects(doneReminders(viewer, ids.b, { limit: 100 }), NoAccess);
});

test("get started: what a company has, only its own properties counted", { skip }, async () => {
  assert.deepEqual(await startProgress(admin, ids.a, [ids.flat]), { lease: false, cost: true, others: true, backup: true });
  assert.deepEqual(await startProgress(viewer, ids.a, [ids.flat, ids.inB]), { lease: false, cost: true, others: false, backup: false });
  assert.deepEqual(await startProgress(viewer, ids.a, [ids.inB]), { lease: false, cost: false, others: false, backup: false });
  await assert.rejects(startProgress(viewer, ids.b, [ids.inB]), NoAccess);
});

test("last backup: administrators only", { skip }, async () => {
  assert.deepEqual(await lastBackup(admin), { created_at: "2026-12-05T08:00:00.000Z", created_by: ids.admin });
  assert.equal(await lastBackup(viewer), null);
});
