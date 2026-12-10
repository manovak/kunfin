"use server";

import { revalidatePath } from "next/cache";
import { requireEditor } from "@/lib/auth";
import { extraRefusal } from "@/lib/extras";
import { extraOf, listProperties } from "@/lib/properties";
import { canEditReminder, getOpenReminder } from "@/lib/reminders";
import { getOrganization } from "@/lib/organization";
import { Refused } from "@/lib/data/access";
import * as writes from "@/lib/data/reminder-writes";
import { tried } from "@/lib/tried";
import { parseReminder } from "@/lib/validate";
import type { CostFormState } from "../properties/[id]/bills/actions";

const FIELDS = ["title", "dueOn", "propertyId", "repeat", "notes", "extraId"];

// What was typed, so a failed save keeps it.
const typed = (formData: FormData) => ({
  values: Object.fromEntries(FIELDS.map((field) => [field, String(formData.get(field) ?? "")])),
});

// Reminders are for properties that aren't archived (or for all properties).
const activePropertyIds = async () => (await listProperties()).filter((p) => !p.archived_at).map((p) => p.id);

// An open reminder this member may change: owners and editors, any (the database refuses viewers too).
// A fixed cost's own reminder is changed or removed with its cost, on Bills; a maintenance entry's with its entry.
async function editable(reminderId: string) {
  const member = await requireEditor();
  const reminder = await getOpenReminder(reminderId);
  // An item's own (a fixed cost's, a maintenance entry's, a contract's end) changes with its item, not here.
  return reminder && !reminder.contract_id && !reminder.maintenance_id && !reminder.provider_id && canEditReminder(member) ? reminder : null;
}

// The reminder dialogs stay on the page: a save refreshes it and tells the dialog to close.
function saved(): CostFormState {
  revalidatePath("/", "layout");
  return { done: true };
}

// Any member adds reminders.
export async function addReminder(_state: CostFormState, formData: FormData): Promise<CostFormState> {
  const state = typed(formData);
  const member = await requireEditor();
  const parsed = parseReminder(formData, await activePropertyIds());
  // For: the property picked itself, or one of its extras.
  const extra = await extraOf(parsed.ok ? parsed.value.property_id : null, formData);
  if (!parsed.ok || !extra.ok) return { errors: parsed.ok ? {} : parsed.errors, extraRefused: !extra.ok, ...state };
  const values = { ...parsed.value, extra_id: extra.value ?? null };
  const organizationId = (await getOrganization()).id;
  const { error } = await tried(() => writes.addReminder({ userId: member.id }, organizationId, values));
  if (error) return { ...extraRefusal(error), ...state };
  return saved();
}

// A new date also becomes the date later repeats count from.
export async function updateReminder(reminderId: string, _state: CostFormState, formData: FormData): Promise<CostFormState> {
  const state = typed(formData);
  const reminder = await editable(reminderId);
  if (!reminder) return { failed: true, ...state };
  const parsed = parseReminder(formData, await activePropertyIds());
  // For: its own extra may stay while it is for the same property.
  const same = parsed.ok && parsed.value.property_id === reminder.property_id;
  const extra = await extraOf(parsed.ok ? parsed.value.property_id : null, formData, same ? reminder.extra_id : null);
  if (!parsed.ok || !extra.ok) return { errors: parsed.ok ? {} : parsed.errors, extraRefused: !extra.ok, ...state };
  const extra_id = extra.value === undefined ? (same ? reminder.extra_id : null) : extra.value;
  const values = { ...parsed.value, extra_id };
  const { error } = await tried(async () => writes.updateReminder({ userId: (await requireEditor()).id }, reminder.id, values));
  if (error) return { ...extraRefusal(error), ...state };
  return saved();
}

// Times it was already done stay in the Done list (they keep their own rows).
export async function deleteReminder(reminderId: string) {
  const reminder = await editable(reminderId);
  if (!reminder) return;
  await writes.deleteReminder({ userId: (await requireEditor()).id }, reminder.id);
  revalidatePath("/", "layout");
}

// Done and Undo, by owners and editors (lib/data/reminder-writes.ts). Its refusals (on an archived property, or not
// the latest done time) change nothing.
export async function completeReminder(reminderId: string) {
  const member = await requireEditor();
  await writes.completeReminder({ userId: member.id }, reminderId).catch(refusedIsFine);
  revalidatePath("/", "layout");
}

export async function reopenReminder(reminderId: string) {
  const member = await requireEditor();
  await writes.reopenReminder({ userId: member.id }, reminderId).catch(refusedIsFine);
  revalidatePath("/", "layout");
}

const refusedIsFine = (error: unknown) => {
  if (!(error instanceof Refused)) throw error;
};
