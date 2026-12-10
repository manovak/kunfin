"use server";

import { revalidatePath } from "next/cache";
import { requireEditor } from "@/lib/auth";
import { getContract, getExpense, listCompanies } from "@/lib/costs";
import { removeItemDocuments } from "@/lib/documents";
import { messages } from "@/lib/i18n";
import { todayIso } from "@/lib/i18n/locale";
import { costChangeMonths, costLastMonths, costStartMonths } from "@/lib/lease-rules";
import { extraRefusal } from "@/lib/extras";
import { extraOf, getProperty } from "@/lib/properties";
import { contractTitle, getCostReminders, syncContractReminder } from "@/lib/reminders";
import { addRow, changeRows, removeRows } from "@/lib/data/cost-writes";
import { costsOf } from "@/lib/data/costs";
import { tried } from "@/lib/tried";
import { OWNER_COST_KINDS, parseCostAmount, parseCostDetails, parseCostReminder, parseExpense, type CostError } from "@/lib/validate";

// done: saved, so the dialog the form sits in closes. id: a new one-off cost's, so its receipts can follow it.
// extraRefused: its For select named an extra that isn't the property's (components/extra-parts.tsx says so).
export type CostFormState = { errors?: Record<string, CostError>; values?: Record<string, string>; failed?: boolean; done?: boolean; id?: string; extraRefused?: boolean };

const DETAIL_FIELDS = ["kind", "name", "companyId", "customerNumber", "lastMonth", "remind", "remindOn", "extraId"];
const AMOUNT_FIELDS = ["validFrom", "amount", "frequency"];
const EXPENSE_FIELDS = ["spentOn", "description", "amount", "companyId", "extraId"];

// What was typed, so a failed save keeps it.
const typed = (formData: FormData, fields: string[]) => ({
  values: Object.fromEntries(fields.map((field) => [field, String(formData.get(field) ?? "")])),
});

// Owners only (the database refuses co-owners too); the costs of an archived property stay as they were.
async function openProperty(propertyId: string) {
  await requireEditor();
  const property = await getProperty(propertyId);
  return property !== null && property.archived_at === null;
}

// Who changes it, for lib/data (which checks their role in the property's company).
const editor = async () => ({ userId: (await requireEditor()).id });

// "Paid to" must be one of the saved companies.
const companyIds = async () => (await listCompanies()).map((company) => company.id);

// A cost's reminder as saved: titled like the cost (its own name, or its type in the owner's language), for its
// property, repeating like its amount (a frequency is also a reminder repeat), next due on dueOn.
// Marked with the cost's extra, as the cost is.
async function reminderRow(propertyId: string, contractId: string, cost: { kind: string; name: string | null; extra_id: string | null }, repeat: string, dueOn: string) {
  const { locale } = await requireEditor();
  const kind = OWNER_COST_KINDS.find((k) => k === cost.kind);
  const title = cost.name ?? (kind ? messages(locale).costs.kinds[kind] : cost.kind);
  return { property_id: propertyId, contract_id: contractId, title, due_on: dueOn, starts_on: dueOn, repeat, extra_id: cost.extra_id };
}

// The tab shows the change and the dialog closes.
function saved(): CostFormState {
  revalidatePath("/", "layout");
  return { done: true };
}

export async function addFixedCost(propertyId: string, _state: CostFormState, formData: FormData): Promise<CostFormState> {
  const state = typed(formData, [...DETAIL_FIELDS, ...AMOUNT_FIELDS]);
  if (!(await openProperty(propertyId))) return { failed: true, ...state };
  const details = parseCostDetails(formData, await companyIds());
  const amount = parseCostAmount(formData, costStartMonths(todayIso()));
  const remind = parseCostReminder(formData);
  const extra = await extraOf(propertyId, formData);
  if (!details.ok || !amount.ok || !remind.ok || !extra.ok) {
    return { errors: { ...(details.ok ? {} : details.errors), ...(amount.ok ? {} : amount.errors), ...(remind.ok ? {} : remind.errors) }, extraRefused: !extra.ok, ...state };
  }
  const actor = await editor();
  // Its company and customer number are its first provider (below), not the cost's own.
  const { company_id, customer_number, ...cost } = details.value;
  const extra_id = extra.value ?? null;
  const { data: id, error } = await tried(() => addRow(actor, "contract", { property_id: propertyId, ...cost, extra_id }));
  if (error) return { ...extraRefusal(error), ...state };
  const { error: amountError } = await tried(() => addRow(actor, "contract_amount", { contract_id: id, ...amount.value }));
  const reminder = remind.value && (await reminderRow(propertyId, id, { ...details.value, extra_id }, amount.value.frequency, remind.value.due_on));
  const { error: reminderError } = amountError || !reminder ? { error: null } : await tried(() => addRow(actor, "reminder", reminder));
  // Its first provider (lib/providers.ts), from its first amount's month.
  const first = { contract_id: id, valid_from: amount.value.valid_from, company_id, customer_number };
  const { error: providerError } = amountError || reminderError || !(company_id || customer_number) ? { error: null } : await tried(() => addRow(actor, "provider", first));
  if (amountError || reminderError || providerError) {
    await removeRows(actor, "contract", { id }); // never leave a cost without its amount, reminder or provider asked for
    return { failed: true, ...state };
  }
  return saved();
}

