import { utilityLabel } from "@/lib/costs";
import { messages } from "@/lib/i18n";
import { todayIso, type Locale } from "@/lib/i18n/locale";
import { inForce } from "@/lib/lease-rules";
import { createClient } from "@/lib/supabase/server";

// One person's data (Settings → Backup & Export → Personal data, administrators): everything kunfin holds about a
// tenant, for when they ask what is kept about them. A tenant is stored once per lease, so a person is the tenants with
// the same name and email (none counts as the same). Dates are YYYY-MM-DD.
export type PersonData = {
  name: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  email: string | null;
  oib: string | null;
  added: string;
  cleared: string | null;
  leases: { property: string; city: string; from: string; to: string | null; current: boolean; rentCents: number | null; currency: string; payments: { month: string; paidOn: string }[] }[];
  bills: { property: string; utility: string; month: string; cents: number; currency: string }[];
  documents: { name: string; property: string; added: string }[];
};

const day = (at: string) => todayIso(new Date(at));

// Every person, A–Z: their tenant rows' ids (the key) and a label to pick them by.
export async function listPeople(): Promise<{ ids: string; label: string }[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("tenant").select("id, first_name, last_name, email");
  if (error) throw error;
  const people = new Map<string, { ids: string[]; label: string }>();
  for (const t of data) {
    const name = `${t.first_name} ${t.last_name}`;
    const key = `${name.toLowerCase()}|${(t.email ?? "").toLowerCase()}`;
    const person = people.get(key) ?? { ids: [], label: t.email ? `${name} · ${t.email}` : name };
    person.ids.push(t.id);
    people.set(key, person);
  }
  return [...people.values()].map((p) => ({ ids: p.ids.join(","), label: p.label })).sort((a, b) => a.label.localeCompare(b.label));
}

// Their data from those tenant rows (newest lease first); null when none is found.
export async function personData(ids: string[], locale: Locale): Promise<PersonData | null> {
  const supabase = await createClient();
  const { data: tenants, error } = await supabase
    .from("tenant")
    .select(
      "first_name, last_name, phone, email, oib, created_at, contact_cleared_at, lease(id, property_id, start_date, end_date, cancelled_at, currency, rent_period(valid_from, amount_cents), rent_payment(month, paid_on), property(street, city))",
    )
    .in("id", ids)
    .order("created_at", { ascending: false });
  if (error) throw error;
  if (tenants.length === 0) return null;
  const today = todayIso();
  const leases = tenants.flatMap((t) => (t.lease ? [t.lease] : [])).sort((a, b) => b.start_date.localeCompare(a.start_date));
  const [documents, utilities] = await Promise.all([
    supabase.from("document").select("name, created_at, lease_id").in("lease_id", leases.map((l) => l.id)).order("created_at"),
    supabase.from("utility").select("property_id, kind, name, tenant_bill(month, amount_cents, currency)").in("property_id", leases.map((l) => l.property_id)),
  ]);
  if (documents.error) throw documents.error;
  if (utilities.error) throw utilities.error;
  const street = (lease: (typeof leases)[number]) => lease.property?.street ?? "—";
  // A lease's last day for its bills and its rent: the day it was cancelled, its end, or today while it runs.
  const until = (lease: (typeof leases)[number]) => (lease.cancelled_at ? day(lease.cancelled_at) : (lease.end_date ?? today));
  const { tenantBills: tb } = messages(locale);
  const newest = tenants[0];
  return {
    name: `${newest.first_name} ${newest.last_name}`,
    firstName: newest.first_name,
    lastName: newest.last_name,
    phone: tenants.find((t) => t.phone)?.phone ?? null,
    email: tenants.find((t) => t.email)?.email ?? null,
    oib: tenants.find((t) => t.oib)?.oib ?? null,
    added: day(tenants[tenants.length - 1].created_at),
    cleared: tenants.every((t) => t.contact_cleared_at) && newest.contact_cleared_at ? day(newest.contact_cleared_at) : null,
    leases: leases.map((l) => {
      const last = until(l) < today ? until(l) : today;
      return {
        property: street(l),
        city: l.property?.city ?? "",
        from: l.start_date,
        to: l.cancelled_at ? day(l.cancelled_at) : l.end_date,
        current: !l.cancelled_at && l.start_date <= today && (l.end_date === null || l.end_date >= today),
        rentCents: inForce(l.rent_period, last)?.amount_cents ?? null,
        currency: l.currency,
        payments: [...l.rent_payment].sort((a, b) => a.month.localeCompare(b.month)).map((p) => ({ month: p.month, paidOn: p.paid_on })),
      };
    }),
    // The bills of their property's utilities in their lease's months (the tenant pays them in a long-term rental).
    bills: leases.flatMap((l) =>
      utilities.data
        .filter((u) => u.property_id === l.property_id)
        .flatMap((u) =>
          u.tenant_bill
            .filter((b) => b.month >= `${l.start_date.slice(0, 7)}-01` && b.month <= until(l))
            .map((b) => ({ property: street(l), utility: utilityLabel(tb, u), month: b.month, cents: b.amount_cents, currency: b.currency })),
        ),
    ),
    documents: documents.data.map((d) => ({ name: d.name, property: street(leases.find((l) => l.id === d.lease_id) ?? leases[0]), added: day(d.created_at) })),
  };
}
