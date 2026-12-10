"use server";

import { revalidatePath } from "next/cache";
import { requireEditor } from "@/lib/auth";
import { getTenantBill, getUtilities, getUtility, listCompanies, utilityLabel } from "@/lib/costs";
import { removeItemDocuments } from "@/lib/documents";
import { messages } from "@/lib/i18n";
import { contractTitle, syncContractReminder } from "@/lib/reminders";
import { todayIso } from "@/lib/i18n/locale";
import { addMonths, billMonths, costLastMonths, pickYear } from "@/lib/lease-rules";
import { getFirstYear, getProperty } from "@/lib/properties";
import { addRow, changeRows, removeRows } from "@/lib/data/cost-writes";
import { tried } from "@/lib/tried";
import { parseTenantBill, parseUtility, type CostError } from "@/lib/validate";

// done: saved, so its dialog closes; year: a saved bill's, so the tab shows that year.
// refused: a utility's files that weren't added, with why (the utility itself was saved).
export type BillFormState = { errors?: Record<string, CostError>; values?: Record<string, string>; failed?: boolean; done?: boolean; year?: string; refused?: string[] };

const UTILITY_FIELDS = ["kind", "name", "companyId", "customerNumber", "meterNumber"];
const BILL_FIELDS = ["month", "amount"];

// What was typed, so a failed save keeps it.
const typed = (formData: FormData, fields: string[]) => ({
  values: Object.fromEntries(fields.map((field) => [field, String(formData.get(field) ?? "")])),
});

// Owners only (the database refuses co-owners too); the bills of an archived property stay as they were.
async function openProperty(propertyId: string) {
  await requireEditor();
  const property = await getProperty(propertyId);
  return property !== null && property.archived_at === null;
}

const companyIds = async () => (await listCompanies()).map((company) => company.id);

// The months a bill can be for: from its tab's first year (UtilityBills) to 24 months ahead (billMonths).
async function allowedMonths(propertyId: string) {
  const property = await getProperty(propertyId);
  if (!property) return [];
  const today = todayIso();
  const months = (await getUtilities(property.id)).flatMap((u) => u.tenant_bill.map((bill) => bill.month));
  return billMonths(today, pickYear(months, today, undefined, await getFirstYear(property, today)).years[0]);
}

// The tab shows the change and the dialog closes (on the year of a bill just saved: month).
function saved(month?: string): BillFormState {
  revalidatePath("/", "layout");
  return { done: true, year: month?.slice(0, 4) };
}

export async function addUtility(propertyId: string, _state: BillFormState, formData: FormData): Promise<BillFormState> {
  const state = typed(formData, UTILITY_FIELDS);
  if (!(await openProperty(propertyId))) return { failed: true, ...state };
  const parsed = parseUtility(formData, await companyIds());
  if (!parsed.ok) return { errors: parsed.errors, ...state };
  const actor = { userId: (await requireEditor()).id };
  // Its company and customer number are its first provider (lib/providers.ts), which covers the time before too.
  const { company_id, customer_number, ...utility } = parsed.value;
  const { data: id, error } = await tried(() => addRow(actor, "utility", { property_id: propertyId, ...utility }));
  if (error) return { failed: true, ...state };
  if (company_id || customer_number) {
    const first = { utility_id: id, valid_from: addMonths(todayIso(), 0), company_id, customer_number };
    const { error: providerError } = await tried(() => addRow(actor, "provider", first));
    if (providerError) {
      await removeRows(actor, "utility", { id }); // never a utility without the provider asked for
      return { failed: true, ...state };
    }
  }
  return saved();
}

export async function updateUtility(propertyId: string, utilityId: string, _state: BillFormState, formData: FormData): Promise<BillFormState> {
  const state = typed(formData, UTILITY_FIELDS);
  const utility = (await openProperty(propertyId)) ? await getUtility(propertyId, utilityId) : null;
  if (!utility) return { failed: true, ...state };
  const parsed = parseUtility(formData, await companyIds());
  if (!parsed.ok) return { errors: parsed.errors, ...state };
  const actor = { userId: (await requireEditor()).id };
  // Its company and customer number change in its Provider section, from a month on (provider-actions.ts).
  const { kind, name, meter_number } = parsed.value;
  const { error } = await tried(() => changeRows(actor, "utility", { id: utility.id }, { kind, name, meter_number }));
  if (error) return { failed: true, ...state };
  // Its contract reminder's title follows a new name.
  const t = messages((await requireEditor()).locale);
  const title = contractTitle(t.providers.reminderTitle, utilityLabel(t.tenantBills, { kind, name }));
  if (!(await syncContractReminder(propertyId, utility.provider, utility.last_month !== null, title))) return { failed: true, ...state };
  return saved();
}

