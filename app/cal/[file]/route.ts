import { feedByToken } from "@/lib/calendar-link";
import { icsCalendar } from "@/lib/ics";

// A person's calendar link (/cal/<token>.ics; Settings → Calendar), which Google, Apple or Outlook calendar fetches
// again by itself. No sign-in (calendar apps can't): the unguessable token is the check, and an unknown or turned-off
// link is a plain 404, so nothing tells whether a token ever existed. Dates and titles only (lib/calendar-feed.ts).
export async function GET(_request: Request, ctx: RouteContext<"/cal/[file]">) {
  const { file } = await ctx.params;
  const feed = file.endsWith(".ics") ? await feedByToken(file.slice(0, -4)) : null;
  if (!feed) return new Response("Not found", { status: 404 });
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  return new Response(icsCalendar(feed.name, feed.events, stamp), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="kunfin.ics"',
      // Each person's own: never kept by a shared cache.
      "Cache-Control": "private, no-store",
    },
  });
}
