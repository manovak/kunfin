import { db } from "../db/client.ts";
import { companiesFor, requireAdmin, requireRow, type Actor } from "./access.ts";
import { removeStoredFiles } from "./files.ts";
import { asRow } from "./rows.ts";

// Former tenants and one person's data (Settings → Backup & Export, administrators): every tenant row, what one
// person's rows hold, and the review's changes: contact details cleared, a lease's documents removed (with their
// files), or their review a year later.

// Every tenant row: its id, name and email.
export async function tenantNames(actor: Actor) {
  await requireAdmin(actor);
  return db().selectFrom("tenant").select(["id", "first_name", "last_name", "email"]).execute();
}

// These tenant rows (newest first), each with its lease, the lease's rents, months paid and property; their leases'
// documents (oldest first); and their properties' utilities with their bills.
export async function personRows(actor: Actor, ids: string[]) {
  await requireAdmin(actor);
  const companies = await companiesFor(actor, "view");
  if (ids.length === 0 || companies.length === 0) return null;
  const tenants = await db()
    .selectFrom("tenant")
    .select(["first_name", "last_name", "phone", "email", "oib", "created_at", "contact_cleared_at", "lease_id"])
    .where("id", "in", ids)
    .orderBy("created_at", "desc")
    .execute();
  if (tenants.length === 0) return null;
  const leaseIds = [...new Set(tenants.map((t) => t.lease_id))];
  const leases = await db()
    .selectFrom("lease")
    .innerJoin("property", "property.id", "lease.property_id")
    .select(["lease.id", "lease.property_id", "lease.start_date", "lease.end_date", "lease.cancelled_at", "lease.currency", "property.street", "property.city"])
    .where("lease.id", "in", leaseIds)
    .where("property.organization_id", "in", companies)
    .execute();
  const propertyIds = [...new Set(leases.map((l) => l.property_id))];
  const none = Promise.resolve([]);
  const [rents, payments, documents, utilities] = await Promise.all([
    leaseIds.length ? db().selectFrom("rent_period").select(["lease_id", "valid_from", "amount_cents"]).where("lease_id", "in", leaseIds).execute() : none,
    leaseIds.length ? db().selectFrom("rent_payment").select(["lease_id", "month", "paid_on"]).where("lease_id", "in", leaseIds).execute() : none,
    leaseIds.length ? db().selectFrom("document").select(["name", "created_at", "lease_id"]).where("lease_id", "in", leaseIds).orderBy("created_at").execute() : none,
    propertyIds.length ? db().selectFrom("utility").select(["id", "property_id", "kind", "name"]).where("property_id", "in", propertyIds).execute() : none,
  ]);
  const bills = utilities.length
    ? await db().selectFrom("tenant_bill").select(["utility_id", "month", "amount_cents", "currency"]).where("utility_id", "in", utilities.map((u) => u.id)).execute()
    : [];
  return {
    tenants: tenants.map((t) => {
      const lease = leases.find((l) => l.id === t.lease_id);
      return {
        ...asRow(t),
        lease: lease
          ? {
              ...asRow(lease),
              property: { street: lease.street, city: lease.city },
              rent_period: rents.filter((r) => r.lease_id === lease.id).map(({ valid_from, amount_cents }) => ({ valid_from, amount_cents })),
              rent_payment: payments.filter((p) => p.lease_id === lease.id).map(({ month, paid_on }) => ({ month, paid_on })),
            }
          : null,
      };
    }),
    documents: documents.map(asRow),
    utilities: utilities.map((u) => ({ ...u, tenant_bill: bills.filter((b) => b.utility_id === u.id).map(({ month, amount_cents, currency }) => ({ month, amount_cents, currency })) })),
  };
}

// A former tenant's phone, email and OIB cleared (the day kept); once only.
export async function clearTenantContacts(actor: Actor, tenantId: string): Promise<void> {
  await requireAdmin(actor);
  await requireRow(actor, "tenant", tenantId, "own");
  await db()
    .updateTable("tenant")
    .set({ phone: null, email: null, oib: null, contact_cleared_at: new Date() })
    .where("id", "=", tenantId)
    .where("contact_cleared_at", "is", null)
    .execute();
}

// Some of a lease's documents removed, with their files (only that lease's; on an archived property too).
export async function removeLeaseDocuments(actor: Actor, leaseId: string, documentIds: string[]): Promise<void> {
  await requireAdmin(actor);
  await requireRow(actor, "lease", leaseId, "own");
  if (documentIds.length === 0) return;
  await db()
    .transaction()
    .execute(async (tx) => {
      const docs = await tx.selectFrom("document").select(["id", "path"]).where("id", "in", documentIds).where("lease_id", "=", leaseId).execute();
      if (docs.length === 0) return;
      await tx.deleteFrom("document").where("id", "in", docs.map((d) => d.id)).execute();
      await removeStoredFiles(tx, docs.map((d) => d.path));
    });
}

// Keep 1 more year: a tenant's contact details, or a lease's documents, come up for review again on that day.
export async function reviewLater(actor: Actor, what: { tenantId: string } | { leaseId: string }, on: string): Promise<void> {
  await requireAdmin(actor);
  if ("tenantId" in what) {
    await requireRow(actor, "tenant", what.tenantId, "own");
    await db().updateTable("tenant").set({ review_after: on }).where("id", "=", what.tenantId).execute();
  } else {
    await requireRow(actor, "lease", what.leaseId, "own");
    await db().updateTable("lease").set({ documents_review_after: on }).where("id", "=", what.leaseId).execute();
  }
}
