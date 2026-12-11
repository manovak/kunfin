import { test } from "node:test";
import assert from "node:assert/strict";
import { BACKUP_TABLES, backupSql, sqlLiteral } from "./backup.ts";

test("the backup holds the property uses, restored right after their properties", () => {
  assert.equal(BACKUP_TABLES.indexOf("property_use"), BACKUP_TABLES.indexOf("property") + 1);
  // An extra's links after the uses, before the costs marked with it (contract … reminder, document).
  assert.equal(BACKUP_TABLES.indexOf("property_link"), BACKUP_TABLES.indexOf("property_use") + 1);
  // A rented home's agreement after its property, its rents after it.
  assert.ok(BACKUP_TABLES.indexOf("home_lease") > BACKUP_TABLES.indexOf("property") && BACKUP_TABLES.indexOf("home_rent") === BACKUP_TABLES.indexOf("home_lease") + 1);
  // A short-term rental's bookings after its uses (they must fall in its short-term rental).
  assert.ok(BACKUP_TABLES.indexOf("booking") > BACKUP_TABLES.indexOf("property_use"));
  // A utility's or fixed cost's providers after both (each points at one of them).
  assert.ok(BACKUP_TABLES.indexOf("provider") > BACKUP_TABLES.indexOf("utility") && BACKUP_TABLES.indexOf("provider") > BACKUP_TABLES.indexOf("contract"));
  // Rent payments after the rented home's agreement and the lease they belong to.
  assert.ok(BACKUP_TABLES.indexOf("rent_payment") > BACKUP_TABLES.indexOf("home_lease") && BACKUP_TABLES.indexOf("rent_payment") > BACKUP_TABLES.indexOf("lease"));
});

test("sqlLiteral quotes text (doubling quotes and backslashes), writes times as MySQL does, and leaves null, numbers and booleans as they are", () => {
  assert.equal(sqlLiteral(null), "null");
  assert.equal(sqlLiteral(undefined), "null");
  assert.equal(sqlLiteral(65000), "65000");
  assert.equal(sqlLiteral(false), "false");
  assert.equal(sqlLiteral("Ulica Primjera 12"), "'Ulica Primjera 12'");
  assert.equal(sqlLiteral("O'Brien'); drop table property; --"), "'O''Brien''); drop table property; --'");
  assert.equal(sqlLiteral({ name: "Primjer d.o.o." }), `'{"name":"Primjer d.o.o."}'`);
  assert.equal(sqlLiteral(String.raw`C:\note\'; drop table property; --`), String.raw`'C:\\note\\''; drop table property; --'`);
  assert.equal(sqlLiteral("2026-10-21T12:00:00.000Z"), "'2026-10-21 12:00:00.000'");
  assert.equal(sqlLiteral("2026-10-21T12:00:00.123456+00:00"), "'2026-10-21 12:00:00.123'", "a Supabase backup's time");
  assert.equal(sqlLiteral("2026-10-21"), "'2026-10-21'");
});

test("backupSql inserts in restore order, inside one transaction with foreign key checks off", () => {
  const sql = backupSql(
    {
      lease: [{ id: "l1", property_id: "p1", end_date: null }],
      property: [{ id: "p1", street: "Ilica 1" }],
    },
    "2026-10-21T12:00:00.000Z",
  ).split("\n");
  assert.deepEqual(sql.slice(1, 7), [
    "set foreign_key_checks = 0;",
    "start transaction;",
    "insert into property (`id`, `street`) values ('p1', 'Ilica 1');",
    "insert into lease (`id`, `property_id`, `end_date`) values ('l1', 'p1', null);",
    "commit;",
    "set foreign_key_checks = 1;",
  ]);
});
