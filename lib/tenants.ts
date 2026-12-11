// The Tenants page (app/(app)/tenants): who lives in the company's properties today, from the running leases.

type Named = { first_name: string; last_name: string };
type LeaseOf<T extends Named> = { property_id: string; start_date: string; cancelled_at: string | null; tenant: T[] };

const sameName = (a: Named, b: Named) =>
  a.first_name.trim().toLowerCase() === b.first_name.trim().toLowerCase() && a.last_name.trim().toLowerCase() === b.last_name.trim().toLowerCase();

// When a tenant moved in: the start of the earliest lease of that property they are on (by name), so a renewal, a new
// lease for the same people, keeps the day they came. leases: every lease you see, cancelled ones are left out.
export function tenantSince<T extends Named>(tenant: T, lease: LeaseOf<T>, leases: LeaseOf<T>[]): string {
  return leases
    .filter((l) => !l.cancelled_at && l.property_id === lease.property_id && l.start_date <= lease.start_date && l.tenant.some((t) => sameName(t, tenant)))
    .reduce((earliest, l) => (l.start_date < earliest ? l.start_date : earliest), lease.start_date);
}

// How long since a day (yyyy-mm-dd) until today, in whole years once a year has passed, else whole months; 0 months
// in the first month.
export function lengthOfStay(since: string, today: string): { years: number } | { months: number } {
  const [y1, m1, d1] = since.split("-").map(Number);
  const [y2, m2, d2] = today.split("-").map(Number);
  const months = Math.max(0, (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0));
  return months >= 12 ? { years: Math.floor(months / 12) } : { months };
}
