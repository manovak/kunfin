import { requireAdmin } from "@/lib/auth";
import { messages } from "@/lib/i18n";
import { formatDate, todayIso } from "@/lib/i18n/locale";
import { personData } from "@/lib/person-data";
import { personSheets } from "@/lib/person-sheets";
import { UUID } from "@/lib/properties";
import { xlsx } from "@/lib/xlsx";

// One person's data (Settings → Backup & Export → Personal data, administrators): everything kunfin holds about one
// person (?tenants= their tenant rows' ids) as an Excel file, to send to them when they ask what is kept about them.
export async function GET(request: Request) {
  const member = await requireAdmin();
  const ids = (new URL(request.url).searchParams.get("tenants") ?? "").split(",").filter((id) => UUID.test(id));
  if (ids.length === 0) return new Response("Bad request", { status: 400 });
  const person = await personData(ids, member.locale);
  if (!person) return new Response("Not found", { status: 404 });
  const today = todayIso();
  const file = xlsx(personSheets(person, formatDate(member.locale, today), messages(member.locale).settings.personal.person.file));
  const filename = `kunfin ${person.name} ${today}.xlsx`;
  return new Response(new Blob([file.slice()]), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="kunfin-person-${today}.xlsx"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "no-store",
    },
  });
}
