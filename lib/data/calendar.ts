import { db } from "../db/client.ts";
import { asRow } from "./rows.ts";
import type { Actor } from "./access.ts";

// The calendar link (Settings → Calendar, app/cal): each person's own link, its choices, and what it shows.
//
// One of the two reads without a session (docs/security.md, Access): calendar apps can't sign in, so calendarByToken
// finds the person by their link's secret token, then reads only what they may see as if they were signed in (an
// administrator: every company; anyone else: their memberships; a removed member: nothing), and only what the link
// shows (dates and titles, no tenants' names). Nothing else in kunfin reads without an actor.

export type FeedChoices = { kinds: string[]; skipped_property_ids: string[]; add_new: boolean; choices_saved_at: string };
const FEED = ["user_id", "token", "kinds", "skipped_property_ids", "add_new", "choices_saved_at", "last_read_at"] as const;

// Your own link, or null when it is off.
export async function myCalendarFeed(actor: Actor) {
  const row = await db().selectFrom("calendar_feed").select(FEED).where("user_id", "=", actor.userId).executeTakeFirst();
  return row ? { ...asRow(row), kinds: row.kinds as string[], skipped_property_ids: row.skipped_property_ids as string[] } : null;
}

// Make your link, or a new one (the old token stops at once).
export async function makeCalendarFeed(actor: Actor, token: string): Promise<void> {
  await db().insertInto("calendar_feed").values({ user_id: actor.userId, token }).onDuplicateKeyUpdate({ token }).execute();
}

// Turn it off: the token is gone, so calendars that use it get nothing more.
export async function turnOffCalendarFeed(actor: Actor): Promise<void> {
  await db().deleteFrom("calendar_feed").where("user_id", "=", actor.userId).execute();
}

// What it shows (kinds) and which properties (the ones skipped, and whether new ones are in). false: no link.
export async function saveCalendarChoices(actor: Actor, choices: { kinds?: string[]; skipped_property_ids?: string[]; add_new?: boolean }): Promise<boolean> {
  const { kinds, skipped_property_ids, add_new } = choices;
  const values = {
    ...(kinds !== undefined && { kinds: JSON.stringify(kinds) }),
    ...(skipped_property_ids !== undefined && { skipped_property_ids: JSON.stringify(skipped_property_ids), add_new, choices_saved_at: new Date() }),
  };
  const { numUpdatedRows } = await db().updateTable("calendar_feed").set(values).where("user_id", "=", actor.userId).executeTakeFirst();
  return Number(numUpdatedRows) > 0;
}

