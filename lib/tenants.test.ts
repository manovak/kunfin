import { test } from "node:test";
import assert from "node:assert/strict";
import { lengthOfStay, tenantSince } from "./tenants.ts";

const person = (first_name: string, last_name: string) => ({ first_name, last_name });
const lease = (property_id: string, start_date: string, tenant: { first_name: string; last_name: string }[], cancelled_at: string | null = null) => ({
  property_id,
  start_date,
  cancelled_at,
  tenant,
});

test("tenantSince: a renewal for the same people keeps the day they moved in; others, cancelled and other properties don't count", () => {
  const ana = person("Ana", "Horvat");
  const first = lease("p1", "2022-03-01", [ana]);
  const renewal = lease("p1", "2024-03-01", [person(" ana ", "HORVAT"), person("Ivo", "Kos")]);
  const leases = [first, renewal, lease("p1", "2020-01-01", [ana], "2019-12-01"), lease("p2", "2018-01-01", [ana])];
  assert.equal(tenantSince(renewal.tenant[0], renewal, leases), "2022-03-01");
  assert.equal(tenantSince(renewal.tenant[1], renewal, leases), "2024-03-01"); // Ivo came with the renewal
});

test("lengthOfStay: whole years from a year on, else whole months", () => {
  assert.deepEqual(lengthOfStay("2024-10-01", "2026-12-11"), { years: 2 });
  assert.deepEqual(lengthOfStay("2025-12-12", "2026-12-11"), { months: 11 });
  assert.deepEqual(lengthOfStay("2025-12-11", "2026-12-11"), { years: 1 });
  assert.deepEqual(lengthOfStay("2026-12-01", "2026-12-11"), { months: 0 });
});
