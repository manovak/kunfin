"use server";

import { revalidatePath } from "next/cache";
import { requireMember, requireEditor } from "@/lib/auth";
import { formatAmountInput, todayIso } from "@/lib/i18n/locale";
import { leaseAccess, rentChangeRange, rentOutsideLease } from "@/lib/lease-rules";
import { getLease, getLeases } from "@/lib/leases";
import { getProperty, UUID } from "@/lib/properties";
import { createClient } from "@/lib/supabase/server";
import { isMarkableMonth } from "@/lib/rent-payments";
import { parseCents, parseDepositPaid, parseLease, parseLeaseEnd, parsePreviousEnd, parseRentChange, type LeaseError, type PaidDayError } from "@/lib/validate";

// previousEnd: the current lease's last day, asked when adding the next lease while it runs until further notice.
// depositPaidOn: the day the deposit was paid, corrected in Edit lease.
const LEASE_FIELDS = ["startDate", "endDate", "noticeMonths", "dueDay", "rent", "deposit", "previousEnd", "depositPaidOn"] as const;
const TENANT_FIELDS = ["tenantId", "tenantFirstName", "tenantLastName", "tenantPhone", "tenantEmail", "tenantOib"] as const;
export type LeaseField = (typeof LEASE_FIELDS)[number];
export type TenantField = (typeof TENANT_FIELDS)[number];
type Failed = "saveFailed" | "overlap" | "outsideUse";

export type LeaseFormState = {
  errors?: Record<string, LeaseError>; // "rent", or "tenant.<row>.<field>"
  values?: Partial<Record<LeaseField, string>>; // what was typed, so a failed save keeps it
  tenants?: Partial<Record<TenantField, string>>[];
  rows?: string[]; // each submitted row's key, so values and errors stay with their row if one is removed
  failed?: Failed;
  done?: boolean; // saved, so the Add or Edit lease dialog closes
};
// The other dialogs: update rent, close lease / deposit return, cancel a future lease. done: saved, so the dialog closes.
export type LeaseChangeState = { errors?: Record<string, LeaseError>; values?: Record<string, string>; failed?: Failed; done?: boolean };
type Typed = Pick<LeaseFormState, "values" | "tenants" | "rows">;

// What was typed, and the lease as arguments for create_lease / update_lease.
function readForm(formData: FormData) {
  const values = Object.fromEntries(LEASE_FIELDS.map((field) => [field, String(formData.get(field) ?? "")]));
  const columns = TENANT_FIELDS.map((field) => formData.getAll(field).map(String));
  const tenants = columns[0].map((_, i) => Object.fromEntries(TENANT_FIELDS.map((field, j) => [field, columns[j][i] ?? ""])));
  const typed: Typed = { values, tenants, rows: formData.getAll("tenantRow").map(String) };
  const parsed = parseLease(formData);
  if (!parsed.ok) return { typed, errors: parsed.errors };
  const lease = parsed.value;
  // Saved tenants taken off the lease; the database marks them removed (never deletes) and keeps at least one.
  const removed = formData.getAll("removedTenant").map((id) => ({ id: String(id), removed: true }));
  return {
    typed,
    dueDay: lease.due_day,
    args: {
      p_start_date: lease.start_date,
      p_rent_cents: lease.rent_cents,
      p_tenants: [...lease.tenants, ...removed],
      p_end_date: lease.end_date ?? undefined,
      p_notice_months: lease.notice_months ?? undefined,
      p_deposit_cents: lease.deposit_cents ?? undefined,
    },
  };
}

const typedValues = (formData: FormData, fields: string[]) => ({
  values: Object.fromEntries(fields.map((field) => [field, String(formData.get(field) ?? "")])),
});

// The saved lease and what may still change on it (see leaseAccess); null if it is not this property's.
async function savedLease(propertyId: string, leaseId: string) {
  const [property, lease] = await Promise.all([getProperty(propertyId), getLease(propertyId, leaseId)]);
  if (!property || !lease) return null;
  return { lease, access: leaseAccess(lease, todayIso(), property.archived_at !== null) };
}

