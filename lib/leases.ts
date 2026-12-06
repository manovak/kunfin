import { cache } from "react";
import { todayIso } from "@/lib/i18n/locale";
import { splitLeases } from "@/lib/lease-rules";
import { tenantReviews } from "@/lib/tenant-review";
import { UUID } from "@/lib/properties";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/lib/supabase/database.types";

export type Tenant = Tables<"tenant">;
export type RentPeriod = Tables<"rent_period">;
export type Lease = Tables<"lease"> & { tenant: Tenant[]; rent_period: RentPeriod[]; rent_payment: Pick<Tables<"rent_payment">, "month" | "paid_on">[] };

const WITH_DETAILS = "*, tenant(*), rent_period(*), rent_payment(month, paid_on)";
const ACTIVE_TENANTS = "tenant.removed_at"; // filtered to null: removed tenants stay in the database but are not shown

// Every lease of a property, split into current, upcoming and previous (see splitLeases).
export const getLeases = cache(async (propertyId: string) => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lease")
    .select(WITH_DETAILS)
    .eq("property_id", propertyId)
    .is(ACTIVE_TENANTS, null)
    .order("created_at", { referencedTable: "tenant" })
    .order("valid_from", { referencedTable: "rent_period" });
  if (error) throw error;
  return splitLeases<Lease>(data, todayIso());
});

export const getLease = cache(async (propertyId: string, leaseId: string): Promise<Lease | null> => {
  if (!UUID.test(leaseId)) return null; // a typo in the URL is "not found", not a database error
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lease")
    .select(WITH_DETAILS)
    .eq("id", leaseId)
    .eq("property_id", propertyId)
    .is(ACTIVE_TENANTS, null)
    .order("created_at", { referencedTable: "tenant" })
    .order("valid_from", { referencedTable: "rent_period" })
    .maybeSingle();
  if (error) throw error;
  return data;
});

// Where a lease is shown: an ended or cancelled one on its own page, otherwise on the Lease & rent tab.
export function leaseHref(propertyId: string, lease: { id: string; end_date: string | null; cancelled_at?: string | null }) {
  const ended = lease.end_date !== null && lease.end_date < todayIso();
  return ended || lease.cancelled_at ? `/properties/${propertyId}/lease/${lease.id}` : `/properties/${propertyId}/lease`;
}

// Every lease that is not cancelled, with its dates, deposit, rents and tenants' names, for Home (rent a month), the
// calendar and Needs attention (lease starts and ends, rent changes, deposit returns, rent from the tenants).
export const listLeasesWithRent = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lease")
    .select(
      "id, property_id, start_date, end_date, notice_months, due_day, deposit_cents, deposit_paid_on, deposit_returned_on, currency, rent_period(valid_from, amount_cents), rent_payment(month), tenant(first_name, last_name, removed_at, created_at)",
    )
    .is("cancelled_at", null)
    .is(ACTIVE_TENANTS, null)
    .order("created_at", { referencedTable: "tenant" });
  if (error) throw error;
  return data;
});

// Every lease's and home rental agreement's (Housing) property and end, cancelled ones too (Link one you have:
// lib/extras.ts linkCandidates leaves out a garage, parking spot or storage with either running now or later).
export const listLeaseEnds = cache(async () => {
  const supabase = await createClient();
  const [leases, homeLeases] = await Promise.all([
    supabase.from("lease").select("property_id, end_date, cancelled_at"),
    supabase.from("home_lease").select("property_id, end_date, cancelled_at").is("extra_id", null),
  ]);
  if (leases.error) throw leases.error;
  if (homeLeases.error) throw homeLeases.error;
  return [...leases.data, ...homeLeases.data];
});

// Cancelled leases whose deposit was paid but isn't recorded as returned yet, for Needs attention (until it is).
export const listCancelledDeposits = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lease")
    .select("id, property_id, cancelled_at, deposit_cents, tenant(first_name, last_name, removed_at, created_at)")
    .not("cancelled_at", "is", null)
    .not("deposit_paid_on", "is", null)
    .is("deposit_returned_on", null)
    .is(ACTIVE_TENANTS, null)
    .order("created_at", { referencedTable: "tenant" });
  if (error) throw error;
  return data;
});

// Properties with a lease running today, for the sidebar dots. A cancelled lease never runs.
export const listRentedPropertyIds = cache(async (): Promise<Set<string>> => {
  const today = todayIso();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lease")
    .select("property_id")
    .is("cancelled_at", null)
    .lte("start_date", today)
    .or(`end_date.is.null,end_date.gte.${today}`);
  if (error) throw error;
  return new Set(data.map((lease) => lease.property_id));
});

// Former tenants whose phone, email or OIB, or whose lease's documents, are left, and when each comes up for review
// (lib/tenant-review.ts): every lease, running or not, with the day it stopped, its documents, and each tenant's day
// they were taken off. Administrators' (Settings → Backup &
// Export, the Dashboard's reminder); the others see only their companies' leases anyway.
export const listTenantReviews = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lease")
    .select(
      "id, property_id, end_date, cancelled_at, documents_review_after, property(street), document(id, name, created_at), tenant(id, first_name, last_name, phone, email, oib, contact_cleared_at, review_after, removed_at, created_at)",
    )
    .order("created_at", { referencedTable: "tenant" })
    .order("created_at", { referencedTable: "document" });
  if (error) throw error;
  const day = (at: string | null) => (at ? todayIso(new Date(at)) : null);
  return tenantReviews(
    data.map((l) => ({
      id: l.id,
      propertyId: l.property_id,
      property: l.property?.street ?? "—",
      ended: day(l.cancelled_at) ?? l.end_date,
      documentsReviewAfter: l.documents_review_after,
      documents: l.document.map((d) => ({ id: d.id, name: d.name, added: day(d.created_at) ?? "" })),
      tenants: l.tenant.map((t) => ({ ...t, left: day(t.removed_at) })),
    })),
    todayIso(),
  );
});
