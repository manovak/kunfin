"use server";

import { revalidatePath } from "next/cache";
import { requireEditor } from "@/lib/auth";
import { getContract, getCosts, listCompanies } from "@/lib/costs";
import { todayIso } from "@/lib/i18n/locale";
import { addMonths, costChangeMonths, costLastMonths, costStartMonths, inForce, renewalState } from "@/lib/lease-rules";
import { extraRefusal, undoableEnd } from "@/lib/extras";
import { extraOf, getProperty } from "@/lib/properties";
import { addRow, changeRows, removeRows } from "@/lib/data/cost-writes";
import { tried } from "@/lib/tried";
import { parseCostAmount, parseInsurance, parseRenewal } from "@/lib/validate";
import type { CostFormState } from "../bills/actions";

const POLICY_FIELDS = ["companyId", "startDate", "policyNumber", "coverage", "renewalDate", "extraId"];
const PREMIUM_FIELDS = ["validFrom", "amount"];

// What was typed, so a failed save keeps it.
const typed = (formData: FormData, fields: string[]) => ({
  values: Object.fromEntries(fields.map((field) => [field, String(formData.get(field) ?? "")])),
});

// Owners only (the database refuses co-owners too); an archived property stays as it was.
async function openProperty(propertyId: string) {
  await requireEditor();
  const property = await getProperty(propertyId);
  return property !== null && property.archived_at === null;
}

// A running policy: an ended one (its last month set) is kept as it was, under Past insurance.
async function policy(propertyId: string, contractId: string) {
  const contract = (await openProperty(propertyId)) ? await getContract(propertyId, contractId) : null;
  return contract?.kind === "insurance" && contract.last_month === null ? contract : null;
}

const companyIds = async () => (await listCompanies()).map((company) => company.id);

// Who changes it, for lib/data (which checks their role in the property's company).
const editor = async () => ({ userId: (await requireEditor()).id });

// One running policy per part of the property: the property itself (extra null) and each extra. Whether one runs for
// that part, other than the policy except (its own Edit). The database refuses a second too.
async function runsFor(propertyId: string, extraId: string | null, except?: string) {
  const { contracts } = await getCosts(propertyId);
  return contracts.some((c) => c.kind === "insurance" && c.last_month === null && (c.extra_id ?? null) === extraId && c.id !== except);
}

// A part that has one running: For left on Choose (null; the property itself isn't offered then, and the form doesn't
// stop it, being noValidate) is Required under For; otherwise the tab was out of date.
const taken = (extraId: string | null | undefined): CostFormState => (extraId === null ? { errors: { extraId: "required" } } : { failed: true });

// The premium is always per year; it counts in the result in full on the start date and every year on that day.
const premium = (formData: FormData, months: string[]) => {
  formData.set("frequency", "yearly");
  return parseCostAmount(formData, months);
};

// The tab shows the change and the dialog closes.
function saved(): CostFormState {
  revalidatePath("/", "layout");
  return { done: true };
}

export async function addPolicy(propertyId: string, _state: CostFormState, formData: FormData): Promise<CostFormState> {
  const state = typed(formData, [...POLICY_FIELDS, ...PREMIUM_FIELDS]);
  if (!(await openProperty(propertyId))) return { failed: true, ...state };
  const details = parseInsurance(formData, await companyIds());
  // The first premium is in force from the start date's month (it counts in full on the start date itself).
  if (details.ok) formData.set("validFrom", addMonths(details.value.start_date, 0));
  const amount = premium(formData, costStartMonths(todayIso()));
  const extra = await extraOf(propertyId, formData);
  // One running policy per part (Add offers only parts without one; this covers an old tab).
  if (extra.ok && (await runsFor(propertyId, extra.value ?? null))) return { ...taken(extra.value), ...state };
  if (!details.ok || !amount.ok || !extra.ok) {
    const { validFrom, ...amountErrors } = amount.ok ? {} : amount.errors;
    const errors = { ...amountErrors, ...(details.ok ? {} : details.errors) };
    return { errors: validFrom && !errors.startDate ? { ...errors, startDate: "invalidDate" } : errors, extraRefused: !extra.ok, ...state };
  }
  const actor = await editor();
  const { data, error } = await tried(() => addRow(actor, "contract", { property_id: propertyId, ...details.value, extra_id: extra.value ?? null }));
  if (error) return { ...extraRefusal(error), ...state };
  const { error: amountError } = await tried(() => addRow(actor, "contract_amount", { contract_id: data, ...amount.value }));
  if (amountError) {
    await removeRows(actor, "contract", { id: data }); // never leave a policy without a premium
    return { failed: true, ...state };
  }
  return saved();
}

