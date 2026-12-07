import { cache } from "react";
import { getActor } from "@/lib/auth";
import { leaseEnds, leasesForReview, leasesWithDetails } from "@/lib/data/leases";
import { rentedPropertyIds } from "@/lib/data/properties";
import { todayIso } from "@/lib/i18n/locale";
import { splitLeases } from "@/lib/lease-rules";
import { tenantReviews } from "@/lib/tenant-review";
import { UUID } from "@/lib/properties";
import type { Tables } from "@/lib/supabase/database.types";

export type Tenant = Tables<"tenant">;
export type RentPeriod = Tables<"rent_period">;
export type Lease = Tables<"lease"> & { tenant: Tenant[]; rent_period: RentPeriod[]; rent_payment: Pick<Tables<"rent_payment">, "month" | "paid_on">[] };

// Leases with their tenants (removed ones left out), rents and months paid (lib/data/leases.ts), in the companies you
// can see.
const leases = async (filter: Parameters<typeof leasesWithDetails>[1]): Promise<Lease[]> => {
  const actor = await getActor();
  return actor ? leasesWithDetails(actor, filter) : [];
};

// Every lease of a property, split into current, upcoming and previous (see splitLeases).
export const getLeases = cache(async (propertyId: string) => splitLeases<Lease>(await leases({ property: propertyId }), todayIso()));

export const getLease = cache(async (propertyId: string, leaseId: string): Promise<Lease | null> => {
  if (!UUID.test(leaseId)) return null; // a typo in the URL is "not found", not a database error
  return (await leases({ property: propertyId, id: leaseId }))[0] ?? null;
});

// Where a lease is shown: an ended or cancelled one on its own page, otherwise on the Lease & rent tab.
export function leaseHref(propertyId: string, lease: { id: string; end_date: string | null; cancelled_at?: string | null }) {
  const ended = lease.end_date !== null && lease.end_date < todayIso();
  return ended || lease.cancelled_at ? `/properties/${propertyId}/lease/${lease.id}` : `/properties/${propertyId}/lease`;
}

// Every lease that is not cancelled, with its dates, deposit, rents and tenants' names, for Home (rent a month), the
// calendar and Needs attention (lease starts and ends, rent changes, deposit returns, rent from the tenants).
export const listLeasesWithRent = cache(() => leases({ open: true }));

// Every lease's and home rental agreement's (Housing) property and end, cancelled ones too (Link one you have:
// lib/extras.ts linkCandidates leaves out a garage, parking spot or storage with either running now or later).
export const listLeaseEnds = cache(async () => {
  const actor = await getActor();
  return actor ? leaseEnds(actor) : [];
});

// Cancelled leases whose deposit was paid but isn't recorded as returned yet, for Needs attention (until it is).
export const listCancelledDeposits = cache(async () =>
  (await leases({})).filter((l) => l.cancelled_at !== null && l.deposit_paid_on !== null && l.deposit_returned_on === null),
);

// Properties with a lease running today, for the sidebar dots. A cancelled lease never runs.
export const listRentedPropertyIds = cache(async (): Promise<Set<string>> => {
  const actor = await getActor();
  return actor ? rentedPropertyIds(actor, todayIso()) : new Set<string>();
});

// Former tenants whose phone, email or OIB, or whose lease's documents, are left, and when each comes up for review
// (lib/tenant-review.ts): every lease, running or not, with the day it stopped, its documents, and each tenant's day
// they were taken off. Administrators' (Settings → Backup &
// Export, the Dashboard's reminder); the others see only their companies' leases anyway.
export const listTenantReviews = cache(async () => {
  const actor = await getActor();
  const data = actor ? await leasesForReview(actor) : [];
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
