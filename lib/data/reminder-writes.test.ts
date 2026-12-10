import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import { emptyTestDatabase } from "../db/test-database.ts";
import { NoAccess, Refused } from "./access.ts";
import { addReminder, completeReminder, deleteReminder, reminderNext, reopenReminder, updateReminder } from "./reminder-writes.ts";

// Reminders: add, change, delete, Done and Undo, on an empty TEST_DATABASE_URL (skipped without it).
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url;

const ids = { editor: randomUUID(), viewer: randomUUID(), a: randomUUID(), b: randomUUID(), flat: randomUUID(), inB: randomUUID(), old: randomUUID(), garage: randomUUID() };
const editor = { userId: ids.editor };
const viewer = { userId: ids.viewer };
const refused = (code: string) => (error: unknown) => error instanceof Refused && error.code === code;
const values = (extra: object = {}) => ({ title: "Check boiler", due_on: "2026-01-31", starts_on: "2026-01-31", property_id: ids.flat, repeat: "none", notes: null, extra_id: null, ...extra });
const row = (id: string) => db().selectFrom("reminder").selectAll().where("id", "=", id).executeTakeFirstOrThrow();

test("reminderNext: the next date on the start's day, or the month's last day", () => {
  assert.equal(reminderNext("2026-01-31", "2026-01-31", "monthly"), "2026-02-28");
  assert.equal(reminderNext("2026-01-31", "2026-02-28", "monthly"), "2026-03-31");
  assert.equal(reminderNext("2026-01-15", "2026-01-15", "quarterly"), "2026-04-15");
  assert.equal(reminderNext("2024-02-29", "2024-02-29", "yearly"), "2025-02-28");
  assert.equal(reminderNext("2026-11-30", "2026-11-30", "half_yearly"), "2027-05-30");
});

before(async () => {
  if (!url) return;
  await emptyTestDatabase(url);
  await migrate(url);
  await db().insertInto("organization").values([{ id: ids.a, slug: "company-a" }, { id: ids.b, slug: "company-b" }]).execute();
  await db()
    .insertInto("member")
    .values([
      { user_id: ids.editor, display_name: "editor" },
      { user_id: ids.viewer, display_name: "viewer" },
    ])
    .execute();
  await db()
    .insertInto("membership")
    .values([
      { organization_id: ids.a, user_id: ids.editor, role: "editor" },
      { organization_id: ids.b, user_id: ids.editor, role: "editor" },
      { organization_id: ids.a, user_id: ids.viewer, role: "viewer" },
    ])
    .execute();
  await db()
    .insertInto("property")
    .values([
      { id: ids.flat, organization_id: ids.a, street: "Cedrova 7", city: "Split" },
      { id: ids.inB, organization_id: ids.b, street: "Cedrova 9", city: "Split" },
      { id: ids.old, organization_id: ids.a, street: "Borova 2", city: "Split", archived_at: new Date() },
      { id: ids.garage, organization_id: ids.a, street: "Borova 4", city: "Split", type: "garage", name: "Garage" },
    ])
    .execute();
});
after(async () => {
  if (url) await db().destroy();
});

test("add and change: editors only, in the property's company, an extra only where it was linked", { skip }, async () => {
  await assert.rejects(addReminder(viewer, ids.a, values()), NoAccess);
  await assert.rejects(addReminder(editor, ids.a, values({ extra_id: ids.garage })), refused("KU007"));
  const id = await addReminder(editor, ids.b, values()); // the company named is the page's; the property's wins
  assert.deepEqual([(await row(id)).organization_id, (await row(id)).created_by], [ids.a, ids.editor]);
  const companyWide = await addReminder(editor, ids.b, values({ property_id: null }));
  assert.equal((await row(companyWide)).organization_id, ids.b);
  await updateReminder(editor, id, values({ property_id: ids.inB, title: "Moved" }));
  assert.deepEqual([(await row(id)).organization_id, (await row(id)).title], [ids.b, "Moved"]);
  await assert.rejects(updateReminder(viewer, id, values()), NoAccess);
  await deleteReminder(editor, companyWide);
  assert.equal(await db().selectFrom("reminder").select("id").where("id", "=", companyWide).executeTakeFirst(), undefined);
});

test("done and undo: a one-off is ticked off; a repeating one moves on and only its latest time is undone", { skip }, async () => {
  const once = await addReminder(editor, ids.a, values());
  await completeReminder(editor, once);
  assert.equal((await row(once)).done_by, ids.editor);
  await assert.rejects(completeReminder(editor, once), NoAccess, "already done");
  await reopenReminder(editor, once);
  assert.equal((await row(once)).done_at, null);

  const monthly = await addReminder(editor, ids.a, values({ repeat: "monthly" }));
  await completeReminder(editor, monthly);
  await completeReminder(editor, monthly);
  assert.equal((await row(monthly)).due_on, "2026-03-31");
  const copies = await db().selectFrom("reminder").select(["id", "due_on"]).where("repeat_of", "=", monthly).orderBy("due_on").execute();
  assert.deepEqual(copies.map((c) => c.due_on), ["2026-01-31", "2026-02-28"]);
  await assert.rejects(reopenReminder(editor, copies[0].id), refused("notLatest"));
  await reopenReminder(editor, copies[1].id);
  assert.equal((await row(monthly)).due_on, "2026-02-28");
  // Deleting it keeps the time it was done, in the Done list.
  await deleteReminder(editor, monthly);
  assert.equal((await row(copies[0].id)).repeat_of, null);

  const onArchived = randomUUID();
  await db().insertInto("reminder").values({ id: onArchived, organization_id: ids.a, property_id: ids.old, title: "Old", due_on: "2026-01-01", starts_on: "2026-01-01", created_by: ids.editor }).execute();
  await assert.rejects(completeReminder(editor, onArchived), refused("archived"));
});
