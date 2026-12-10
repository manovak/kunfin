import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import { emptyTestDatabase } from "../db/test-database.ts";
import { NoAccess, Refused } from "./access.ts";
import { addRow, changeRows, providerOwner, remindersOf, removeRows } from "./cost-writes.ts";

// A property's money records and their reminders, and the rules that ran in the Postgres database, on an empty
// TEST_DATABASE_URL (skipped without it).
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url;

const ids = { editor: randomUUID(), viewer: randomUUID(), outsider: randomUUID(), a: randomUUID(), flat: randomUUID(), garage: randomUUID(), loose: randomUUID(), water: randomUUID() };
const editor = { userId: ids.editor };
const viewer = { userId: ids.viewer };
const refused = (code: string) => (error: unknown) => error instanceof Refused && error.code === code;

before(async () => {
  if (!url) return;
  await emptyTestDatabase(url);
  await migrate(url);
  await db().insertInto("organization").values({ id: ids.a, slug: "company-a" }).execute();
  await db()
    .insertInto("member")
    .values(["editor", "viewer", "outsider"].map((k) => ({ user_id: ids[k as keyof typeof ids], display_name: k })))
    .execute();
  await db()
    .insertInto("membership")
    .values([
      { organization_id: ids.a, user_id: ids.editor, role: "editor" },
      { organization_id: ids.a, user_id: ids.viewer, role: "viewer" },
    ])
    .execute();
  await db()
    .insertInto("property")
    .values([
      { id: ids.flat, organization_id: ids.a, street: "Cedrova 7", city: "Split", currency: "SEK" },
      { id: ids.garage, organization_id: ids.a, street: "Cedrova 7", city: "Split", type: "garage", name: "Garage" },
      { id: ids.loose, organization_id: ids.a, street: "Cedrova 9", city: "Split", type: "garage", name: "Other garage" },
    ])
    .execute();
  await db().insertInto("property_link").values({ id: randomUUID(), property_id: ids.garage, main_property_id: ids.flat, valid_from: "2026-01-01" }).execute();
  await db().insertInto("company").values({ id: ids.water, name: "Example Water" }).execute();
});
after(async () => {
  if (url) await db().destroy();
});

test("add: editors only, amounts in the property's currency, an extra only where it was linked, a reminder's company and author", { skip }, async () => {
  await assert.rejects(addRow(viewer, "contract", { property_id: ids.flat, kind: "hoa" }), NoAccess);
  const contract = await addRow(editor, "contract", { property_id: ids.flat, kind: "hoa", extra_id: ids.garage });
  const amount = await addRow(editor, "contract_amount", { contract_id: contract, valid_from: "2026-01-01", amount_cents: 5000, frequency: "monthly" });
  assert.equal((await db().selectFrom("contract_amount").select("currency").where("id", "=", amount).executeTakeFirstOrThrow()).currency, "SEK");
  await assert.rejects(addRow(editor, "expense", { property_id: ids.flat, spent_on: "2026-02-01", description: "Paint", amount_cents: 100, extra_id: ids.loose }), refused("KU007"));
  const reminder = await addRow(editor, "reminder", { property_id: ids.flat, contract_id: contract, title: "HOA", due_on: "2026-12-01", starts_on: "2026-12-01", repeat: "monthly" });
  const saved = await db().selectFrom("reminder").select(["organization_id", "created_by"]).where("id", "=", reminder).executeTakeFirstOrThrow();
  assert.deepEqual(saved, { organization_id: ids.a, created_by: ids.editor });
  assert.equal((await remindersOf(viewer, { property: ids.flat, withContract: true })).length, 1);
  assert.deepEqual(await remindersOf({ userId: ids.outsider }, { property: ids.flat }), []);
});

test("change and remove: by what rows belong to; a fixed cost takes its amounts, providers and reminders along", { skip }, async () => {
  const contract = await addRow(editor, "contract", { property_id: ids.flat, kind: "tax" });
  const first = await addRow(editor, "contract_amount", { contract_id: contract, valid_from: "2026-01-01", amount_cents: 1000, frequency: "yearly" });
  const later = await addRow(editor, "contract_amount", { contract_id: contract, valid_from: "2027-01-01", amount_cents: 1200, frequency: "yearly" });
  const provider = await addRow(editor, "provider", { contract_id: contract, company_id: ids.water, valid_from: "2026-01-01" });
  await addRow(editor, "reminder", { property_id: ids.flat, provider_id: provider, title: "Contract ends", due_on: "2027-01-01", starts_on: "2027-01-01", repeat: "none" });
  await addRow(editor, "reminder", { property_id: ids.flat, contract_id: contract, title: "Tax", due_on: "2027-01-01", starts_on: "2027-01-01", repeat: "yearly" });
  assert.deepEqual(await providerOwner(viewer, provider), { utility_id: null, contract_id: contract });
  assert.equal(await providerOwner({ userId: ids.outsider }, provider), null);

  assert.equal(await changeRows(editor, "reminder", { contract_id: contract, open: true }, { repeat: "monthly" }), 1);
  await assert.rejects(changeRows(viewer, "contract", { id: contract }, { name: "Nope" }), NoAccess);
  await assert.rejects(removeRows(editor, "contract_amount", { id: first }), refused("firstAmount"));
  assert.equal(await removeRows(editor, "contract_amount", { id: later }), 1);

  assert.equal(await removeRows(editor, "contract", { id: contract }), 1);
  assert.equal(await db().selectFrom("contract_amount").select("id").where("contract_id", "=", contract).executeTakeFirst(), undefined);
  assert.equal(await db().selectFrom("provider").select("id").where("id", "=", provider).executeTakeFirst(), undefined);
  assert.deepEqual(await remindersOf(editor, { providers: [provider] }), []);
});

test("remove: a utility with tenant bills stays; a maintenance entry is only marked removed", { skip }, async () => {
  const utility = await addRow(editor, "utility", { property_id: ids.flat, kind: "water" });
  const bill = await addRow(editor, "tenant_bill", { utility_id: utility, month: "2026-03-01", amount_cents: 30 });
  await assert.rejects(removeRows(editor, "utility", { id: utility }), refused("inUse"));
  await removeRows(editor, "tenant_bill", { id: bill });
  await addRow(editor, "provider", { utility_id: utility, company_id: ids.water, valid_from: "2026-01-01" });
  assert.equal(await removeRows(editor, "utility", { id: utility }), 1);

  const job = await addRow(editor, "maintenance", { property_id: ids.flat, done_on: "2026-04-01", work: "Boiler", paid_by: "owners", cost_cents: 9000 });
  assert.equal((await db().selectFrom("maintenance").select("currency").where("id", "=", job).executeTakeFirstOrThrow()).currency, "SEK");
  await assert.rejects(removeRows(editor, "maintenance", { id: job }), refused("kept"));
  await changeRows(editor, "maintenance", { id: job }, { removed_at: new Date() });
  assert.ok((await db().selectFrom("maintenance").select("removed_at").where("id", "=", job).executeTakeFirstOrThrow()).removed_at);
});