// The dialogs stay on the page: a save refreshes it and tells the dialog to close (with what was typed: a lease's Edit
// stays open with it when one of its files fails).
function settle<S extends LeaseFormState | LeaseChangeState>(error: { code: string } | null, typed: S): S {
  // 23P01 = exclusion violation: the dates overlap another lease of this property. KU001: the property isn't a
  // long-term rental on all of the lease's days (public.check_property_uses).
  if (error) return { ...typed, failed: error.code === "23P01" ? "overlap" : error.code === "KU001" ? "outsideUse" : "saveFailed" };
  revalidatePath("/", "layout");
  return { ...typed, done: true } as S;
}

// The rent's due day, written after create_lease / update_lease (which don't take it): empty is the 1st.
async function saveDueDay(leaseId: string | null, dueDay: number | null) {
  if (!leaseId) return null;
  const supabase = await createClient();
  const { error } = await supabase.from("lease").update({ due_day: dueDay }).eq("id", leaseId);
  return error;
}

// Owners only; the database refuses co-owners too. Lease, first rent and tenants are saved together. One future lease
// at a time; while the current lease runs until further notice, its last day (previousEnd) is set in the same step.
export async function createLease(propertyId: string, _state: LeaseFormState, formData: FormData): Promise<LeaseFormState> {
  await requireEditor();
  const form = readForm(formData);
  const [property, { current, upcoming }] = await Promise.all([getProperty(propertyId), getLeases(propertyId)]);
  // An archived property stays as it was.
  if (!property || property.archived_at || upcoming.length > 0) return { failed: "saveFailed", ...form.typed };
  const args = "errors" in form ? null : form.args;
  const open = current !== null && current.end_date === null ? current : null;
  const previousEnd = open ? parsePreviousEnd(formData.get("previousEnd"), open, args?.p_start_date ?? null) : null;
  const errors = { ...("errors" in form ? form.errors : {}), ...(previousEnd?.ok === false ? { previousEnd: previousEnd.error } : {}) };
  if (!args || Object.keys(errors).length > 0) return { errors, ...form.typed };
  const supabase = await createClient();
  const { data: leaseId, error } = await supabase.rpc("create_lease", {
    p_property_id: propertyId,
    ...args,
    p_previous_end: previousEnd?.ok ? previousEnd.value : undefined,
  });
  return settle(error ?? (await saveDueDay(leaseId, "errors" in form ? null : form.dueDay)), form.typed);
}

// The saved lease as its Edit dialog starts (terms, first rent, tenants keyed by id), fetched when the dialog opens so
// the tenants' OIBs reach the browser only on request, as with Show OIB. Owners only; null for a lease that is closed.
export async function leaseEditValues(propertyId: string, leaseId: string): Promise<LeaseFormState | null> {
  const member = await requireEditor();
  const saved = await savedLease(propertyId, leaseId);
  if (saved?.access !== "open") return null;
  const { lease } = saved;
  const amount = (cents: number | null | undefined) => (cents == null ? "" : formatAmountInput(member.locale, cents));
  const firstRent = lease.rent_period.find((period) => period.valid_from === lease.start_date);
  return {
    values: {
      startDate: lease.start_date,
      endDate: lease.end_date ?? "",
      noticeMonths: lease.notice_months === null ? "" : String(lease.notice_months),
      dueDay: lease.due_day === null ? "" : String(lease.due_day),
      rent: amount(firstRent?.amount_cents),
      deposit: amount(lease.deposit_cents),
      depositPaidOn: lease.deposit_paid_on ?? "",
    },
    tenants: lease.tenant.map((person) => ({
      tenantId: person.id,
      tenantFirstName: person.first_name,
      tenantLastName: person.last_name,
      tenantPhone: person.phone ?? "",
      tenantEmail: person.email ?? "",
      tenantOib: person.oib ?? "",
    })),
    rows: lease.tenant.map((person) => person.id),
  };
}

