// The calendar link's events (app/cal and Settings → Calendar's "Next in your calendar"), from what lib/data/calendar.ts
// reads for the person, as they may see it. Server only.
import { feedEvents, feedItems, shownProperties, type FeedRows, type Stay } from "@/lib/calendar-feed";
import type { Actor } from "@/lib/data/access";
import { calendarByToken, myCalendarRows, type CalendarRows, type FeedChoices } from "@/lib/data/calendar";
import { extraName } from "@/lib/extras";
import { messages } from "@/lib/i18n";
import { isLocale, todayIso } from "@/lib/i18n/locale";
import type { IcsEvent } from "@/lib/ics";

type Feed = FeedChoices & { kinds: string[] };

// The properties the link shows: main properties only, by its choices.
const shown = (properties: CalendarRows["properties"], feed: FeedChoices) =>
  shownProperties(
    properties.filter((p) => p.main_property_id === null),
    feed,
  ).map((p) => p.id);

// A person's events in the feed's window, in their language, and the calendar's name.
function eventsFrom(rows: CalendarRows, feed: Feed): { name: string; events: IcsEvent[] } {
  const today = todayIso(new Date(), rows.timeZone ?? undefined);
  const locale = isLocale(rows.locale) ? rows.locale : "en";
  const { settings, property: tp } = messages(locale);
  const all = rows.properties;
  // A main property by its street; an extra (a rented garage's rent) as "Parking 1 · Ilica 12".
  const streets = new Map(all.map((p) => [p.id, p.main_property_id ? `${extraName(p, tp.types)} · ${all.find((m) => m.id === p.main_property_id)?.street ?? ""}` : p.street]));
  const t = settings.calendar;
  const items = feedItems(rows as FeedRows, today);
  return { name: t.calendarName, events: feedEvents(items, rows.stays as Stay[], feed.kinds, (id) => (id ? (streets.get(id) ?? "") : ""), t.events) };
}

// Your own link's events (its page's preview); null when it is off.
export async function myFeedEvents(actor: Actor, feed: Feed): Promise<{ name: string; events: IcsEvent[] } | null> {
  const rows = await myCalendarRows(actor, shown);
  return rows && eventsFrom(rows, feed);
}

// The events of a link's token, for an .ics file; null: no such link (or its person was removed). Notes when it was
// read, for the page's "Last read".
export async function feedByToken(token: string): Promise<{ name: string; events: IcsEvent[] } | null> {
  const found = await calendarByToken(token, shown);
  return found && eventsFrom(found.rows, found.feed);
}
