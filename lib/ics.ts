// An iCalendar file (RFC 5545) of all-day events, for the calendar link (Settings → Calendar). Written by hand: a
// subscribed calendar needs only VCALENDAR and VEVENT lines, so no dependency. All-day dates need no time zone.
import { addDays } from "./lease-rules.ts";

// uid: stable for the same date ("t-<lease>-2026-12-05@kunfin"), so a calendar updates an event rather than adding one.
export type IcsEvent = { uid: string; date: string; title: string };

// Text values escape \ ; , and line breaks (RFC 5545 §3.3.11).
const escape = (text: string) => text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

// A line longer than 75 octets goes on in lines that start with a space (§3.1), never inside a UTF-8 character.
const octets = (ch: string) => new TextEncoder().encode(ch).length;
export function fold(line: string): string {
  const parts: string[] = [];
  let part = "";
  let size = 0;
  for (const ch of line) {
    if (size + octets(ch) > (parts.length === 0 ? 75 : 74)) {
      parts.push(part);
      part = "";
      size = 0;
    }
    part += ch;
    size += octets(ch);
  }
  parts.push(part);
  return parts.join("\r\n ");
}

const day = (iso: string) => iso.replaceAll("-", "");

// The whole file, lines ending in CRLF. stamp: now in UTC as 20261206T101500Z (DTSTAMP). Calendars that read
// REFRESH-INTERVAL fetch it again every hour; Google keeps its own pace.
export function icsCalendar(name: string, events: IcsEvent[], stamp: string): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//kunfin//Calendar link//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escape(name)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
    ...events.flatMap((e) => [
      "BEGIN:VEVENT",
      `UID:${e.uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${day(e.date)}`,
      `DTEND;VALUE=DATE:${day(addDays(e.date, 1))}`,
      `SUMMARY:${escape(e.title)}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
  return `${lines.map(fold).join("\r\n")}\r\n`;
}
