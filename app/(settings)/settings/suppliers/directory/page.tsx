import { requireEditorSomewhere } from "@/lib/auth";
import { listCompanies } from "@/lib/costs";
import { countryName, isCountry } from "@/lib/countries";
import { messages } from "@/lib/i18n";
import { CATALOGS, directoryRows } from "@/lib/supplier-catalog";
import { SettingsTitle } from "../../menu";
import { listPropertyPlaces } from "../directory-data";
import { SupplierTabs } from "../supplier-tabs";
import { DirectoryGrid, type CountryTile } from "./directory-grid";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.manage.directory.tabs.directory);

// Settings → Suppliers → Directory (owners): the countries of your properties first, then the others that have a list,
// each alphabetically; a search over the countries and, from 3 letters, every list's suppliers.
export default async function DirectoryPage() {
  const member = await requireEditorSomewhere();
  const t = messages(member.locale);
  const d = t.manage.directory;
  const [companies, places] = await Promise.all([listCompanies(), listPropertyPlaces()]);
  const mine = new Set(places.map((p) => p.country).filter(isCountry));
  const listed = Object.keys(CATALOGS).filter(isCountry);
  const collator = new Intl.Collator(member.locale);
  const tiles: CountryTile[] = [...new Set([...mine, ...listed])]
    .map((code) => {
      const rows = directoryRows(code, companies, d.nationwide);
      return {
        code,
        name: countryName(member.locale, code),
        mine: mine.has(code),
        line: CATALOGS[code] ? d.inList.replace("{count}", String(rows.length)).replace("{yours}", String(rows.filter((r) => r.yours).length)) : d.noList,
        href: CATALOGS[code] ? `/settings/suppliers/directory/${code.toLowerCase()}` : null,
      };
    })
    .sort((a, b) => Number(b.mine) - Number(a.mine) || collator.compare(a.name, b.name));
  return (
    <div className="flex flex-col gap-5">
      <SettingsTitle t={t.settings} section="suppliers" />
      <SupplierTabs t={d} current="directory" />
      <DirectoryGrid t={d} tiles={tiles} rows={listed.flatMap((code) => directoryRows(code, companies, d.nationwide))} />
    </div>
  );
}
