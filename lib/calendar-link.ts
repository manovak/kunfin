// The calendar link's reading (app/cal and Settings → Calendar's "Next in your calendar"). Calendar apps can't sign in,
// so this reads with the service role (lib/supabase/admin.ts): the person found by their link's token, then only the
// companies they may see (an administrator: every company; otherwise their memberships), as the app's rules do. A
// removed member gets nothing. Server only.
import { feedEvents, feedItems, shownProperties, type FeedRows, type Stay } from "@/lib/calendar-feed";
import { extraName } from "@/lib/extras";
import { messages } from "@/lib/i18n";
import { isLocale, todayIso } from "@/lib/i18n/locale";
import type { IcsEvent } from "@/lib/ics";
import { createAdminClient } from "@/lib/supabase/admin";

type Feed = { user_id: string; kinds: string[]; skipped_property_ids: string[]; add_new: boolean; choices_saved_at: string };

// A query's rows, or its error thrown.
const rows = <T,>({ data, error }: { data: T[] | null; error: unknown }): T[] => {
  if (error) throw error;
  return data ?? [];
};

// A person's events in the feed's window, in their language, and the calendar's name; null: no such active member.
export async function feedEventsOf(feed: Feed): Promise<{ name: string; events: IcsEvent[] } | null> {
  const db = createAdminClient();
  const { data: member, error } = await db.from("member").select("locale, is_admin, removed_at").eq("user_id", feed.user_id).maybeSingle();
  if (error) throw error;
  if (!member || member.removed_at) return null;
  const memberships = member.is_admin ? null : rows(await db.from("membership").select("organization_id").eq("user_id", feed.user_id)).map((m) => m.organization_id);
  const active = db.from("organization").select("id, time_zone").is("archived_at", null);
  const companies = rows(await (memberships ? active.in("id", memberships) : active));
  const orgIds = companies.map((c) => c.id);
  const today = todayIso(new Date(), companies[0]?.time_zone ?? undefined);
  const all = orgIds.length === 0 ? [] : rows(await db.from("property").select("id, street, name, type, main_property_id, created_at").in("organization_id", orgIds).is("archived_at", null));
  const properties = all.filter((p) => p.main_property_id === null);
  const ids = shownProperties(properties, feed).map((p) => p.id);
  const locale = isLocale(member.locale) ? member.locale : "en";
  const { settings, property: tp } = messages(locale);
  // A main property by its street; an extra (a rented garage's rent) as "Parking 1 · Ilica 12".
  const streets = new Map(all.map((p) => [p.id, p.main_property_id ? `${extraName(p, tp.types)} · ${all.find((m) => m.id === p.main_property_id)?.street ?? ""}` : p.street]));
  const [reminders, policies, leases, homes, stays] = await Promise.all([
    orgIds.length === 0
      ? []
      : db
          .from("reminder")
          .select("id, property_id, contract_id, title, due_on, starts_on, repeat, notes, created_by, contract(last_month)")
          .is("done_at", null)
          .in("organization_id", orgIds)
          .or(ids.length > 0 ? `property_id.is.null,property_id.in.(${ids.join(",")})` : "property_id.is.null")
          .then(rows),
    ids.length === 0 ? [] : db.from("contract").select("id, property_id, renewal_date, company(name)").eq("kind", "insurance").is("last_month", null).not("renewal_date", "is", null).in("property_id", ids).then(rows),
    ids.length === 0
      ? []
      : db.from("lease").select("id, property_id, start_date, end_date, due_day, currency, rent_period(valid_from, amount_cents), rent_payment(month)").is("cancelled_at", null).in("property_id", ids).then(rows),
    ids.length === 0
      ? []
      : db.from("home_lease").select("id, property_id, extra_id, start_date, end_date, due_day, currency, home_rent(valid_from, amount_cents), rent_payment(month)").is("cancelled_at", null).in("property_id", ids).then(rows),
    ids.length === 0 ? [] : db.from("booking").select("id, property_id, check_in, check_out").is("cancelled_at", null).in("property_id", ids).gte("check_out", today).then(rows),
  ]);
  const t = settings.calendar;
  const items = feedItems({ reminders, policies, leases, homes } as FeedRows, today);
  return { name: t.calendarName, events: feedEvents(items, stays as Stay[], feed.kinds, (id) => (id ? (streets.get(id) ?? "") : ""), t.events) };
}

// The feed of a link's token, as an .ics file's events; null: no such link (or its person was removed). Notes when it
// was read, for the page's "Last read".
export async function feedByToken(token: string): Promise<{ name: string; events: IcsEvent[] } | null> {
  if (!/^[A-Za-z0-9_-]{40,100}$/.test(token)) return null;
  const db = createAdminClient();
  const { data: feed, error } = await db.from("calendar_feed").select("user_id, kinds, skipped_property_ids, add_new, choices_saved_at").eq("token", token).maybeSingle();
  if (error) throw error;
  if (!feed) return null;
  const result = await feedEventsOf(feed);
  if (result) await db.from("calendar_feed").update({ last_read_at: new Date().toISOString() }).eq("user_id", feed.user_id);
  return result;
}
