import { requireAdmin } from "@/lib/auth";
import { countryName, countryOf } from "@/lib/countries";
import { exportSheets } from "@/lib/export-sheets";
import { messages } from "@/lib/i18n";
import { formatDate, todayIso } from "@/lib/i18n/locale";
import { itemNamer } from "@/lib/item-names";
import { extraName, withExtraName } from "@/lib/extras";
import { listCompanyAll, UUID } from "@/lib/properties";
import { getResultInput } from "@/lib/property-result";
import { yearResult } from "@/lib/result";
import { createClient } from "@/lib/supabase/server";
import { xlsx } from "@/lib/xlsx";

const GROUPS = ["rental", "home", "idle"] as const; // every use is in one, so together they are all its amounts

// Export to Excel (Settings → Backup & Export, administrators): one company's year as an .xlsx file. The amounts are
// the Dashboard's (every use of every property; a utility bill in a long-term rental's months is the tenant's, so not
// counted), this year's up to today. Figures only: no tenant, guest or member names.
export async function GET(request: Request) {
  const member = await requireAdmin();
  const query = new URL(request.url).searchParams;
  const company = query.get("company") ?? "";
  const year = query.get("year") ?? "";
  if (!UUID.test(company) || !/^\d{4}$/.test(year)) return new Response("Bad request", { status: 400 });
  const supabase = await createClient();
  const { data: organization, error } = await supabase.from("organization").select("id, name").eq("id", company).maybeSingle();
  if (error) throw error;
  if (!organization) return new Response("Not found", { status: 404 });

  const { settings: t, result: r, property: tp } = messages(member.locale);
  const today = todayIso();
  // Its extras too: one linked since (Link one you have) keeps its own past, under its name ("Ilica 5 · Garage"; only
  // an extra has a name, linked or unlinked since).
  const properties = await Promise.all(
    (await listCompanyAll(company)).map(async (property) => {
      const [input, name] = await Promise.all([getResultInput(property.id), itemNamer(property.id, member.locale)]);
      const items = GROUPS.flatMap((group) => yearResult(input, year, today, group).items)
        .filter((item) => item.soFar)
        .map((item) => ({ ...item, what: name(item) }));
      return { name: withExtraName(property.street, property.main_property_id ? extraName(property, tp.types) : property.name), city: property.city, country: countryName(member.locale, countryOf(property.country)), currency: property.currency, items };
    }),
  );
  const f = t.data.export.file;
  const companyName = organization.name ?? process.env.ORG_NAME ?? "kunfin";
  const note = f.note.replace("{date}", formatDate(member.locale, today)).replace("{soFar}", year === today.slice(0, 4) ? f.soFar : "");
  const file = xlsx(exportSheets(companyName, year, note, properties.filter((p) => p.items.length > 0), { ...f, parts: r.home.parts }));
  const filename = `kunfin ${companyName} ${year}.xlsx`;
  return new Response(new Blob([file.slice()]), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="kunfin-${year}.xlsx"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "no-store",
    },
  });
}