export async function updatePolicy(propertyId: string, contractId: string, _state: CostFormState, formData: FormData): Promise<CostFormState> {
  const state = typed(formData, POLICY_FIELDS);
  const contract = await policy(propertyId, contractId);
  if (!contract) return { failed: true, ...state };
  const parsed = parseInsurance(formData, await companyIds());
  const extra = await extraOf(propertyId, formData, contract.extra_id);
  if (extra.ok && extra.value !== undefined && (await runsFor(propertyId, extra.value, contract.id))) return { ...taken(extra.value), ...state };
  if (!parsed.ok || !extra.ok) return { errors: parsed.ok ? {} : parsed.errors, extraRefused: !extra.ok, ...state };
  const actor = await editor();
  const { error } = await tried(() => changeRows(actor, "contract", { id: contract.id }, { ...parsed.value, ...(extra.value === undefined ? {} : { extra_id: extra.value }) }));
  if (error) return { ...extraRefusal(error), ...state };
  return saved();
}

// A new premium from the 1st of a month; earlier years keep the old one.
export async function changePremium(propertyId: string, contractId: string, _state: CostFormState, formData: FormData): Promise<CostFormState> {
  const state = typed(formData, PREMIUM_FIELDS);
  const contract = await policy(propertyId, contractId);
  if (!contract) return { failed: true, ...state };
  const parsed = premium(formData, costChangeMonths(contract, todayIso()));
  if (!parsed.ok) return { errors: parsed.errors, ...state };
  const actor = await editor();
  const { error } = await tried(() => addRow(actor, "contract_amount", { contract_id: contract.id, ...parsed.value }));
  if (error) return { failed: true, ...state };
  return saved();
}

// Ends a policy (a new one replaces it): its premium counts up to and including lastMonth, then it shows under Past
// insurance with its documents and a new one can be added. The allowed months come from the saved policy.
export async function endPolicy(propertyId: string, contractId: string, _state: CostFormState, formData: FormData): Promise<CostFormState> {
  const state = typed(formData, ["lastMonth"]);
  const contract = await policy(propertyId, contractId);
  if (!contract) return { failed: true, ...state };
  const lastMonth = String(formData.get("lastMonth") ?? "");
  if (!costLastMonths(contract.contract_amount, todayIso()).includes(lastMonth)) return { errors: { lastMonth: "invalidMonth" }, ...state };
  const actor = await editor();
  const { error } = await tried(() => changeRows(actor, "contract", { id: contract.id }, { last_month: lastMonth }));
  if (error) return { failed: true, ...state };
  revalidatePath("/", "layout");
  return { done: true }; // the End insurance dialog closes; the page shows it under Past insurance
}

// Undo End insurance, for a policy ended by mistake: the latest ended one of its part (the property or an extra) runs
// again (its last month cleared), only while no other policy runs for that part (the database refuses a second too).
export async function reopenPolicy(propertyId: string, contractId: string) {
  if (!(await openProperty(propertyId))) return;
  if (!undoableEnd((await getCosts(propertyId)).contracts.filter((c) => c.kind === "insurance"), contractId)) return;
  const actor = await editor();
  await changeRows(actor, "contract", { id: contractId }, { last_month: null });
  revalidatePath("/", "layout");
}

// "Renewed": paid for the next term, so the renewal date moves on to the one picked, and the premium from then on is
// the one entered: a changed premium counts from the renewed date's month (the same one adds nothing). Only from 30
// days before the date (or once it has passed), so a second save can't skip a year.
export async function renewPolicy(propertyId: string, contractId: string, _state: CostFormState, formData: FormData): Promise<CostFormState> {
  const state = typed(formData, ["renewalDate", "amount"]);
  const contract = await policy(propertyId, contractId);
  if (!contract?.renewal_date || renewalState(contract.renewal_date, todayIso()) === "ok") return { failed: true, ...state };
  const parsed = parseRenewal(formData, contract.renewal_date);
  if (!parsed.ok) return { errors: parsed.errors, ...state };
  const actor = await editor();
  const { amount_cents } = parsed.value;
  if (inForce(contract.contract_amount, contract.renewal_date)?.amount_cents !== amount_cents) {
    const from = addMonths(contract.renewal_date, 0);
    const same = contract.contract_amount.find((a) => a.valid_from === from);
    const { error } = same
      ? await tried(() => changeRows(actor, "contract_amount", { id: same.id }, { amount_cents }))
      : await tried(() => addRow(actor, "contract_amount", { contract_id: contract.id, valid_from: from, amount_cents, frequency: "yearly" }));
    if (error) return { failed: true, ...state };
  }
  const { error } = await tried(() => changeRows(actor, "contract", { id: contract.id }, { renewal_date: parsed.value.renewal_date }));
  if (error) return { failed: true, ...state };
  return saved();
}

// For a policy added by mistake; the database refuses one that still has documents (the page says so).
export async function removePolicy(propertyId: string, contractId: string) {
  const contract = await policy(propertyId, contractId);
  if (!contract) return;
  const actor = await editor();
  await removeRows(actor, "contract", { id: contract.id });
  revalidatePath("/", "layout");
}
