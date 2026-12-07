import { db } from "../db/client.ts";
import { companiesFor, type Actor } from "./access.ts";
import { asRow } from "./rows.ts";

// Homes rented from someone (Housing, docs/property-uses.md §4): the open agreements (a cancelled one is kept but
// counts nothing, so it is left out) in the companies the actor can see, each with its rents, soonest first, and the
// months paid. property: one property's, its own and its extras' (extra_id); extras: these extras' wherever they are.
export async function homeLeases(actor: Actor, filter: { property?: string; extras?: string[] } = {}) {
  const companies = await companiesFor(actor, "view");
  if (companies.length === 0 || filter.extras?.length === 0) return [];
  let query = db()
    .selectFrom("home_lease")
    .innerJoin("property", "property.id", "home_lease.property_id")
    .selectAll("home_lease")
    .where("property.organization_id", "in", companies)
    .where("home_lease.cancelled_at", "is", null);
  if (filter.property) query = query.where("home_lease.property_id", "=", filter.property);
  if (filter.extras) query = query.where("home_lease.extra_id", "in", filter.extras);
  const leases = await query.execute();
  if (leases.length === 0) return [];
  const ids = leases.map((l) => l.id);
  const [rents, payments] = await Promise.all([
    db().selectFrom("home_rent").selectAll().where("home_lease_id", "in", ids).orderBy("valid_from").execute(),
    db().selectFrom("rent_payment").select(["home_lease_id", "month", "paid_on"]).where("home_lease_id", "in", ids).execute(),
  ]);
  return leases.map((lease) => ({
    ...asRow(lease),
    home_rent: rents.filter((r) => r.home_lease_id === lease.id).map(asRow),
    rent_payment: payments.filter((p) => p.home_lease_id === lease.id).map(({ month, paid_on }) => ({ month, paid_on })),
  }));
}
