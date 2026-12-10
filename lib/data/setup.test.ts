import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import { emptyTestDatabase } from "../db/test-database.ts";
import { companyCount, companySlug, createAdministrator, createFirstCompany, databaseFacts, hasAdministrator, isSetUp } from "./setup.ts";

// The setup wizard's data on an empty TEST_DATABASE_URL (skipped without it): one administrator, made once; one first
// company, by them only.
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url;

before(async () => {
  if (!url) return;
  await emptyTestDatabase(url);
  await migrate(url);
});
after(async () => {
  if (url) await db().destroy();
});

test("companySlug: as the Postgres version made it", () => {
  assert.equal(companySlug("Example Estate"), "example-estate");
  assert.equal(companySlug("Kuća Žuta d.o.o."), "kuca-zuta-d-o-o");
  assert.equal(companySlug("  ---  "), "company");
  assert.equal(companySlug("x".repeat(80)).length, 50);
});

test("a new copy: no administrator, not set up; the database's facts", { skip }, async () => {
  assert.equal(await hasAdministrator(), false);
  assert.equal(await isSetUp(), false);
  const facts = await databaseFacts();
  assert.match(facts.version, /^(MariaDB|MySQL) \d+\.\d+/);
  assert.equal(facts.tables, 35);
});

test("createAdministrator: made once, even when two try at the same moment", { skip }, async () => {
  const person = (n: number) => ({ name: `Example ${n}`, email: `admin-${n}-${randomUUID().slice(0, 6)}@example.com`, password: "a good password" });
  const made = await Promise.all([createAdministrator(person(1)), createAdministrator(person(2))]);
  assert.equal(made.filter(Boolean).length, 1);
  assert.equal(await createAdministrator(person(3)), null);
  assert.equal(await isSetUp(), true);
  const admins = await db().selectFrom("member").select("user_id").where("is_admin", "=", true).execute();
  assert.equal(admins.length, 1);
  const logins = await db().selectFrom("auth_user").select("id").execute();
  assert.equal(logins.length, 1, "no login is left over from the try that lost");
});

test("createFirstCompany: by the administrator only, once; they own it and start in it", { skip }, async () => {
  const { user_id: admin } = await db().selectFrom("member").select("user_id").where("is_admin", "=", true).executeTakeFirstOrThrow();
  assert.equal(await createFirstCompany({ userId: randomUUID() }, "Not Mine"), null);
  assert.equal(await createFirstCompany({ userId: admin }, "Example Estate"), "example-estate");
  assert.equal(await createFirstCompany({ userId: admin }, "A Second One"), null);
  assert.equal(await companyCount(), 1);
  const membership = await db().selectFrom("membership").selectAll().where("user_id", "=", admin).executeTakeFirstOrThrow();
  assert.equal(membership.role, "owner");
  const me = await db().selectFrom("member").select("last_company_id").where("user_id", "=", admin).executeTakeFirstOrThrow();
  assert.equal(me.last_company_id, membership.organization_id);
});
