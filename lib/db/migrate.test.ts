import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { createConnection, type RowDataPacket } from "mysql2/promise";
import { createDb } from "./client.ts";
import { migrate } from "./migrate.ts";

// The database tests run on TEST_DATABASE_URL (.env.local; docs/hosting-move.md, section 6) and are skipped without
// it. They empty that database first, so it must be one made for tests: its name ends in _test.
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;

async function emptyTestDatabase(target: string) {
  const conn = await createConnection({ uri: target, multipleStatements: true });
  try {
    const [[{ name }]] = await conn.query<RowDataPacket[]>("select database() as name");
    if (!String(name).endsWith("_test")) throw new Error(`Refusing to empty ${name}: a test database's name ends in _test`);
    const [rows] = await conn.query<RowDataPacket[]>(
      "select table_name as name, table_type as type from information_schema.tables where table_schema = database()",
    );
    const views = rows.filter((row) => row.type === "VIEW").map((row) => `\`${row.name}\``);
    const tables = rows.filter((row) => row.type !== "VIEW").map((row) => `\`${row.name}\``);
    if (views.length) await conn.query(`drop view ${views.join(", ")}`);
    if (tables.length) await conn.query(`set foreign_key_checks = 0; drop table ${tables.join(", ")}; set foreign_key_checks = 1`);
  } finally {
    await conn.end();
  }
}

async function count(target: string, sql: string) {
  const conn = await createConnection(target);
  try {
    const [[row]] = await conn.query<RowDataPacket[]>(sql);
    return Number(row.n);
  } finally {
    await conn.end();
  }
}

before(async () => {
  if (url) await emptyTestDatabase(url);
});

test("migrate: an empty database gets kunfin's 34 tables and the latest_rate view, once", { skip }, async () => {
  if (!url) return;
  assert.deepEqual(await migrate(url), ["0001_baseline.sql", "0002_logins.sql"]);
  const tables = "select count(*) as n from information_schema.tables where table_schema = database() and table_name <> 'kunfin_migration'";
  assert.equal(await count(url, `${tables} and table_type = 'BASE TABLE'`), 34);
  assert.equal(await count(url, `${tables} and table_type = 'VIEW'`), 1);
  assert.deepEqual(await migrate(url), []); // the second start finds nothing to do
});

test("migrate: two servers starting at once run each file once", { skip }, async () => {
  if (!url) return;
  await emptyTestDatabase(url);
  const [a, b] = await Promise.all([migrate(url), migrate(url)]);
  assert.deepEqual([...a, ...b], ["0001_baseline.sql", "0002_logins.sql"]);
});

test("migrate: refuses a database a newer kunfin has updated", { skip }, async () => {
  if (!url) return;
  const conn = await createConnection(url);
  try {
    await conn.query("insert into kunfin_migration (name) values ('9999_from_the_future.sql')");
    await assert.rejects(migrate(url), /updated by a newer kunfin \(9999_from_the_future\.sql\)/);
  } finally {
    await conn.query("delete from kunfin_migration where name = '9999_from_the_future.sql'");
    await conn.end();
  }
});

// The rules the tables themselves keep (checks, keys, the unique generated columns), and what the client reads back.
const kysely = url ? createDb(url) : undefined;
after(async () => kysely?.destroy());

test("tables: values come back as the app expects, in UTC", { skip }, async () => {
  if (!kysely) return;
  const company = randomUUID();
  await kysely.insertInto("organization").values({ id: company, name: "Example Estate", slug: "example-estate" }).execute();
  await kysely.insertInto("company").values({ id: randomUUID(), name: "Example Plumbing", trades: JSON.stringify(["plumbing", "heating"]) }).execute();
  const supplier = await kysely.selectFrom("company").selectAll().executeTakeFirstOrThrow();
  assert.deepEqual(supplier.trades, ["plumbing", "heating"]);
  const person = randomUUID();
  await kysely.insertInto("member").values({ user_id: person, display_name: "Ana Horvat" }).execute();
  const member = await kysely.selectFrom("member").selectAll().where("user_id", "=", person).executeTakeFirstOrThrow();
  assert.equal(member.is_admin, false);
  assert.equal(member.shortcuts, true);
  assert.ok(member.created_at instanceof Date);
  assert.ok(Math.abs(member.created_at.getTime() - Date.now()) < 60_000, "created_at is now, in UTC");
  const flat = randomUUID();
  await kysely.insertInto("property").values({ id: flat, organization_id: company, street: "Cedrova 7", city: "Split", living_area: 54.5 }).execute();
  const property = await kysely.selectFrom("property").selectAll().where("id", "=", flat).executeTakeFirstOrThrow();
  assert.equal(property.living_area, 54.5);
  assert.deepEqual(property.land_register, {});
  await kysely.insertInto("lease").values({ id: randomUUID(), property_id: flat, start_date: "2025-02-01" }).execute();
  const lease = await kysely.selectFrom("lease").select("start_date").where("property_id", "=", flat).executeTakeFirstOrThrow();
  assert.equal(lease.start_date, "2025-02-01");
});