// Corrects what was saved. Saved tenants are updated, new rows are added, none are removed.
export async function updateLease(propertyId: string, leaseId: string, _state: LeaseFormState, formData: FormData): Promise<LeaseFormState> {
  await requireEditor();
  const form = readForm(formData);
  if ("errors" in form) return { errors: form.errors, ...form.typed };
  const saved = await savedLease(propertyId, leaseId);
  if (saved?.access !== "open") return { failed: "saveFailed", ...form.typed };
  const endDate = form.args.p_end_date ?? null;
  const clash = rentOutsideLease(form.args.p_start_date, endDate, saved.lease.rent_period);
  if (clash) return { errors: { [clash === "start" ? "startDate" : "endDate"]: "rentChangeOutside" }, ...form.typed };
  // The deposit's paid day: empty clears it, and it is kept only with a deposit (the database requires one).
  const paidOn = String(formData.get("depositPaidOn") ?? "").trim();
  const paid = paidOn && form.args.p_deposit_cents !== undefined ? parseDepositPaid(paidOn, todayIso()) : null;
  if (paid && !paid.ok) return { errors: { depositPaidOn: paid.error }, ...form.typed };
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_lease", { p_lease_id: leaseId, ...form.args, p_deposit_paid_on: paid?.value });
  return settle(error ?? (await saveDueDay(leaseId, form.dueDay)), form.typed);
}

// A new rent from any day the saved lease allows (not from the form), on a day that has no rent yet.
export async function changeRent(propertyId: string, leaseId: string, _state: LeaseChangeState, formData: FormData): Promise<LeaseChangeState> {
  await requireEditor();
  const typed = typedValues(formData, ["validFrom", "amount"]);
  const saved = await savedLease(propertyId, leaseId);
  if (saved?.access !== "open") return { failed: "saveFailed", ...typed };
  const { lease } = saved;
  const parsed = parseRentChange(formData, rentChangeRange(lease, todayIso()), lease.rent_period.map((p) => p.valid_from));
  if (!parsed.ok) return { errors: parsed.errors, ...typed };
  const supabase = await createClient();
  const { error } = await supabase.from("rent_period").insert({ lease_id: lease.id, ...parsed.value });
  return settle(error, typed);
}

// Records the day the deposit was paid ("Deposit paid" on the lease). Once set it is locked there; Edit lease corrects it.
export async function recordDepositPaid(propertyId: string, leaseId: string, _state: LeaseChangeState, formData: FormData): Promise<LeaseChangeState> {
  await requireEditor();
  const typed = typedValues(formData, ["depositPaidOn"]);
  const saved = await savedLease(propertyId, leaseId);
  if (saved?.access !== "open" || saved.lease.deposit_cents === null || saved.lease.deposit_paid_on) return { failed: "saveFailed", ...typed };
  const parsed = parseDepositPaid(formData.get("depositPaidOn"), todayIso());
  if (!parsed.ok) return { errors: { depositPaidOn: parsed.error }, ...typed };
  const supabase = await createClient();
  const { error } = await supabase.from("lease").update({ deposit_paid_on: parsed.value }).eq("id", leaseId).is("deposit_paid_on", null);
  return settle(error, typed);
}

// Cancels a lease that hasn't started (the tenant backed out). It is kept, marked; the database refuses one that has.
export async function cancelLease(propertyId: string, leaseId: string): Promise<LeaseChangeState> {
  await requireEditor();
  const saved = await savedLease(propertyId, leaseId);
  if (saved?.access !== "open" || saved.lease.start_date <= todayIso()) return { failed: "saveFailed" };
  const supabase = await createClient();
  const { error } = await supabase.from("lease").update({ cancelled_at: new Date().toISOString() }).eq("id", leaseId);
  return settle(error, {});
}

