import { db } from "../db/client.ts";
import { companiesFor, type Actor } from "./access.ts";
import { asRow } from "./rows.ts";

// Leases and bookings as the pages read them, in the companies the actor can see. A lease comes with its tenants (the
// ones not removed: removed tenants stay in the database but are not shown), oldest first, its rents by date, and the
// months paid. property: one property's; id: one lease; open: only those not cancelled.
export async function leasesWithDetails(actor: Actor, filter: { property?: string; id?: string; open?: boolean } = {}) {
  const companies = await companiesFor(actor, "view");
  if (companies.length === 0) return [];
  let query = db()
    .selectFrom("lease")
    .innerJoin("property", "property.id", "lease.property_id")
    .selectAll("lease")
    .where("property.organization_id", "in", companies);
  if (filter.property) query = query.where("lease.property_id", "=", filter.property);
  if (filter.id) query = query.where("lease.id", "=", filter.id);
  if (filter.open) query = query.where("lease.cancelled_at", "is", null);
  const leases = await query.execute();
  if (leases.length === 0) return [];
  const ids = leases.map((l) => l.id);
  const [tenants, rents, payments] = await Promise.all([
    db().selectFrom("tenant").selectAll().where("lease_id", "in", ids).where("removed_at", "is", null).orderBy("created_at").execute(),
    db().selectFrom("rent_period").selectAll().where("lease_id", "in", ids).orderBy("valid_from").execute(),
    db().selectFrom("rent_payment").select(["lease_id", "month", "paid_on"]).where("lease_id", "in", ids).execute(),
  ]);
  return leases.map((lease) => ({
    ...asRow(lease),
    tenant: tenants.filter((t) => t.lease_id === lease.id).map(asRow),
    rent_period: rents.filter((r) => r.lease_id === lease.id).map(asRow),
    rent_payment: payments.filter((p) => p.lease_id === lease.id).map(({ month, paid_on }) => ({ month, paid_on })),
  }));
}

// Every lease's and a home's own rental agreement's property and end, cancelled ones too.
export async function leaseEnds(actor: Actor) {
  const companies = await companiesFor(actor, "view");
  if (companies.length === 0) return [];
  const [leases, homes] = await Promise.all([
    db()
      .selectFrom("lease")
      .innerJoin("property", "property.id", "lease.property_id")
      .select(["lease.property_id", "lease.end_date", "lease.cancelled_at"])
      .where("property.organization_id", "in", companies)
      .execute(),
    db()
      .selectFrom("home_lease")
      .innerJoin("property", "property.id", "home_lease.property_id")
      .select(["home_lease.property_id", "home_lease.end_date", "home_lease.cancelled_at"])
      .where("property.organization_id", "in", companies)
      .where("home_lease.extra_id", "is", null)
      .execute(),
  ]);
  return [...leases, ...homes].map(asRow);
}

// Every lease, running or not, with its property's street, its documents (oldest first) and all its tenants (removed
// ones too, oldest first): what is left of former tenants, for their review (lib/tenant-review.ts).
export async function leasesForReview(actor: Actor) {
  const companies = await companiesFor(actor, "view");
  if (companies.length === 0) return [];
  const leases = await db()
    .selectFrom("lease")
    .innerJoin("property", "property.id", "lease.property_id")
    .select(["lease.id", "lease.property_id", "lease.end_date", "lease.cancelled_at", "lease.documents_review_after", "property.street"])
    .where("property.organization_id", "in", companies)
    .execute();
  if (leases.length === 0) return [];
  const ids = leases.map((l) => l.id);
  const [documents, tenants] = await Promise.all([
    db().selectFrom("document").select(["id", "lease_id", "name", "created_at"]).where("lease_id", "in", ids).orderBy("created_at").execute(),
    db()
      .selectFrom("tenant")
      .select(["id", "lease_id", "first_name", "last_name", "phone", "email", "oib", "contact_cleared_at", "review_after", "removed_at", "created_at"])
      .where("lease_id", "in", ids)
      .orderBy("created_at")
      .execute(),
  ]);
  return leases.map(({ street, ...lease }) => ({
    ...asRow(lease),
    property: { street },
    document: documents.filter((d) => d.lease_id === lease.id).map(({ id, name, created_at }) => ({ id, name, created_at: created_at.toISOString() })),
    tenant: tenants.filter((t) => t.lease_id === lease.id).map(asRow),
  }));
}

// A property's bookings, newest check-in first.
export async function bookingsOf(actor: Actor, propertyId: string) {
  const companies = await companiesFor(actor, "view");
  if (companies.length === 0) return [];
  const rows = await db()
    .selectFrom("booking")
    .innerJoin("property", "property.id", "booking.property_id")
    .selectAll("booking")
    .where("booking.property_id", "=", propertyId)
    .where("property.organization_id", "in", companies)
    .orderBy("booking.check_in", "desc")
    .execute();
  return rows.map(asRow);
}
