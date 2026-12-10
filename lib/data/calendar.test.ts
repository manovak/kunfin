import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { db } from "../db/client.ts";
import { migrate } from "../db/migrate.ts";
import { emptyTestDatabase } from "../db/test-database.ts";
import { calendarByToken, makeCalendarFeed, myCalendarFeed, myCalendarRows, saveCalendarChoices, turnOffCalendarFeed, type CalendarRows, type FeedChoices } from "./calendar.ts";

// The calendar link: your own link and its choices, and the one read without a session (by its token), on an empty
// TEST_DATABASE_URL (skipped without it).
const url = process.env.TEST_DATABASE_URL;
const skip = !url ? "TEST_DATABASE_URL is not set" : false;
if (url) process.env.DATABASE_URL = url;

const ids = { ana: randomUUID(), gone: randomUUID(), a: randomUUID(), b: randomUUID(), flat: randomUUID(), house: randomUUID(), inB: randomUUID() };
const ana = { userId: ids.ana };
const token = (c: string) => c.repeat(43);
// As lib/calendar-link.ts picks them: main properties not skipped.
const shown = (properties: CalendarRows["properties"], feed: FeedChoices) => properties.filter((p) => p.main_property_id === null && !feed.skipped_property_ids.includes(p.id)).map((p) => p.id);
const reminder = (organization_id: string, property_id: string | null, title: string) => ({ id: randomUUID(), organization_id, property_id, title, due_on: "2026-12-20", starts_on: "2026-12-20", created_by: ids.ana });

before(async () => {
  if (!url) return;
  await emptyTestDatabase(url);
  await migrate(url);
  await db().insertInto("organization").values([{ id: ids.a, slug: "company-a", time_zone: "Europe/Zagreb" }, { id: ids.b, slug: "company-b" }]).execute();
  await db()
    .insertInto("member")
    .values([
      { user_id: ids.ana, display_name: "Ana", locale: "hr" },
      { user_id: ids.gone, display_name: "Gone", removed_at: new Date() },
    ])
    .execute();
  await db()
    .insertInto("membership")
    .values([
      { organization_id: ids.a, user_id: ids.ana, role: "viewer" },
      { organization_id: ids.a, user_id: ids.gone, role: "viewer" },
    ])
    .execute();
  await db()
    .insertInto("property")
    .values([
      { id: ids.flat, organization_id: ids.a, street: "Cedrova 7", city: "Split" },
      { id: ids.house, organization_id: ids.a, street: "Borova 2", city: "Split" },
      { id: ids.inB, organization_id: ids.b, street: "Cedrova 9", city: "Split" },
    ])
    .execute();
  await db()
    .insertInto("reminder")
    .values([reminder(ids.a, ids.flat, "Flat"), reminder(ids.a, ids.house, "House"), reminder(ids.a, null, "Company"), reminder(ids.b, ids.inB, "Other company")])
    .execute();
  const lease = randomUUID();
  await db().insertInto("lease").values({ id: lease, property_id: ids.flat, start_date: "2026-01-01" }).execute();
  await db().insertInto("rent_period").values({ id: randomUUID(), lease_id: lease, valid_from: "2026-01-01", amount_cents: 65_000 }).execute();
});
after(async () => {
  if (url) await db().destroy();
});

test("your link: made, a new one replaces the old token, choices saved, turned off", { skip }, async () => {
  assert.equal(await myCalendarFeed(ana), null);
  assert.equal(await saveCalendarChoices(ana, { kinds: ["rent"] }), false, "no link yet");
  await makeCalendarFeed(ana, token("a"));
  await makeCalendarFeed(ana, token("b"));
  assert.equal(await calendarByToken(token("a"), shown), null, "the old link stops at once");
  assert.equal(await saveCalendarChoices(ana, { kinds: ["rent", "reminders"], skipped_property_ids: [ids.house], add_new: false }), true);
  const feed = await myCalendarFeed(ana);
  assert.deepEqual([feed?.kinds, feed?.skipped_property_ids, feed?.add_new], [["rent", "reminders"], [ids.house], false]);
  const rows = await myCalendarRows(ana, shown);
  assert.deepEqual(rows?.reminders.map((r) => r.title).sort(), ["Company", "Flat"]);
});

test("by token: only that person's companies and the properties the link shows; read noted", { skip }, async () => {
  assert.equal(await calendarByToken("short", shown), null);
  assert.equal(await calendarByToken(token("z"), shown), null);
  const found = await calendarByToken(token("b"), shown);
  assert.ok(found);
  assert.equal(found.rows.locale, "hr");
  assert.equal(found.rows.timeZone, "Europe/Zagreb");
  assert.deepEqual(found.rows.reminders.map((r) => r.title).sort(), ["Company", "Flat"], "not the skipped property's, not another company's");
  assert.deepEqual(found.rows.leases.map((l) => l.rent_period.map((r) => r.amount_cents)), [[65_000]]);
  assert.ok((await myCalendarFeed(ana))?.last_read_at, "when it was read");

  await db().insertInto("calendar_feed").values({ user_id: ids.gone, token: token("g") }).execute();
  assert.equal(await calendarByToken(token("g"), shown), null, "a removed member's link shows nothing");

  await turnOffCalendarFeed(ana);
  assert.equal(await calendarByToken(token("b"), shown), null);
});
