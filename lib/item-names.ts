import { getCosts, getUtilities, utilityLabel } from "@/lib/costs";
import { extraTag, withExtraName } from "@/lib/extras";
import { messages } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/locale";
import { getExtraParts, getProperty } from "@/lib/properties";
import type { Item } from "@/lib/result";
import { OWNER_COST_KINDS } from "@/lib/validate";

// What each amount a property's result counts was (lib/result.ts items): rent, a fixed cost by its name or type, the
// insurance and its insurer, a one-off cost or the maintenance by what it was, the loan, a utility bill by its utility.
// "How is this calculated?" and the Excel export name amounts the same way; one for an extra of the property ends with
// the extra's name ("Insurance · Allianz · Parking 1").
export async function itemNamer(propertyId: string, locale: Locale): Promise<(item: Item) => string> {
  const { result: r, costs: tc, tenantBills: tb, common, property: tp } = messages(locale);
  const [{ contracts }, utilities, property] = await Promise.all([getCosts(propertyId), getUtilities(propertyId), getProperty(propertyId)]);
  const parts = property ? await getExtraParts(property, tp.types) : { current: [], names: new Map<string, string>() };
  const contract = new Map(contracts.map((c) => [c.id, c]));
  const utility = new Map(utilities.map((u) => [u.id, u]));
  const name = (item: Item): string => {
    const c = item.id ? contract.get(item.id) : undefined;
    const kind = OWNER_COST_KINDS.find((k) => k === c?.kind);
    switch (item.type) {
      case "rent":
        return r.rent;
      case "cost":
        return c?.name ?? (kind ? tc.kinds[kind] : (c?.kind ?? ""));
      case "insurance":
        return c?.company?.name ? `${r.insurance} · ${c.company.name}` : r.insurance;
      case "oneOff":
        return item.label ?? r.oneOff;
      case "maintenance":
        return item.label ? `${r.maintenance}: ${item.label}` : r.maintenance;
      case "loan":
        return r.loan;
      case "homeRent":
        return r.homeRent;
      case "homeDeposit":
        return r.homeDeposit;
      case "booking":
        return r.booking;
      case "touristTax":
        return r.touristTax;
      case "utility": {
        const u = item.id ? utility.get(item.id) : undefined;
        return u ? utilityLabel(tb, u) : r.utility;
      }
    }
  };
  return (item) => withExtraName(name(item), extraTag(parts, item.extraId, common.extras.extra));
}
