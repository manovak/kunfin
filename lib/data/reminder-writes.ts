import { randomUUID } from "node:crypto";
import type { Transaction } from "kysely";
import { db } from "../db/client.ts";
import type { DB } from "../db/types.ts";
import { NoAccess, Refused, requireCompany, requireRow, type Actor } from "./access.ts";

// A reminder of your own (the Dashboard's + Reminder, its Edit, Delete) and Done / Undo on any open one: owners and
// editors of its company, as the Postgres version allowed. Its rules run here: a reminder for a property belongs to
// that property's company, an extra marks it only on a property it was linked to (KU007), and nothing is ticked off
// or undone on an archived property ("archived"). Done on a repeating one keeps that time as a copy in the Done list
// and moves it to its next date; Undo takes back only the latest done time ("notLatest").

type Tx = Transaction<DB>;
export type ReminderValues = { title: string; due_on: string; starts_on: string; property_id: string | null; repeat: string; notes: string | null; extra_id: string | null };

const STEPS: Record<string, number> = { monthly: 1, quarterly: 3, half_yearly: 6, yearly: 12 };

// The next date after due of a reminder repeating every step months from starts (reminder_next): starts' day, in the
// month that many steps on, or that month's last day when it is shorter ("2027-01-31" monthly → "2027-02-28").
export function reminderNext(starts: string, due: string, repeat: string): string {
  const step = STEPS[repeat];
  if (!step) return due;
  const [sy, sm, sd] = starts.split("-").map(Number);
  const [dy, dm] = due.split("-").map(Number);
  const months = (Math.trunc(((dy - sy) * 12 + dm - sm) / step) + 1) * step;
  const month = sm - 1 + months;
  const year = sy + Math.floor(month / 12);
  const m = (month % 12) + 1;
  const last = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return `${year}-${String(m).padStart(2, "0")}-${String(Math.min(sd, last)).padStart(2, "0")}`;
}

// The company a reminder belongs to: its property's, else the one given; checks the actor may edit there.
async function companyFor(actor: Actor, propertyId: string | null, organizationId: string): Promise<string> {
  if (propertyId === null) {
    await requireCompany(actor, organizationId, "edit");
    return organizationId;
  }
  return requireRow(actor, "property", propertyId, "edit");
}

async function checkExtra(tx: Tx, propertyId: string | null, extraId: string | null): Promise<void> {
  if (extraId === null) return;
  const linked = propertyId && (await tx.selectFrom("property_link").select("id").where("property_id", "=", extraId).where("main_property_id", "=", propertyId).executeTakeFirst());
  if (!linked) throw new Refused("KU007");
}

// A new reminder (organizationId: the company it is for when it is for no property). Returns its id.
export async function addReminder(actor: Actor, organizationId: string, values: ReminderValues): Promise<string> {
  const company = await companyFor(actor, values.property_id, organizationId);
  return db()
    .transaction()
    .execute(async (tx) => {
      await checkExtra(tx, values.property_id, values.extra_id);
      const id = randomUUID();
      await tx.insertInto("reminder").values({ ...values, id, organization_id: company, created_by: actor.userId }).execute();
      return id;
    });
}

// An open reminder locked for this transaction, after checking the actor may edit its company.
async function lockReminder(tx: Tx, actor: Actor, id: string, done: boolean) {
  await requireRow(actor, "reminder", id, "edit");
  const row = await tx
    .selectFrom("reminder")
    .selectAll()
    .where("id", "=", id)
    .where("done_at", done ? "is not" : "is", null)
    .forUpdate()
    .executeTakeFirst();
  if (!row) throw new NoAccess();
  if (row.property_id) {
    const property = await tx.selectFrom("property").select("archived_at").where("id", "=", row.property_id).executeTakeFirst();
    if (property?.archived_at) throw new Refused("archived");
  }
  return row;
}

// Change an open reminder; a new property moves it to that property's company.
export async function updateReminder(actor: Actor, id: string, values: ReminderValues): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      const saved = await lockReminder(tx, actor, id, false);
      const company = await companyFor(actor, values.property_id, saved.organization_id);
      await checkExtra(tx, values.property_id, values.extra_id);
      await tx.updateTable("reminder").set({ ...values, organization_id: company }).where("id", "=", id).execute();
    });
}

// Delete an open reminder; the times it was already done stay in the Done list.
export async function deleteReminder(actor: Actor, id: string): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      await lockReminder(tx, actor, id, false);
      await tx.updateTable("reminder").set({ repeat_of: null }).where("repeat_of", "=", id).execute();
      await tx.deleteFrom("reminder").where("id", "=", id).execute();
    });
}

// Done: a one-off reminder is ticked off; a repeating one keeps this time as a done copy and moves on.
export async function completeReminder(actor: Actor, id: string): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      const r = await lockReminder(tx, actor, id, false);
      const now = new Date();
      if (r.repeat === "none") {
        await tx.updateTable("reminder").set({ done_at: now, done_by: actor.userId }).where("id", "=", id).execute();
        return;
      }
      const { property_id, organization_id, title, due_on, notes, created_by, extra_id } = r;
      await tx
        .insertInto("reminder")
        .values({ id: randomUUID(), property_id, organization_id, title, due_on, starts_on: due_on, notes, created_by, extra_id, done_at: now, done_by: actor.userId, repeat_of: id })
        .execute();
      await tx.updateTable("reminder").set({ due_on: reminderNext(r.starts_on, r.due_on, r.repeat) }).where("id", "=", id).execute();
    });
}

// Undo: a one-off reminder is open again; a repeating one's latest done time goes back to being its next date.
export async function reopenReminder(actor: Actor, id: string): Promise<void> {
  await db()
    .transaction()
    .execute(async (tx) => {
      const r = await lockReminder(tx, actor, id, true);
      if (r.repeat_of === null) {
        await tx.updateTable("reminder").set({ done_at: null, done_by: null }).where("id", "=", id).execute();
        return;
      }
      const parent = await tx.selectFrom("reminder").selectAll().where("id", "=", r.repeat_of).forUpdate().executeTakeFirst();
      if (!parent || parent.organization_id !== r.organization_id) throw new NoAccess();
      if (parent.done_at !== null || parent.due_on !== reminderNext(parent.starts_on, r.due_on, parent.repeat)) throw new Refused("notLatest");
      await tx.updateTable("reminder").set({ due_on: r.due_on }).where("id", "=", parent.id).execute();
      await tx.deleteFrom("reminder").where("id", "=", id).execute();
    });
}
