// The calendar link's dates (Settings → Calendar, app/cal): for one person, from the same calendar items as the
// Dashboard's calendar (lib/calendar.ts), only open ones, only the kinds and properties they picked. Titles only
// ("Rent due · Ilica 12"): no amounts, no tenants' or guests' names (a reminder keeps the title its person typed).
import { calendarItems, type CalendarItem } from "./calendar.ts";
import type { IcsEvent } from "./ics.ts";
import { addDays, costEndsOn } from "./lease-rules.ts";

export const FEED_KINDS = ["rent", "reminders", "leases", "insurance", "stays"] as const;
export type FeedKind = (typeof FEED_KINDS)[number];
export const isFeedKind = (value: unknown): value is FeedKind => FEED_KINDS.includes(value as FeedKind);

// The feed's window: what is recent enough to still matter, and a year ahead and a bit.
export const feedRange = (today: string) => ({ from: addDays(today, -60), to: addDays(today, 400) });

type Words = { rent: string; homeRent: string; leaseStart: string; leaseEnd: string; rentChange: string; insurance: string; checkIn: string; checkOut: string };
type Choices = { kinds: string[]; skipped_property_ids: string[]; add_new: boolean; choices_saved_at: string };
export type Stay = { id: string; property_id: string; check_in: string; check_out: string };

// The properties a person's link shows: not unticked, and with Add new properties off, none added after they chose.
export const shownProperties = <P extends { id: string; created_at: string }>(properties: P[], c: Choices) =>
  properties.filter((p) => !c.skipped_property_ids.includes(p.id) && (c.add_new || p.created_at <= c.choices_saved_at));

const KIND: Partial<Record<CalendarItem["kind"], FeedKind>> = {
  reminder: "reminders",
  tenantRent: "rent",
  homeRentDue: "rent",
  leaseStart: "leases",
  leaseEnd: "leases",
  rentChange: "leases",
  insurance: "insurance",
};

// Open items and stays as events, soonest first. name: a property's street ("" for a company-wide reminder).
export function feedEvents(items: CalendarItem[], stays: Stay[], kinds: string[], name: (propertyId: string | null) => string, w: Words): IcsEvent[] {
  const on = new Set(kinds);
  const titled = (template: string, propertyId: string | null) => template.replace("{property}", name(propertyId));
  const title = (item: CalendarItem): string => {
    switch (item.kind) {
      case "reminder":
        return [item.reminder.title, name(item.propertyId)].filter(Boolean).join(" · ");
      case "tenantRent":
        return titled(w.rent, item.propertyId);
      case "homeRentDue":
        return titled(w.homeRent, item.extraId ?? item.propertyId); // a rented garage's rent: its own name
      case "leaseStart":
        return titled(w.leaseStart, item.propertyId);
      case "leaseEnd":
        return titled(w.leaseEnd, item.propertyId);
      case "rentChange":
        return titled(w.rentChange, item.propertyId);
      default:
        return titled(w.insurance, item.propertyId);
    }
  };
  const events: IcsEvent[] = [
    ...items.filter((item) => !item.done && on.has(KIND[item.kind] ?? "")).map((item) => ({ uid: `${item.key}@kunfin`, date: item.date, title: title(item) })),
    ...(on.has("stays")
      ? stays.flatMap((s) => [
          { uid: `in-${s.id}@kunfin`, date: s.check_in, title: titled(w.checkIn, s.property_id) },
          { uid: `out-${s.id}@kunfin`, date: s.check_out, title: titled(w.checkOut, s.property_id) },
        ])
      : []),
  ];
  return events.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

// The database rows calendarItems needs, as the feed reads them (the service role, by property; lib/calendar-link.ts).
export type FeedRows = {
  reminders: { id: string; property_id: string | null; contract_id: string | null; title: string; due_on: string; starts_on: string; repeat: string; notes: string | null; created_by: string; contract: { last_month: string | null } | null }[];
  policies: { id: string; property_id: string; renewal_date: string | null; company: { name: string } | null }[];
  leases: { id: string; property_id: string; start_date: string; end_date: string | null; due_day: number | null; currency: string; rent_period: { valid_from: string; amount_cents: number }[]; rent_payment: { month: string }[] }[];
  homes: { id: string; property_id: string; extra_id: string | null; start_date: string; end_date: string | null; due_day: number | null; currency: string; home_rent: { valid_from: string; amount_cents: number }[]; rent_payment: { month: string }[] }[];
};

// The calendar items of those rows in the feed's window: a fixed cost's reminder stops after its cost's last day (as
// getSources does), and no tenants' names are read at all.
export const feedItems = (rows: FeedRows, today: string): CalendarItem[] => {
  const { from, to } = feedRange(today);
  const open = rows.reminders.map(({ contract, ...r }) => ({ ...r, until: costEndsOn(contract?.last_month ?? null) }));
  return calendarItems({ open, done: [], policies: rows.policies, leases: rows.leases.map((l) => ({ ...l, tenant: [] })), homes: rows.homes }, from, to, today);
};
