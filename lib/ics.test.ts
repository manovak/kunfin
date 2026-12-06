import { test } from "node:test";
import assert from "node:assert/strict";
import { fold, icsCalendar } from "./ics.ts";

test("icsCalendar: all-day events ending the next day, text escaped, CRLF lines", () => {
  const file = icsCalendar("kunfin", [{ uid: "t-1-2026-12-31@kunfin", date: "2026-12-31", title: "Rent due · Ilica 12, Zagreb; flat" }], "20261206T101500Z");
  assert.ok(file.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n"));
  assert.ok(file.endsWith("END:VCALENDAR\r\n"));
  assert.ok(file.includes("\r\nDTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\n"));
  assert.ok(file.includes("SUMMARY:Rent due · Ilica 12\\, Zagreb\\; flat\r\n"));
  assert.ok(!file.replaceAll("\r\n", "").includes("\n"), "no bare line feeds");
});

test("fold: lines over 75 octets go on after CRLF and a space, never splitting a character", () => {
  assert.equal(fold("short"), "short");
  const long = `SUMMARY:${"č".repeat(60)}`; // 8 + 120 octets
  const lines = fold(long).split("\r\n");
  assert.ok(lines.length > 1);
  for (const [i, line] of lines.entries()) assert.ok(new TextEncoder().encode(line).length <= 75, `line ${i} too long`);
  assert.equal(lines.map((line, i) => (i === 0 ? line : line.slice(1))).join(""), long);
});