// What a person's link shows, read as they may see it: their language, their active companies (the first one's time
// zone gives today), those companies' active properties and extras, and for the properties shown (shown: picked from
// those by the link's choices) the open reminders (and the company-wide ones), running insurance renewals, leases and
// homes' agreements with their rents and months paid, and stays from today on. null: no such active member.
async function calendarRows(userId: string, shown: (properties: { id: string; main_property_id: string | null; created_at: string }[]) => string[]) {
  const member = await db().selectFrom("member").select(["locale", "is_admin", "removed_at"]).where("user_id", "=", userId).executeTakeFirst();
  if (!member || member.removed_at) return null;
  let companyQuery = db().selectFrom("organization").select(["id", "time_zone"]).where("archived_at", "is", null);
  if (!member.is_admin) {
    const memberships = (await db().selectFrom("membership").select("organization_id").where("user_id", "=", userId).execute()).map((m) => m.organization_id);
    if (memberships.length === 0) return { locale: member.locale, timeZone: null, properties: [], reminders: [], policies: [], leases: [], homes: [], stays: [] };
    companyQuery = companyQuery.where("id", "in", memberships);
  }
  const companies = await companyQuery.execute();
  const orgIds = companies.map((c) => c.id);
  const timeZone = companies[0]?.time_zone ?? null;
  const properties = orgIds.length
    ? (await db().selectFrom("property").select(["id", "street", "name", "type", "main_property_id", "created_at"]).where("organization_id", "in", orgIds).where("archived_at", "is", null).execute()).map(asRow)
    : [];
  const ids = shown(properties);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: timeZone ?? "Europe/Stockholm" }).format(new Date());
  const none = Promise.resolve([]);
  const [reminders, policies, leases, homes, stays] = await Promise.all([
    orgIds.length
      ? db()
          .selectFrom("reminder")
          .leftJoin("contract", "contract.id", "reminder.contract_id")
          .select(["reminder.id", "reminder.property_id", "reminder.contract_id", "reminder.title", "reminder.due_on", "reminder.starts_on", "reminder.repeat", "reminder.notes", "reminder.created_by", "contract.last_month"])
          .where("reminder.done_at", "is", null)
          .where("reminder.organization_id", "in", orgIds)
          .where((eb) => (ids.length ? eb.or([eb("reminder.property_id", "is", null), eb("reminder.property_id", "in", ids)]) : eb("reminder.property_id", "is", null)))
          .execute()
      : none,
    ids.length
      ? db()
          .selectFrom("contract")
          .leftJoin("company", "company.id", "contract.company_id")
          .select(["contract.id", "contract.property_id", "contract.renewal_date", "company.name as insurer"])
          .where("contract.kind", "=", "insurance")
          .where("contract.last_month", "is", null)
          .where("contract.renewal_date", "is not", null)
          .where("contract.property_id", "in", ids)
          .execute()
      : none,
    ids.length ? db().selectFrom("lease").select(["id", "property_id", "start_date", "end_date", "due_day", "currency"]).where("cancelled_at", "is", null).where("property_id", "in", ids).execute() : none,
    ids.length
      ? db().selectFrom("home_lease").select(["id", "property_id", "extra_id", "start_date", "end_date", "due_day", "currency"]).where("cancelled_at", "is", null).where("property_id", "in", ids).execute()
      : none,
    ids.length ? db().selectFrom("booking").select(["id", "property_id", "check_in", "check_out"]).where("cancelled_at", "is", null).where("property_id", "in", ids).where("check_out", ">=", today).execute() : none,
  ]);
  const leaseIds = leases.map((l) => l.id);
  const homeIds = homes.map((h) => h.id);
  const [rents, homeRents, paid] = await Promise.all([
    leaseIds.length ? db().selectFrom("rent_period").select(["lease_id", "valid_from", "amount_cents"]).where("lease_id", "in", leaseIds).orderBy("valid_from").execute() : none,
    homeIds.length ? db().selectFrom("home_rent").select(["home_lease_id", "valid_from", "amount_cents"]).where("home_lease_id", "in", homeIds).orderBy("valid_from").execute() : none,
    leaseIds.length || homeIds.length
      ? db()
          .selectFrom("rent_payment")
          .select(["lease_id", "home_lease_id", "month"])
          .where((eb) => eb.or([...(leaseIds.length ? [eb("lease_id", "in", leaseIds)] : []), ...(homeIds.length ? [eb("home_lease_id", "in", homeIds)] : [])]))
          .execute()
      : none,
  ]);
  return {
    locale: member.locale,
    timeZone,
    properties,
    reminders: reminders.map(({ last_month, ...r }) => ({ ...r, contract: r.contract_id ? { last_month } : null })),
    policies: policies.map(({ insurer, ...p }) => ({ ...p, company: insurer === null ? null : { name: insurer } })),
    leases: leases.map((l) => ({
      ...l,
      rent_period: rents.filter((r) => r.lease_id === l.id).map(({ valid_from, amount_cents }) => ({ valid_from, amount_cents })),
      rent_payment: paid.filter((p) => p.lease_id === l.id).map(({ month }) => ({ month })),
    })),
    homes: homes.map((h) => ({
      ...h,
      home_rent: homeRents.filter((r) => r.home_lease_id === h.id).map(({ valid_from, amount_cents }) => ({ valid_from, amount_cents })),
      rent_payment: paid.filter((p) => p.home_lease_id === h.id).map(({ month }) => ({ month })),
    })),
    stays,
  };
}

export type CalendarRows = NonNullable<Awaited<ReturnType<typeof calendarRows>>>;
type Shown = (properties: CalendarRows["properties"], feed: FeedChoices) => string[];

// Your own link's rows (Settings → Calendar's "Next in your calendar"), or null when it is off.
export async function myCalendarRows(actor: Actor, shown: Shown) {
  const feed = await myCalendarFeed(actor);
  return feed && calendarRows(actor.userId, (properties) => shown(properties as CalendarRows["properties"], feed));
}

// The rows of the link with this token, its choices with them, and when it was read noted; null: no such link (or its
// person was removed). The token check is the whole check: it is long, random and secret.
export async function calendarByToken(token: string, shown: Shown) {
  if (!/^[A-Za-z0-9_-]{40,100}$/.test(token)) return null;
  const feed = await db().selectFrom("calendar_feed").select(FEED).where("token", "=", token).executeTakeFirst();
  if (!feed) return null;
  const choices = { ...asRow(feed), kinds: feed.kinds as string[], skipped_property_ids: feed.skipped_property_ids as string[] };
  const rows = await calendarRows(feed.user_id, (properties) => shown(properties as CalendarRows["properties"], choices));
  if (!rows) return null;
  await db().updateTable("calendar_feed").set({ last_read_at: new Date() }).where("user_id", "=", feed.user_id).execute();
  return { feed: choices, rows };
}