export async function updateFixedCost(propertyId: string, contractId: string, _state: CostFormState, formData: FormData): Promise<CostFormState> {
  const state = typed(formData, DETAIL_FIELDS);
  const contract = (await openProperty(propertyId)) ? await getContract(propertyId, contractId) : null;
  if (!contract || contract.kind === "insurance") return { failed: true, ...state };
  const parsed = parseCostDetails(formData, await companyIds(), costLastMonths(contract.contract_amount, todayIso()));
  const remind = parseCostReminder(formData);
  const extra = await extraOf(propertyId, formData, contract.extra_id);
  if (!parsed.ok || !remind.ok || !extra.ok) {
    return { errors: { ...(parsed.ok ? {} : parsed.errors), ...(remind.ok ? {} : remind.errors) }, extraRefused: !extra.ok, ...state };
  }
  const actor = await editor();
  // Who it is paid to changes in its Paid to section, from a month on (provider-actions.ts).
  const { kind, name } = parsed.value;
  const lastMonth = "last_month" in parsed.value ? { last_month: parsed.value.last_month } : {};
  const extra_id = extra.value === undefined ? contract.extra_id : extra.value;
  const { error } = await tried(() => changeRows(actor, "contract", { id: contract.id }, { kind, name, ...lastMonth, extra_id }));
  if (error) return { ...extraRefusal(error), ...state };
  // Its reminder: on (renamed with the cost and repeating like its latest amount; a new date also becomes the date
  // later times count from), or off (removed; the times already done stay in the Done list).
  const existing = (await getCostReminders(propertyId)).get(contract.id);
  const frequency = contract.contract_amount.at(-1)?.frequency ?? "monthly"; // amounts come oldest first
  const row = remind.value && (await reminderRow(propertyId, contract.id, { ...parsed.value, extra_id }, frequency, remind.value.due_on));
  const { error: reminderError } = row
    ? existing
      ? await tried(() => changeRows(actor, "reminder", { contract_id: contract.id }, existing.due_on === row.due_on ? { title: row.title, repeat: row.repeat, extra_id } : row))
      : await tried(() => addRow(actor, "reminder", row))
    : existing
      ? await tried(() => removeRows(actor, "reminder", { contract_id: contract.id }))
      : { error: null };
  if (reminderError) return { failed: true, ...state };
  // Its contract's end reminds while it runs; once a last month is set (it ends), no longer.
  const stopped = ("last_month" in parsed.value ? parsed.value.last_month : contract.last_month) !== null;
  const t = messages((await requireEditor()).locale);
  const kindLabel = OWNER_COST_KINDS.find((k) => k === kind);
  const title = contractTitle(t.providers.reminderTitle, name ?? (kindLabel ? t.costs.kinds[kindLabel] : kind));
  if (!(await syncContractReminder(propertyId, contract.provider, stopped, title))) return { failed: true, ...state };
  return saved();
}

// A new amount from the 1st of a month; the allowed months come from the saved cost, not from the form.
export async function changeCostAmount(propertyId: string, contractId: string, _state: CostFormState, formData: FormData): Promise<CostFormState> {
  const state = typed(formData, AMOUNT_FIELDS);
  const contract = (await openProperty(propertyId)) ? await getContract(propertyId, contractId) : null;
  if (!contract || contract.kind === "insurance") return { failed: true, ...state };
  const parsed = parseCostAmount(formData, costChangeMonths(contract, todayIso()));
  if (!parsed.ok) return { errors: parsed.errors, ...state };
  const value = parsed.value;
  const { error } = await tried(async () => addRow(await editor(), "contract_amount", { contract_id: contract.id, ...value }));
  if (error) return { failed: true, ...state };
  await followLatestAmount(propertyId, contract.id);
  return saved();
}

