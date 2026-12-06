import { cache } from "react";
import { getActor, type Member } from "@/lib/auth";
import { listSuppliers } from "@/lib/data/suppliers";
import { companyChoices, type CompanyCategory, type CompanyPick } from "@/lib/companies";
import { messages } from "@/lib/i18n";
import type { Messages } from "@/lib/i18n/en";
import { formatMoney, type Locale } from "@/lib/i18n/locale";
import { UUID } from "@/lib/properties";
import { FREQUENCIES, UTILITY_KINDS } from "@/lib/validate";
import { createClient } from "@/lib/supabase/server";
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

const WITH_AMOUNTS = "*, company(name), contract_amount(*), provider(*, company(name))";
const WITH_COMPANY = "*, company(name)";

// A property's fixed costs (oldest first, amounts by month) and one-off costs (newest first).
export const getCosts = cache(async (propertyId: string) => {
  const supabase = await createClient();
  const [contracts, expenses] = await Promise.all([
    supabase
      .from("contract")
      .select(WITH_AMOUNTS)
      .eq("property_id", propertyId)
      .order("created_at")
      .order("valid_from", { referencedTable: "contract_amount" })
      .order("valid_from", { referencedTable: "provider" }),
    supabase
      .from("expense")
      .select(WITH_COMPANY)
      .eq("property_id", propertyId)
      .order("spent_on", { ascending: false })
      .order("created_at", { ascending: false }),
  ]);
  if (contracts.error) throw contracts.error;
  if (expenses.error) throw expenses.error;
  return { contracts: contracts.data, expenses: expenses.data };
});

export const getContract = cache(async (propertyId: string, contractId: string): Promise<Contract | null> => {
  if (!UUID.test(contractId)) return null; // a typo in the URL is "not found", not a database error
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("contract")
    .select(WITH_AMOUNTS)
    .eq("id", contractId)
    .eq("property_id", propertyId)
    .order("valid_from", { referencedTable: "contract_amount" })
    .order("valid_from", { referencedTable: "provider" })
    .maybeSingle();
  if (error) throw error;
  return data;
});

export const getExpense = cache(async (propertyId: string, expenseId: string): Promise<Expense | null> => {
  if (!UUID.test(expenseId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("expense").select(WITH_COMPANY).eq("id", expenseId).eq("property_id", propertyId).maybeSingle();
  if (error) throw error;
  return data;
});

// The companies to pick "Paid to" from, by name (lib/data/suppliers.ts; none for someone signed out).
export const listCompanies = cache(async (): Promise<Company[]> => {
  const actor = await getActor();
  return actor ? listSuppliers(actor) : [];
});

export type TenantBill = Tables<"tenant_bill">;
export type Utility = Tables<"utility"> & { tenant_bill: TenantBill[]; provider: Provider[] };
const WITH_BILLS = "*, tenant_bill(*), provider(*, company(name))";

// A property's utilities (paid by the tenant) with all their bills, by month; the page sorts them by type.
export const getUtilities = cache(async (propertyId: string): Promise<Utility[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("utility")
    .select(WITH_BILLS)
    .eq("property_id", propertyId)
    .order("created_at")
    .order("month", { referencedTable: "tenant_bill" })
    .order("valid_from", { referencedTable: "provider" });
  if (error) throw error;
  return data;
});

export const getUtility = cache(async (propertyId: string, utilityId: string): Promise<Utility | null> => {
  if (!UUID.test(utilityId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("utility")
    .select(WITH_BILLS)
    .eq("id", utilityId)
    .eq("property_id", propertyId)
    .order("valid_from", { referencedTable: "provider" })
    .maybeSingle();
  if (error) throw error;
  return data;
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
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tenant_bill")
    .select("*, utility!inner(property_id, kind, name)")
    .eq("id", billId)
    .eq("utility.property_id", propertyId)
    .maybeSingle();
  if (error) throw error;
  return data;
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
  const supabase = await createClient();
  const results = await Promise.all([
    supabase.from("contract").select("company_id").eq("property_id", propertyId).not("company_id", "is", null),
    supabase.from("expense").select("company_id").eq("property_id", propertyId).not("company_id", "is", null),
    supabase.from("maintenance").select("company_id").eq("property_id", propertyId).not("company_id", "is", null),
  ]);
  const used = new Set<string>();
  for (const { data, error } of results) {
    if (error) throw error;
    for (const { company_id } of data) if (company_id) used.add(company_id);
  }
  // Its utilities' and fixed costs' providers over time.
  const providers = await supabase.from("provider").select("company_id, utility(property_id), contract(property_id)").not("company_id", "is", null);
  if (providers.error) throw providers.error;
  for (const p of providers.data) if (p.company_id && (p.utility?.property_id === propertyId || p.contract?.property_id === propertyId)) used.add(p.company_id);
  return used;
});

// How many records use each company, for the list in Settings → Suppliers (a company in use cannot be removed).
export const listCompanyUses = cache(async (): Promise<Map<string, number>> => {
  const supabase = await createClient();
  const results = await Promise.all([
    supabase.from("contract").select("company_id").not("company_id", "is", null),
    supabase.from("expense").select("company_id").not("company_id", "is", null),
    supabase.from("maintenance").select("company_id").not("company_id", "is", null),
    supabase.from("provider").select("company_id").not("company_id", "is", null),
  ]);
  const uses = new Map<string, number>();
  for (const { data, error } of results) {
    if (error) throw error;
    for (const { company_id } of data) if (company_id) uses.set(company_id, (uses.get(company_id) ?? 0) + 1);
  }
  return uses;
});
