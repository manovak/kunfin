import { cache } from "react";
import { getActor, type Member } from "@/lib/auth";
import { companiesUsedBy, costsOf, tenantBillOf, utilitiesOf } from "@/lib/data/costs";
import { listSuppliers, supplierUses } from "@/lib/data/suppliers";
import { companyChoices, type CompanyCategory, type CompanyPick } from "@/lib/companies";
import { messages } from "@/lib/i18n";
import type { Messages } from "@/lib/i18n/en";
import { formatMoney, type Locale } from "@/lib/i18n/locale";
import { UUID } from "@/lib/properties";
import { FREQUENCIES, UTILITY_KINDS } from "@/lib/validate";
import type { Tables } from "@/lib/supabase/database.types";
import { canEdit } from "@/lib/roles";
import { countryName, isCountry } from "@/lib/countries";
import { pickList } from "@/lib/supplier-catalog";
import type { CatalogKind } from "@/lib/supplier-directory";

export type Company = Tables<"company">;
export type ContractAmount = Tables<"contract_amount">;
type PaidTo = { company: Pick<Company, "name"> | null };
// Who a utility or a fixed cost is paid to over time (lib/providers.ts), oldest first, each with its company's name.
export type Provider = Tables<"provider"> & PaidTo;
export type Contract = Tables<"contract"> & PaidTo & { contract_amount: ContractAmount[]; provider: Provider[] };
export type Expense = Tables<"expense"> & PaidTo;

// A property's fixed costs (oldest first, amounts by month) and one-off costs (newest first), in the companies you can
// see (lib/data/costs.ts).
export const getCosts = cache(async (propertyId: string): Promise<{ contracts: Contract[]; expenses: Expense[] }> => {
  const actor = await getActor();
  return actor ? costsOf(actor, propertyId) : { contracts: [], expenses: [] };
});

export const getContract = cache(async (propertyId: string, contractId: string): Promise<Contract | null> => {
  if (!UUID.test(contractId)) return null; // a typo in the URL is "not found", not a database error
  const actor = await getActor();
  return actor ? ((await costsOf(actor, propertyId, contractId)).contracts[0] ?? null) : null;
});

export const getExpense = cache(async (propertyId: string, expenseId: string): Promise<Expense | null> => {
  if (!UUID.test(expenseId)) return null;
  return (await getCosts(propertyId)).expenses.find((e) => e.id === expenseId) ?? null;
});

// The companies to pick "Paid to" from, by name (lib/data/suppliers.ts; none for someone signed out).
export const listCompanies = cache(async (): Promise<Company[]> => {
  const actor = await getActor();
  return actor ? listSuppliers(actor) : [];
});

export type TenantBill = Tables<"tenant_bill">;
export type Utility = Tables<"utility"> & { tenant_bill: TenantBill[]; provider: Provider[] };
// A property's utilities (paid by the tenant) with all their bills, by month; the page sorts them by type.
export const getUtilities = cache(async (propertyId: string): Promise<Utility[]> => {
  const actor = await getActor();
  return actor ? utilitiesOf(actor, propertyId) : [];
});

export const getUtility = cache(async (propertyId: string, utilityId: string): Promise<Utility | null> => {
  if (!UUID.test(utilityId)) return null;
  const actor = await getActor();
  return actor ? ((await utilitiesOf(actor, propertyId, utilityId))[0] ?? null) : null;
});

// "Electricity", "Electricity · Grid" with its own name (optional for every type), or an Other's own name ("Heating").
export function utilityLabel(t: Messages["tenantBills"], utility: { kind: string; name: string | null }) {
  const kind = UTILITY_KINDS.find((k) => k === utility.kind);
  const type = kind ? t.kinds[kind] : utility.kind;
  if (!utility.name) return type;
  return utility.kind === "other" ? utility.name : `${type} · ${utility.name}`;
}

// One bill, only if its utility belongs to this property.
export const getTenantBill = cache(async (propertyId: string, billId: string) => {
  if (!UUID.test(billId)) return null;
  const actor = await getActor();
  return actor ? tenantBillOf(actor, propertyId, billId) : null;
});

// "€50.00 per month", in the amount's currency (its property's)
export function formatCostAmount(locale: Locale, t: Messages["costs"], amount: Pick<ContractAmount, "amount_cents" | "frequency" | "currency">) {
  const frequency = FREQUENCIES.find((f) => f === amount.frequency);
  return `${formatMoney(locale, amount.amount_cents, amount.currency)} ${frequency ? t.per[frequency] : ""}`.trim();
}

// For a company picker (components/company-picker.tsx): one group's companies plus the one already picked, those used
// on this property first (lib/companies.ts companyChoices); whether the viewer may add one there (owners add
// companies, as in Settings → Suppliers); and its texts.
// place: the property, for a bill's picker to offer its country's list (suggestions for its region before typing; the
// list from 3 letters); kind: the bill's kind when its form has no Kind (insurance).
export function companyPick(
  companies: Company[],
  category: CompanyCategory,
  used: Set<string>,
  member: Member,
  picked: string | null = null,
  place: { country: string; postal_code: string | null; city: string | null } | null = null,
  kind: CatalogKind | null = null,
): CompanyPick {
  const t = messages(member.locale).manage;
  const canAdd = canEdit(member);
  return {
    choices: companyChoices(companies, category, used, picked),
    category,
    canAdd,
    t: { fields: t.fields, categories: t.categories, errors: t.errors, save: t.save, cancel: t.cancel, saveFailed: t.saveFailed, exists: t.exists, selectExisting: t.selectExisting, addCompany: t.addCompany, picker: t.picker },
    list: category === "bills" && canAdd && place ? pickListFor(place.country, place.postal_code, place.city, companies, member.locale) : null,
    kind,
  };
}

// Once per page for all its pickers (the same object, so the page sends it once).
const pickListFor = cache((country: string, postalCode: string | null, city: string | null, companies: Company[], locale: Locale) => {
  const d = messages(locale).manage.directory;
  return pickList(country, { postal_code: postalCode, city }, companies, { nationwide: d.nationwide, kinds: d.kinds, country: isCountry(country) ? countryName(locale, country) : country });
});

// The companies this property already uses (its insurance, one-off costs, maintenance, and its utilities' and fixed
// costs' providers), listed first when picking one.
export const getPropertyCompanyIds = cache(async (propertyId: string): Promise<Set<string>> => {
  const actor = await getActor();
  return actor ? companiesUsedBy(actor, propertyId) : new Set<string>();
});

// How many records use each company, for the list in Settings → Suppliers (a company in use cannot be removed).
export const listCompanyUses = cache(async (): Promise<Map<string, number>> => {
  const actor = await getActor();
  return actor ? supplierUses(actor) : new Map();
});
