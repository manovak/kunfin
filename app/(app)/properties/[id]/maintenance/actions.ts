"use server";

import { revalidatePath } from "next/cache";
import { requireEditor } from "@/lib/auth";
import { listCompanies } from "@/lib/costs";
import { getMaintenanceEntry } from "@/lib/maintenance";
import { extraRefusal } from "@/lib/extras";
import { extraOf, getProperty } from "@/lib/properties";
import { createClient } from "@/lib/supabase/server";
import { parseMaintenance, parseMaintenanceReminder } from "@/lib/validate";
import type { CostFormState } from "../bills/actions";

const FIELDS = ["doneOn", "work", "companyId", "cost", "paidBy", "notes", "remindIn", "remindOn", "extraId"];

// What was typed, so a failed save keeps it.
const typed = (formData: FormData) => ({
  values: Object.fromEntries(FIELDS.map((field) => [field, String(formData.get(field) ?? "")])),
});

// Owners only (the database refuses co-owners too); an archived property stays as it was.
async function openProperty(propertyId: string) {
  await requireEditor();
  const property = await getProperty(propertyId);
  return property !== null && property.archived_at === null;
}

const companyIds = async () => (await listCompanies()).map((company) => company.id);

// The entry, its For select (own: the entry's extra, which it may keep) and its "Remind me next time", all checked
// before anything is saved.
async function parse(propertyId: string, formData: FormData, own: string | null = null) {
  const entry = parseMaintenance(formData, await companyIds());
  const remind = parseMaintenanceReminder(formData, entry.ok ? entry.value.done_on : "");
  const extra = await extraOf(propertyId, formData, own);
  if (!entry.ok || !remind.ok || !extra.ok) {
    return { ok: false, errors: { ...(entry.ok ? {} : entry.errors), ...(remind.ok ? {} : remind.errors) }, extraRefused: !extra.ok } as const;
  }
  return { ok: true, entry: { ...entry.value, extra_id: extra.value === undefined ? own : extra.value }, remind: remind.value } as const;
}

// The entry's open reminder follows its "Remind me next time": titled what was done, due on the date asked for (once,
// for this property, marked with the entry's extra); none asked removes it. A done one stays in the Done list. true: it
// went wrong.
async function syncReminder(propertyId: string, entryId: string, { work, extra_id }: { work: string; extra_id: string | null }, remind: { due_on: string } | null) {
  const supabase = await createClient();
  const { data: open, error } = await supabase.from("reminder").select("id").eq("maintenance_id", entryId).is("done_at", null);
  if (error) return true;
  if (!remind) return open.length > 0 && (await supabase.from("reminder").delete().eq("maintenance_id", entryId).is("done_at", null)).error !== null;
  const row = { title: work, due_on: remind.due_on, starts_on: remind.due_on, extra_id };
  const { error: saveError } =
    open.length > 0
      ? await supabase.from("reminder").update(row).eq("maintenance_id", entryId).is("done_at", null)
      : await supabase.from("reminder").insert({ ...row, property_id: propertyId, maintenance_id: entryId, repeat: "none" });
  return saveError !== null;
}

// The maintenance dialogs stay on the page: a save refreshes it and tells the dialog to close. id: a new entry's, so
// its documents can follow it.
function saved(id?: string): CostFormState {
  revalidatePath("/", "layout");
  return { done: true, id };
}

export async function addMaintenance(propertyId: string, _state: CostFormState, formData: FormData): Promise<CostFormState> {
  const state = typed(formData);
  if (!(await openProperty(propertyId))) return { failed: true, ...state };
  const parsed = await parse(propertyId, formData);
  if (!parsed.ok) return { errors: parsed.errors, extraRefused: parsed.extraRefused, ...state };
  const supabase = await createClient();
  const { data, error } = await supabase.from("maintenance").insert({ property_id: propertyId, ...parsed.entry }).select("id").single();
  if (error) return { ...extraRefusal(error), ...state };
  // The entry is in; a reminder that failed can be set again in its Edit (it says so).
  if (await syncReminder(propertyId, data.id, parsed.entry, parsed.remind)) return { failed: true, id: data.id, ...state };
  return saved(data.id);
}

export async function updateMaintenance(propertyId: string, entryId: string, _state: CostFormState, formData: FormData): Promise<CostFormState> {
  const state = typed(formData);
  const entry = (await openProperty(propertyId)) ? await getMaintenanceEntry(propertyId, entryId) : null;
  if (!entry) return { failed: true, ...state };
  const parsed = await parse(propertyId, formData, entry.extra_id);
  if (!parsed.ok) return { errors: parsed.errors, extraRefused: parsed.extraRefused, ...state };
  const supabase = await createClient();
  const { error } = await supabase.from("maintenance").update(parsed.entry).eq("id", entry.id);
  if (error) return { ...extraRefusal(error), ...state };
  if (await syncReminder(propertyId, entry.id, parsed.entry, parsed.remind)) return { failed: true, ...state };
  return saved();
}

// Remove: the entry is kept (maintenance records are never deleted) but marked removed, so it shows nowhere and counts
// in no result; its open reminder goes. Its documents stay with it, out of sight.
export async function removeMaintenance(propertyId: string, entryId: string) {
  const entry = (await openProperty(propertyId)) ? await getMaintenanceEntry(propertyId, entryId) : null;
  if (!entry) return;
  const supabase = await createClient();
  const { error } = await supabase.from("maintenance").update({ removed_at: new Date().toISOString() }).eq("id", entry.id);
  if (error) throw error;
  const { error: reminderError } = await supabase.from("reminder").delete().eq("maintenance_id", entry.id).is("done_at", null);
  if (reminderError) throw reminderError;
  revalidatePath("/", "layout");
}
