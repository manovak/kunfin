import { cache } from "react";
import { aheadItems, attentionItems, attentionTone, type AttentionItem } from "@/lib/attention";
import { getMember, type Member } from "@/lib/auth";
import { calendarItems, type CalendarItem } from "@/lib/calendar";
import { todayIso } from "@/lib/i18n/locale";
import { costEndsOn } from "@/lib/lease-rules";
import { listHomeLeases } from "@/lib/housing";
import { getLastBackup } from "@/lib/last-backup";
import { listCancelledDeposits, listLeasesWithRent, listTenantReviews } from "@/lib/leases";
import { getOrganization } from "@/lib/organization";
import { listCompanyProperties, UUID } from "@/lib/properties";
import { contractReminder } from "@/lib/providers";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/lib/supabase/database.types";
import { canEdit } from "@/lib/roles";

export type Reminder = Tables<"reminder">;

// Owners and editors change and tick off any reminder; viewers none (the database checks the same).
export const canEditReminder = (member: Pick<Member, "role">) => canEdit(member);

// An open reminder (a done one is only reopened from the Done list), or null.
export const getOpenReminder = cache(async (id: string): Promise<Reminder | null> => {
  if (!UUID.test(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("reminder").select("*").eq("id", id).is("done_at", null).maybeSingle();
  if (error) throw error;
  return data;
});

// notes: for the Edit dialog; provider(utility_id): a contract reminder's utility, else a fixed cost's (its tab).
const REMINDER_FIELDS = "id, property_id, contract_id, maintenance_id, provider_id, provider(utility_id), title, due_on, starts_on, repeat, notes, created_by, extra_id";

// The contract reminder of a utility's or fixed cost's providers, made to match lib/providers.ts contractReminder:
// its latest provider's contract, the notice before its end; any other of its providers' is removed. A new date moves
// it (open again, if it was done); the same date keeps it as it is, a done one done. title: the reminder's title for
// that provider's company ("Contract ends: Electricity · HEP Opskrba"). false: it couldn't be saved.
export async function syncContractReminder(
  propertyId: string,
  providers: ContractPeriod[],
  stopped: boolean,
  title: (company: string | null) => string,
): Promise<boolean> {
  if (providers.length === 0) return true;
  const want = contractReminder(providers, stopped);
  const supabase = await createClient();
  const { data, error } = await supabase.from("reminder").select("id, provider_id, due_on").in("provider_id", providers.map((p) => p.id));
  if (error) return false;
  const others = data.filter((r) => r.provider_id !== want?.provider.id).map((r) => r.id);
  if (others.length > 0 && (await supabase.from("reminder").delete().in("id", others)).error) return false;
  if (!want) return true;
  const row = { title: title(want.provider.company?.name ?? null), due_on: want.dueOn, starts_on: want.dueOn };
  const existing = data.find((r) => r.provider_id === want.provider.id);
  const { error: saveError } = existing
    ? await supabase.from("reminder").update(existing.due_on === want.dueOn ? { title: row.title } : { ...row, done_at: null, done_by: null }).eq("id", existing.id)
    : await supabase.from("reminder").insert({ ...row, property_id: propertyId, provider_id: want.provider.id, repeat: "none" });
  return !saveError;
}
type ContractPeriod = { id: string; valid_from: string; contract_ends_on: string | null; notice_days: number | null; company: { name: string } | null };

// A contract reminder's title for a provider's company: template "Contract ends: {name}", name the utility or cost.
export const contractTitle = (template: string, name: string) => (company: string | null) => template.replace("{name}", [name, company].filter(Boolean).join(" · "));

// A property's fixed-cost reminders by cost (the Bills tab): when the next one is due and how it repeats.
export const getCostReminders = cache(async (propertyId: string): Promise<Map<string, Pick<Reminder, "due_on" | "repeat">>> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("reminder").select("contract_id, due_on, repeat").eq("property_id", propertyId).not("contract_id", "is", null);
  if (error) throw error;
  return new Map(data.flatMap((r) => (r.contract_id ? [[r.contract_id, { due_on: r.due_on, repeat: r.repeat }]] : [])));
});

// What Needs attention and the calendar are worked out from, for properties that aren't archived (and reminders
// for all properties): open reminders, insurance policies with a renewal date, leases with their rents, and cancelled
// leases with a paid deposit still to refund, and rented homes' agreements (their rent due).
// Every open reminder and running insurance policy you can see, read once per request; getSources picks a company's.
const openRows = cache(async () => {
  const supabase = await createClient();
  const [reminders, policies] = await Promise.all([
    supabase.from("reminder").select(`${REMINDER_FIELDS}, organization_id, contract(last_month)`).is("done_at", null),
    // Running policies only: an ended one (last month set) no longer renews.
    supabase.from("contract").select("id, property_id, renewal_date, company(name)").eq("kind", "insurance").is("last_month", null).not("renewal_date", "is", null),
  ]);
  if (reminders.error) throw reminders.error;
  if (policies.error) throw policies.error;
  return { reminders: reminders.data, policies: policies.data };
});

// A company's (by default the one you are in): its reminders, and what its properties bring.
const getSources = cache(async (organizationId?: string) => {
  const company = organizationId ?? (await getOrganization()).id;
  const [properties, leases, cancelled, rows, homes] = await Promise.all([
    listCompanyProperties(company),
    listLeasesWithRent(),
    listCancelledDeposits(),
    openRows(),
    listHomeLeases(),
  ]);
  const active = new Set(properties.filter((p) => !p.archived_at).map((p) => p.id));
  const open = (row: { property_id: string | null }) => row.property_id === null || active.has(row.property_id);
  // A fixed cost's reminder stops after its cost's last day (until), and starts again if the cost runs on again.
  const withUntil = rows.reminders
    .filter((r) => r.organization_id === company && open(r))
    .map(({ contract, ...r }) => ({ ...r, until: costEndsOn(contract?.last_month ?? null) }));
  const policies = { data: rows.policies };
  return {
    open,
    reminders: withUntil,
    policies: policies.data.filter(open),
    leases: leases.filter(open),
    homes: homes.filter(open),
    cancelled: cancelled.filter(open).map((l) => ({ ...l, cancelled_on: todayIso(new Date(l.cancelled_at ?? Date.now())) })),
  };
});

// Needs attention, soonest first. For administrators also the backup reminder (the whole app's, so here only and not
// in each company's count) and former tenants' contact details to review.
export const getAttention = cache(async (): Promise<AttentionItem[]> => {
  const admin = (await getMember())?.isAdmin === true;
  const [sources, last, reviews] = await Promise.all([getSources(), admin ? getLastBackup() : undefined, admin ? listTenantReviews() : []]);
  const lastBackup = last === undefined ? undefined : last && todayIso(new Date(last.created_at));
  // Former tenants' details to review, this company's active properties' (administrators).
  const tenantReviews = reviews.filter((r) => sources.open({ property_id: r.propertyId }));
  return attentionItems({ ...sources, lastBackup, tenantReviews }, todayIso());
});

// How many things need a company's people now: late, or due within 7 days, and not done (the rail's red count).
export const countNeedsYou = cache(async (organizationId: string): Promise<number> => {
  const today = todayIso();
  return attentionItems(await getSources(organizationId), today).filter((item) => attentionTone(item.date, today) !== "plain").length;
});

// One property's dates however far off, soonest first: All upcoming, under its Coming up.
export const getPropertyAhead = cache(async (propertyId: string): Promise<AttentionItem[]> => {
  const { reminders, policies, leases, homes } = await getSources();
  const mine = <T extends { property_id: string | null }>(rows: T[]) => rows.filter((row) => row.property_id === propertyId);
  return aheadItems({ reminders: mine(reminders), policies: mine(policies), leases: mine(leases), homes: mine(homes) }, todayIso());
});

// The calendar from `from` to `to`: everything with a date, plus the reminders done on those days.
export const getCalendar = cache(async (from: string, to: string): Promise<CalendarItem[]> => {
  const supabase = await createClient();
  const [sources, done] = await Promise.all([
    getSources(),
    supabase.from("reminder").select(REMINDER_FIELDS).eq("organization_id", (await getOrganization()).id).not("done_at", "is", null).gte("due_on", from).lte("due_on", to),
  ]);
  if (done.error) throw done.error;
  return calendarItems({ ...sources, open: sources.reminders, done: done.data.filter(sources.open) }, from, to, todayIso());
});

// The Done list, newest first, with who ticked each one off.
// shortcut: the latest 100 only; add paging if the list ever needs more.
export const getDoneReminders = cache(async () => {
  const supabase = await createClient();
  const [done, members] = await Promise.all([
    supabase.from("reminder").select("*").eq("organization_id", (await getOrganization()).id).not("done_at", "is", null).order("done_at", { ascending: false }).limit(100),
    supabase.from("member").select("user_id, display_name"),
  ]);
  if (done.error) throw done.error;
  if (members.error) throw members.error;
  const names = new Map(members.data.map((m) => [m.user_id, m.display_name]));
  // doneByFormer: ticked off by someone whose account was deleted since (Delete my account): shown as Former member.
  return done.data.map((r) => ({ ...r, doneByName: (r.done_by && names.get(r.done_by)) || null, doneByFormer: !!r.done_by && !names.has(r.done_by) }));
});