// A typo in an amount (a fixed cost's or a premium, always yearly): its amount and how often change, its month stays.
// Results so far change with it (the dialog says so).
export async function correctCostAmount(propertyId: string, contractId: string, amountId: string, _state: CostFormState, formData: FormData): Promise<CostFormState> {
  const state = typed(formData, AMOUNT_FIELDS);
  const contract = (await openProperty(propertyId)) ? await getContract(propertyId, contractId) : null;
  const amount = contract?.contract_amount.find((a) => a.id === amountId);
  if (!contract || !amount) return { failed: true, ...state };
  if (contract.kind === "insurance") formData.set("frequency", "yearly");
  formData.set("validFrom", amount.valid_from);
  const parsed = parseCostAmount(formData, [amount.valid_from]);
  if (!parsed.ok) return { errors: parsed.errors, ...state };
  const { amount_cents, frequency } = parsed.value;
  const { error } = await tried(async () => changeRows(await editor(), "contract_amount", { id: amount.id, contract_id: contract.id }, { amount_cents, frequency }));
  if (error) return { failed: true, ...state };
  await followLatestAmount(propertyId, contract.id);
  return saved();
}

// Any amount but the first can go (one added by mistake, started or not); the database refuses the first, which sets
// when the cost starts.
export async function removeCostAmount(propertyId: string, contractId: string, amountId: string) {
  if (!(await openProperty(propertyId))) return;
  await removeRows(await editor(), "contract_amount", { id: amountId, contract_id: contractId });
  await followLatestAmount(propertyId, contractId);
  revalidatePath("/", "layout");
}

// A cost's reminder repeats like its latest amount, so a new amount paid more or less often (monthly, every 3 months,
// yearly) moves the reminder along, and removing that change moves it back. A cost without one (or an insurance
// premium) has nothing to update.
async function followLatestAmount(propertyId: string, contractId: string) {
  const actor = await editor();
  const [contract] = (await costsOf(actor, propertyId, contractId)).contracts; // read again: its amounts just changed
  const latest = contract?.contract_amount.at(-1); // oldest first
  if (!latest) return;
  await changeRows(actor, "reminder", { contract_id: contractId }, { repeat: latest.frequency });
}

// For a cost added by mistake: the cost and all its amounts.
export async function removeFixedCost(propertyId: string, contractId: string) {
  if (!(await openProperty(propertyId))) return;
  const contract = await getContract(propertyId, contractId);
  if (!contract || contract.kind === "insurance") return; // a policy is removed on Insurance
  await removeItemDocuments(propertyId, { contract_id: contract.id }); // its documents go too
  await removeRows(await editor(), "contract", { id: contract.id });
  revalidatePath("/", "layout");
}

export async function addExpense(propertyId: string, _state: CostFormState, formData: FormData): Promise<CostFormState> {
  const state = typed(formData, EXPENSE_FIELDS);
  if (!(await openProperty(propertyId))) return { failed: true, ...state };
  const parsed = parseExpense(formData, await companyIds());
  const extra = await extraOf(propertyId, formData);
  if (!parsed.ok || !extra.ok) return { errors: parsed.ok ? {} : parsed.errors, extraRefused: !extra.ok, ...state };
  const values = { property_id: propertyId, ...parsed.value, extra_id: extra.value ?? null };
  const { data: id, error } = await tried(async () => addRow(await editor(), "expense", values));
  if (error) return { ...extraRefusal(error), ...state };
  return { ...saved(), id };
}

export async function updateExpense(propertyId: string, expenseId: string, _state: CostFormState, formData: FormData): Promise<CostFormState> {
  const state = typed(formData, EXPENSE_FIELDS);
  const expense = (await openProperty(propertyId)) ? await getExpense(propertyId, expenseId) : null;
  if (!expense) return { failed: true, ...state };
  const parsed = parseExpense(formData, await companyIds());
  const extra = await extraOf(propertyId, formData, expense.extra_id);
  if (!parsed.ok || !extra.ok) return { errors: parsed.ok ? {} : parsed.errors, extraRefused: !extra.ok, ...state };
  const change = { ...parsed.value, ...(extra.value === undefined ? {} : { extra_id: extra.value }) };
  const { error } = await tried(async () => changeRows(await editor(), "expense", { id: expense.id }, change));
  if (error) return { ...extraRefusal(error), ...state };
  return saved();
}

// For a cost added by mistake, with its receipts: their files first, then their rows, then the cost.
export async function removeExpense(propertyId: string, expenseId: string) {
  if (!(await openProperty(propertyId))) return;
  const expense = await getExpense(propertyId, expenseId);
  if (!expense) return;
  await removeItemDocuments(propertyId, { expense_id: expense.id }); // its receipts go too
  await removeRows(await editor(), "expense", { id: expense.id });
  revalidatePath("/", "layout");
}
