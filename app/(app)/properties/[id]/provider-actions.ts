"use server";

import { revalidatePath } from "next/cache";
import { requireEditor } from "@/lib/auth";
import { getContract, getUtility, listCompanies, utilityLabel } from "@/lib/costs";
import { messages } from "@/lib/i18n";
import { todayIso } from "@/lib/i18n/locale";
import { addMonths } from "@/lib/lease-rules";
import { getProperty } from "@/lib/properties";
import { providerMonths } from "@/lib/providers";
import { contractTitle, syncContractReminder } from "@/lib/reminders";
import { getActor } from "@/lib/auth";
import { addRow, changeRows, providerOwner, removeRows } from "@/lib/data/cost-writes";
import { costsOf, utilitiesOf } from "@/lib/data/costs";
import { tried } from "@/lib/tried";
import { OWNER_COST_KINDS, parseProvider, type ProviderError } from "@/lib/validate";

// The Provider section of a utility's or fixed cost's Edit (lib/providers.ts): each dialog saves at once, like amounts,
// and the item's contract reminder follows (lib/reminders.ts syncContractReminder).
// done: saved, so its dialog closes.
export type ProviderFormState = { errors?: Record<string, ProviderError>; values?: Record<string, string>; failed?: boolean; done?: boolean };
// Whose providers: a utility's or a fixed cost's (not insurance: a policy keeps its insurer).
export type ProviderOwner = { utilityId: string } | { contractId: string };

const FIELDS = ["companyId", "customerNumber", "validFrom", "contractEndsOn", "noticeDays"];
const typed = (formData: FormData) => ({ values: Object.fromEntries(FIELDS.map((field) => [field, String(formData.get(field) ?? "")])) });
const companyIds = async () => (await listCompanies()).map((company) => company.id);

function saved(): ProviderFormState {
  revalidatePath("/", "layout");
  return { done: true };
}

// The utility or fixed cost with its providers (oldest first), only for an owner (the database refuses co-owners too)
// and while its property isn't archived. firstMonth: its first bill's or amount's month; name: its name, for its
// contract reminder's title.
async function itemOf(propertyId: string, owner: ProviderOwner) {
  const member = await requireEditor();
  const property = await getProperty(propertyId);
  if (!property || property.archived_at !== null) return null;
  const t = messages(member.locale);
  const item = { propertyId, title: t.providers.reminderTitle };
  if ("utilityId" in owner) {
    const utility = await getUtility(propertyId, owner.utilityId);
    if (!utility) return null;
    const firstMonth = utility.tenant_bill[0]?.month ?? null;
    return { ...item, link: { utility_id: utility.id }, providers: utility.provider, lastMonth: utility.last_month, firstMonth, name: utilityLabel(t.tenantBills, utility) };
  }
  const contract = await getContract(propertyId, owner.contractId);
  const kind = OWNER_COST_KINDS.find((k) => k === contract?.kind);
  if (!contract || !kind) return null;
  const firstMonth = contract.contract_amount[0]?.valid_from ?? null;
  return { ...item, link: { contract_id: contract.id }, providers: contract.provider, lastMonth: contract.last_month, firstMonth, name: contract.name ?? t.costs.kinds[kind] };
}

// The item's contract reminder, after its providers changed (read again: they did). "Contract ends: Electricity · HEP".
async function syncReminder(owner: ProviderOwner, item: NonNullable<Awaited<ReturnType<typeof itemOf>>>) {
  const fresh = await getFreshProviders(item.propertyId, owner);
  return fresh !== null && (await syncContractReminder(item.propertyId, fresh, item.lastMonth !== null, contractTitle(item.title, item.name)));
}

// An item's providers as they are now, with their companies' names (the cached item has them as they were).
async function getFreshProviders(propertyId: string, owner: ProviderOwner) {
  const actor = await getActor();
  if (!actor) return null;
  if ("utilityId" in owner) return (await utilitiesOf(actor, propertyId, owner.utilityId))[0]?.provider ?? null;
  return (await costsOf(actor, propertyId, owner.contractId)).contracts[0]?.provider ?? null;
}

// Who changes it, for lib/data (which checks their role in the property's company).
const editor = async () => ({ userId: (await requireEditor()).id });

// One provider period with its utility or fixed cost, if it belongs to this property.
async function periodOf(propertyId: string, providerId: string) {
  const actor = await getActor();
  const data = actor && (await providerOwner(actor, providerId));
  const owner: ProviderOwner | null = data?.utility_id ? { utilityId: data.utility_id } : data?.contract_id ? { contractId: data.contract_id } : null;
  const item = owner && (await itemOf(propertyId, owner));
  const period = item?.providers.find((p) => p.id === providerId);
  return owner && item && period ? { owner, item, period } : null;
}

// A new provider from the 1st of a month after the first one's. The first one, while there is none, has no month to
// pick: it starts at the first bill or amount (else this month) and covers the time before too.
export async function addProvider(propertyId: string, owner: ProviderOwner, _state: ProviderFormState, formData: FormData): Promise<ProviderFormState> {
  const state = typed(formData);
  const item = await itemOf(propertyId, owner);
  if (!item) return { failed: true, ...state };
  const first = item.providers.length === 0;
  const parsed = parseProvider(formData, await companyIds(), first ? null : providerMonths(item.providers, todayIso(), item.lastMonth));
  if (!parsed.ok) return { errors: parsed.errors, ...state };
  const validFrom = parsed.value.valid_from ?? item.firstMonth ?? addMonths(todayIso(), 0);
  const actor = await editor();
  const { data: id, error } = await tried(() => addRow(actor, "provider", { ...item.link, ...parsed.value, valid_from: validFrom }));
  if (error) return { failed: true, ...state };
  // Its contract reminds now, and an earlier provider's no longer does; without that, the new provider goes back out.
  if (!(await syncReminder(owner, item))) {
    await removeRows(actor, "provider", { id });
    return { failed: true, ...state };
  }
  return saved();
}

type Correctable = { company_id: string | null; customer_number: string | null; contract_ends_on: string | null; notice_days: number | null };

// A correction: one period's company, customer number and contract; its month stays.
export async function correctProvider(propertyId: string, providerId: string, _state: ProviderFormState, formData: FormData): Promise<ProviderFormState> {
  const state = typed(formData);
  const found = await periodOf(propertyId, providerId);
  if (!found) return { failed: true, ...state };
  const parsed = parseProvider(formData, await companyIds(), null);
  if (!parsed.ok) return { errors: parsed.errors, ...state };
  const actor = await editor();
  const fields = ({ company_id, customer_number, contract_ends_on, notice_days }: Correctable) => ({ company_id, customer_number, contract_ends_on, notice_days });
  const { error } = await tried(() => changeRows(actor, "provider", { id: providerId }, fields(parsed.value)));
  if (error) return { failed: true, ...state };
  // Its reminder moves with its contract; without that, the period goes back to what it was.
  if (!(await syncReminder(found.owner, found.item))) {
    await changeRows(actor, "provider", { id: providerId }, fields(found.period));
    return { failed: true, ...state };
  }
  return saved();
}

// Remove one added by mistake: any but the first (the one before it then runs on, and its contract reminds again).
export async function removeProvider(propertyId: string, providerId: string) {
  const found = await periodOf(propertyId, providerId);
  if (!found || found.item.providers[0]?.id === providerId) return;
  await removeRows(await editor(), "provider", { id: providerId });
  if (!(await syncReminder(found.owner, found.item))) throw new Error("contract reminder not saved");
  revalidatePath("/", "layout");
}