// Stop tracking: the last month the utility is tracked (from its latest bill on), or none to track it on again. It
// then no longer shows in the years after; its bills stay and count as they did.
export async function stopUtility(propertyId: string, utilityId: string, _state: BillFormState, formData: FormData): Promise<BillFormState> {
  const lastMonth = String(formData.get("lastMonth") ?? "");
  const values = { lastMonth };
  const utility = (await openProperty(propertyId)) ? await getUtility(propertyId, utilityId) : null;
  if (!utility) return { failed: true, values };
  const months = costLastMonths(utility.tenant_bill.map((bill) => ({ valid_from: bill.month })), todayIso());
  if (lastMonth && !months.includes(lastMonth)) return { errors: { lastMonth: "invalidMonth" }, values };
  const actor = { userId: (await requireEditor()).id };
  const { error } = await tried(() => changeRows(actor, "utility", { id: utility.id }, { last_month: lastMonth || null }));
  if (error) return { failed: true, values };
  // Stopped, its contract no longer reminds; tracked on again, it does (lib/providers.ts contractReminder).
  const t = messages((await requireEditor()).locale);
  const title = contractTitle(t.providers.reminderTitle, utilityLabel(t.tenantBills, utility));
  if (!(await syncContractReminder(propertyId, utility.provider, lastMonth !== "", title))) return { failed: true, values };
  return saved();
}

// Only a utility without bills; the database refuses the others (the page hides the button for them).
export async function removeUtility(propertyId: string, utilityId: string) {
  if (!(await openProperty(propertyId))) return;
  const utility = await getUtility(propertyId, utilityId);
  if (!utility || utility.tenant_bill.length > 0) return;
  await removeItemDocuments(propertyId, { utility_id: utility.id }); // its documents go too
  const actor = { userId: (await requireEditor()).id };
  await removeRows(actor, "utility", { id: utility.id });
  revalidatePath("/", "layout");
}

export async function addTenantBill(propertyId: string, utilityId: string, _state: BillFormState, formData: FormData): Promise<BillFormState> {
  const state = typed(formData, BILL_FIELDS);
  const utility = (await openProperty(propertyId)) ? await getUtility(propertyId, utilityId) : null;
  if (!utility) return { failed: true, ...state };
  const parsed = parseTenantBill(formData, await allowedMonths(propertyId));
  if (!parsed.ok) return { errors: parsed.errors, ...state };
  const actor = { userId: (await requireEditor()).id };
  const { error } = await tried(() => addRow(actor, "tenant_bill", { utility_id: utility.id, ...parsed.value }));
  if (error) return { failed: true, ...state };
  return saved(parsed.value.month);
}

export async function updateTenantBill(propertyId: string, billId: string, _state: BillFormState, formData: FormData): Promise<BillFormState> {
  const state = typed(formData, BILL_FIELDS);
  const bill = (await openProperty(propertyId)) ? await getTenantBill(propertyId, billId) : null;
  if (!bill) return { failed: true, ...state };
  const parsed = parseTenantBill(formData, await allowedMonths(propertyId));
  if (!parsed.ok) return { errors: parsed.errors, ...state };
  const actor = { userId: (await requireEditor()).id };
  const { error } = await tried(() => changeRows(actor, "tenant_bill", { id: bill.id }, parsed.value));
  if (error) return { failed: true, ...state };
  return saved(parsed.value.month);
}

export async function removeTenantBill(propertyId: string, billId: string) {
  const bill = (await openProperty(propertyId)) ? await getTenantBill(propertyId, billId) : null;
  if (!bill) return;
  const actor = { userId: (await requireEditor()).id };
  await removeRows(actor, "tenant_bill", { id: bill.id });
  revalidatePath("/", "layout");
}
