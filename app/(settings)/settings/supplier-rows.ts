import type { CompanyCategory } from "@/lib/companies";
import { listCompanies, listCompanyUses } from "@/lib/costs";
import type { Messages } from "@/lib/i18n/en";
import { plural, type Locale } from "@/lib/i18n/locale";
import { linkedEntry } from "@/lib/supplier-catalog";
import type { SupplierRow } from "./supplier-list";

// One group's companies for Settings → Suppliers or Maintenance companies, alphabetically, each with how often it is used.
// A supplier stands for a list entry when it was added from or linked to it, or has its name (lib/supplier-catalog
// linkedEntry): it then shows that list's tag, and the list's website while it has none of its own.
export async function supplierRows(category: CompanyCategory, locale: Locale, t: Messages["manage"]): Promise<SupplierRow[]> {
  const [companies, uses] = await Promise.all([listCompanies(), listCompanyUses()]);
  return companies
    .filter((c) => c.category === category)
    .map((c) => {
      const n = uses.get(c.id) ?? 0;
      const link = category === "bills" ? linkedEntry(c) : null;
      return {
        id: c.id,
        name: c.name,
        category: c.category,
        website: c.website,
        list: link?.country ?? null,
        catalogKey: link?.catalogKey ?? null,
        listWebsite: link?.entry.website ?? null,
        uses: n,
        used: plural(locale, n, t.list.used),
      };
    });
}
