import { cache } from "react";
import { getOrganization } from "@/lib/organization";
import { createClient } from "@/lib/supabase/server";
import { getHomeLease } from "@/lib/housing";
import { extraParts, parseExtraId, type ExtraLink } from "@/lib/extras";
import { firstYear } from "@/lib/lease-rules";
import { type Property } from "@/lib/property-values";
import { isRentedHome, isUse, propertyUseOn, type UsePeriod } from "@/lib/uses";

export { landRegisterOf, paymentOf, propertyFormValues, streetTagsOf, type Property } from "@/lib/property-values";

// Row Level Security limits both reads to members; callers still run requireMember() first.
export const listProperties = cache(async (): Promise<Property[]> => listCompanyProperties((await getOrganization()).id));

// A company's properties (the rail counts what needs you in each): its main properties, never an extra linked to one
// (lib/extras.ts), so every list of properties (sidebar, Dashboard, Properties, Settings, calendar, Needs attention,
// exports) leaves extras out.
export const listCompanyProperties = cache(async (organizationId: string): Promise<Property[]> => {
  if (!organizationId) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.from("property").select("*").eq("organization_id", organizationId).is("main_property_id", null).order("street");
  if (error) throw error;
  return data;
});

// A company's extras, archived ones too, by name (lib/extras.ts extrasOf picks one main property's).
export const listExtras = cache(async (organizationId: string): Promise<Property[]> => {
  if (!organizationId) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.from("property").select("*").eq("organization_id", organizationId).not("main_property_id", "is", null).order("name");
  if (error) throw error;
  return data;
});

// An extra's link history (lib/extras.ts ExtraLink): Unlink, Sold and Link one you have are dated after its latest entry.
export async function getPropertyLinks(propertyId: string): Promise<ExtraLink[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("property_link").select("main_property_id, valid_from").eq("property_id", propertyId);
  if (error) throw error;
  return data;
}

// A main property's extras for its tabs (lib/extras.ts extraParts): the For select, the rows' tags, the chips.
// types: messages.property.types.
export const getExtraParts = async (property: Pick<Property, "id" | "organization_id" | "archived_at">, types: Record<string, string>) =>
  extraParts(await listCompanyAll(property.organization_id), property.id, types, property.archived_at);

// A company's properties and extras together, archived or unlinked ones too: the names a marked row shows.
export const listCompanyAll = async (organizationId: string) => {
  const [mains, extras] = await Promise.all([listCompanyProperties(organizationId), listExtras(organizationId)]);
  return [...mains, ...extras];
};

// A cost's, a document's or a reminder's For select as its action reads it (lib/extras.ts parseExtraId): the
// property itself, or one of its extras now; own: the row's extra, which it may keep. The database refuses any other
// too (KU007; lib/extras.ts extraRefusal answers it the same).
export async function extraOf(propertyId: string | null, formData: FormData, own: string | null = null) {
  const property = propertyId ? await getProperty(propertyId) : null;
  return parseExtraId(formData, property ? [...(await getExtraParts(property, {})).current.map(([id]) => id), own] : []);
}

// Every property's use history (docs/property-uses.md), by date, keyed by property id.
export const listPropertyUses = cache(async (): Promise<Map<string, UsePeriod[]>> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("property_use").select("property_id, use, valid_from").order("valid_from");
  if (error) throw error;
  const uses = new Map<string, UsePeriod[]>();
  for (const { property_id, use, valid_from } of data) {
    if (isUse(use)) uses.set(property_id, [...(uses.get(property_id) ?? []), { use, valid_from }]);
  }
  return uses;
});

export const getPropertyUses = async (propertyId: string): Promise<UsePeriod[]> => (await listPropertyUses()).get(propertyId) ?? [];

// The first year its year selectors go back to (lib/lease-rules.ts firstYear): the year bought or acquired; for a home
// we rent (no purchase), the year its rental agreement started.
export async function getFirstYear(property: Property, today: string): Promise<string> {
  const rentedHome = isRentedHome(property.ownership, propertyUseOn(await getPropertyUses(property.id), today));
  const from = rentedHome ? ((await getHomeLease(property.id))?.start_date ?? null) : property.purchase_year === null ? null : String(property.purchase_year);
  return firstYear(from, today);
}

// Properties with a lease, fixed cost, one-off cost, document, maintenance entry, tenant bill, a home's rental agreement,
// a booking or a reminder of its own: these can't be deleted, only archived.
// (Utilities without bills don't count: they go along when a property added by mistake is deleted.)
// Nor can a main property with extras (its links, current or past), or an extra with costs or a rental agreement
// marked with it.
export const listUsedPropertyIds = cache(async (): Promise<Set<string>> => {
  const supabase = await createClient();
  const results = await Promise.all([
    ...(["lease", "contract", "expense", "document", "maintenance", "home_lease", "booking", "reminder"] as const).map((table) => supabase.from(table).select("property_id")),
    supabase.from("utility").select("property_id, tenant_bill!inner(id)"),
    ...(["contract", "expense", "document", "maintenance", "reminder", "home_lease"] as const).map((table) => supabase.from(table).select("property_id:extra_id").not("extra_id", "is", null)),
    supabase.from("property_link").select("property_id:main_property_id").not("main_property_id", "is", null),
  ]);
  const used = new Set<string>();
  for (const { data, error } of results) {
    if (error) throw error;
    for (const row of data) if (row.property_id) used.add(row.property_id);
  }
  return used;
});

// Properties whose currency is fixed: they have a lease, a fixed cost or insurance, a one-off cost, a tenant bill, a
// maintenance cost, a home's rental agreement or a booking (the database's property_currency_fixed checks the same).
export const listPropertyIdsWithAmounts = cache(async (): Promise<Set<string>> => {
  const supabase = await createClient();
  const results = await Promise.all([
    ...(["lease", "contract", "expense", "home_lease", "booking"] as const).map((table) => supabase.from(table).select("property_id")),
    supabase.from("maintenance").select("property_id").not("cost_cents", "is", null),
    supabase.from("utility").select("property_id, tenant_bill!inner(id)"),
  ]);
  const ids = new Set<string>();
  for (const { data, error } of results) {
    if (error) throw error;
    for (const row of data) ids.add(row.property_id);
  }
  return ids;
});

// A new copy that is still empty (no property, company or reminder yet): only then can a backup be restored into it,
// so a restore never replaces data (restore_backup checks the same). Meant for owners, who can read every row.
export const isEmptyCopy = cache(async (): Promise<boolean> => {
  const supabase = await createClient();
  const counts = await Promise.all((["property", "company", "reminder"] as const).map((table) => supabase.from(table).select("id", { count: "exact", head: true })));
  for (const { error } of counts) if (error) throw error;
  return counts.every(({ count }) => count === 0);
});

export const UUID =/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const getProperty = cache(async (id: string): Promise<Property | null> => {
  if (!UUID.test(id)) return null; // a typo in the URL is "not found", not a database error
  const supabase = await createClient();
  const { data, error } = await supabase.from("property").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data;
});