// A tenant's whole OIB, for a member who pressed Show: the page itself holds only its last four digits.
export async function revealOib(tenantId: string): Promise<string | null> {
  await requireMember();
  if (!UUID.test(tenantId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("tenant").select("oib").eq("id", tenantId).maybeSingle();
  if (error) throw error;
  return data?.oib ?? null;
}

// Only a rent change that has not started can go; the database refuses past ones and the first rent.
// A typo in a rent: its amount changes, its day stays (results so far change with it; the dialog says so). The starting
// rent is corrected in the lease's form, so not here.
export async function correctRent(propertyId: string, leaseId: string, periodId: string, _state: LeaseChangeState, formData: FormData): Promise<LeaseChangeState> {
  await requireEditor();
  const typed = typedValues(formData, ["amount"]);
  const saved = await savedLease(propertyId, leaseId);
  const period = saved?.access === "open" ? saved.lease.rent_period.find((p) => p.id === periodId && p.valid_from !== saved.lease.start_date) : undefined;
  if (!period) return { failed: "saveFailed", ...typed };
  const amount = parseCents(formData.get("amount"));
  if (amount === null) return { errors: { amount: "required" }, ...typed };
  if (amount === "invalid" || amount === 0) return { errors: { amount: "invalidAmount" }, ...typed };
  const supabase = await createClient();
  const { error } = await supabase.from("rent_period").update({ amount_cents: amount }).eq("id", period.id).eq("lease_id", leaseId);
  return settle(error, typed);
}

export async function removeRentChange(propertyId: string, leaseId: string, periodId: string) {
  await requireEditor();
  if ((await savedLease(propertyId, leaseId))?.access !== "open") return;
  const supabase = await createClient();
  const { error } = await supabase.from("rent_period").delete().eq("id", periodId).eq("lease_id", leaseId);
  if (error) throw error;
  revalidatePath("/", "layout");
}

// Sets the end date and, now or later, the deposit return. Once the lease has ended, or when it was cancelled after its
// deposit was paid, only the deposit return can be added (access "deposit"): its dates stay as they are.
export async function endLease(propertyId: string, leaseId: string, _state: LeaseChangeState, formData: FormData): Promise<LeaseChangeState> {
  await requireEditor();
  const typed = typedValues(formData, ["endDate", "depositReturned", "depositReturnedOn", "depositReturnNote"]);
  const saved = await savedLease(propertyId, leaseId);
  if (!saved || saved.access === "closed") return { failed: "saveFailed", ...typed };
  const { lease } = saved;
  const parsed = parseLeaseEnd(formData, lease, todayIso(), saved.access === "deposit");
  if (!parsed.ok) return { errors: parsed.errors, ...typed };
  const supabase = await createClient();
  const { error } = await supabase.from("lease").update(parsed.value).eq("id", lease.id);
  return settle(error, typed);
}

export type RentReceivedState = { done?: boolean; failed?: boolean; errors?: { paidOn?: PaidDayError }; values?: Record<string, string> };

// A month of a tenant's rent received on a day, or that day corrected (Rent received): any lease of the property but a
// cancelled one, an ended one too (late corrections); any month up to 3 ahead.
export async function saveRentReceived(propertyId: string, leaseId: string, month: string, _state: RentReceivedState, formData: FormData): Promise<RentReceivedState> {
  await requireEditor();
  const typed = typedValues(formData, ["paidOn"]);
  const today = todayIso();
  const [property, lease] = await Promise.all([getProperty(propertyId), getLease(propertyId, leaseId)]);
  if (!property || property.archived_at || !lease || lease.cancelled_at || !isMarkableMonth(month, today)) return { failed: true, ...typed };
  const parsed = parseDepositPaid(formData.get("paidOn"), today);
  if (!parsed.ok) return { errors: { paidOn: parsed.error }, ...typed };
  const supabase = await createClient();
  const { error } = await supabase.from("rent_payment").upsert({ lease_id: leaseId, month, paid_on: parsed.value }, { onConflict: "lease_id,month" });
  if (error) return { failed: true, ...typed };
  revalidatePath("/", "layout");
  return { done: true };
}

// Remove payment: the month is not received after all (a wrong tap).
export async function removeRentReceived(propertyId: string, leaseId: string, month: string) {
  await requireEditor();
  const [property, lease] = await Promise.all([getProperty(propertyId), getLease(propertyId, leaseId)]);
  if (!property || property.archived_at || !lease) return;
  const supabase = await createClient();
  const { error } = await supabase.from("rent_payment").delete().eq("lease_id", leaseId).eq("month", month);
  if (error) throw error;
  revalidatePath("/", "layout");
}

// Done on the Dashboard's "Rent from …": that month received today (the database checks the company and the role).
export async function markRentReceived(leaseId: string, month: string) {
  await requireEditor();
  const today = todayIso();
  if (!UUID.test(leaseId) || !isMarkableMonth(month, today)) return;
  const supabase = await createClient();
  const { error } = await supabase.from("rent_payment").upsert({ lease_id: leaseId, month, paid_on: today }, { onConflict: "lease_id,month", ignoreDuplicates: true });
  if (error) throw error;
  revalidatePath("/", "layout");
}