test("tables: checks and keys refuse what Postgres refused", { skip }, async () => {
  if (!kysely) return;
  const { id: company } = await kysely.selectFrom("organization").select("id").executeTakeFirstOrThrow();
  const flat = randomUUID();
  await kysely.insertInto("property").values({ id: flat, organization_id: company, street: "Cedrova 9", city: "Split" }).execute();
  const property = { organization_id: company, street: "Cedrova 11", city: "Split" };
  // Codes compare case-sensitively; a list of allowed values is checked.
  await assert.rejects(kysely.insertInto("property").values({ ...property, id: randomUUID(), currency: "eur" }).execute());
  await assert.rejects(kysely.insertInto("organization").values({ id: randomUUID(), slug: "Example-Estate" }).execute());
  await assert.rejects(kysely.insertInto("company").values({ id: randomUUID(), name: "Example", trades: JSON.stringify(["juggling"]) }).execute());
  await assert.rejects(kysely.insertInto("company").values({ id: randomUUID(), name: "Example", trades: JSON.stringify({ plumbing: true }) }).execute());
  await assert.rejects(kysely.insertInto("property").values({ ...property, id: randomUUID(), land_register: JSON.stringify([]) }).execute());
  await assert.rejects(kysely.insertInto("invitation").values({ id: randomUUID(), email: "Ana@example.com", token_hash: "a".repeat(64), expires_at: new Date() }).execute());
  // A fixed cost's month starts on the 1st; "other" needs a name.
  await assert.rejects(kysely.insertInto("contract").values({ id: randomUUID(), property_id: flat, kind: "hoa", last_month: "2026-01-15" }).execute());
  await assert.rejects(kysely.insertInto("contract").values({ id: randomUUID(), property_id: flat, kind: "other" }).execute());

  // One running insurance per property; an ended one doesn't count.
  await kysely.insertInto("contract").values({ id: randomUUID(), property_id: flat, kind: "insurance" }).execute();
  await kysely.insertInto("contract").values({ id: randomUUID(), property_id: flat, kind: "insurance", last_month: "2025-12-01" }).execute();
  await assert.rejects(kysely.insertInto("contract").values({ id: randomUUID(), property_id: flat, kind: "insurance" }).execute(), /Duplicate/);

  // One open rental agreement per rented home; a cancelled one doesn't count.
  const homeLease = { property_id: flat, landlord_name: "Example Landlord", start_date: "2025-01-01" };
  await kysely.insertInto("home_lease").values({ ...homeLease, id: randomUUID(), cancelled_at: new Date() }).execute();
  await kysely.insertInto("home_lease").values({ ...homeLease, id: randomUUID() }).execute();
  await assert.rejects(kysely.insertInto("home_lease").values({ ...homeLease, id: randomUUID() }).execute(), /Duplicate/);

  // One main contact per contractor.
  const contractor = randomUUID();
  await kysely.insertInto("company").values({ id: contractor, name: "Example Builders", category: "maintenance" }).execute();
  await kysely.insertInto("company_contact").values({ id: randomUUID(), company_id: contractor, name: "Ivo", is_main: true }).execute();
  await kysely.insertInto("company_contact").values({ id: randomUUID(), company_id: contractor, name: "Eva" }).execute();
  await assert.rejects(kysely.insertInto("company_contact").values({ id: randomUUID(), company_id: contractor, name: "Ena", is_main: true }).execute(), /Duplicate/);

  // A document belongs to one thing at most, and only the property's own have a category.
  const doc = { property_id: flat, name: "Plan.pdf", size_bytes: 1000, mime_type: "application/pdf", uploaded_by: randomUUID() };
  await kysely.insertInto("document").values({ ...doc, id: randomUUID(), path: `a/${randomUUID()}`, category: "floor_plan" }).execute();
  await assert.rejects(kysely.insertInto("document").values({ ...doc, id: randomUUID(), path: `a/${randomUUID()}` }).execute());

  // A foreign key holds: no lease for a property that doesn't exist.
  await assert.rejects(kysely.insertInto("lease").values({ id: randomUUID(), property_id: randomUUID(), start_date: "2025-01-01" }).execute(), /foreign key/i);
});
