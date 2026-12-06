import { cache } from "react";
import { getBookings } from "@/lib/bookings";
import { getCosts, getUtilities } from "@/lib/costs";
import { getExtraHomeLeases, getHomeLease } from "@/lib/housing";
import { getLeases } from "@/lib/leases";
import { getMaintenance } from "@/lib/maintenance";
import { getProperty, getPropertyUses } from "@/lib/properties";
import { todayIso } from "@/lib/i18n/locale";
import type { ResultInput } from "@/lib/result";
import { loanCounts, propertyUseOn } from "@/lib/uses";

// What the result rules (lib/result.ts) need for one property: all its leases, its fixed costs and insurance, its
// one-off costs, the maintenance the owners paid (counted like a one-off cost on the date of the work) and its loan's
// monthly payment, when it has one with both dates, its utilities' bills (owner costs outside long-term rental) and its
// use history (which months count where), and a rented home's agreement (its rent and deposit; a home rented from
// someone, or one paid in cash or otherwise, has no loan, even one saved before: loanCounts), and a short-term rental's bookings. Used by the property's Overview and, summed, by the Dashboard.
export const getResultInput = cache(async (propertyId: string): Promise<ResultInput> => {
  const [{ current, upcoming, previous }, { contracts, expenses }, maintenance, property, uses, utilities, home, extraHomes, bookings] = await Promise.all([
    getLeases(propertyId),
    getCosts(propertyId),
    getMaintenance(propertyId),
    getProperty(propertyId),
    getPropertyUses(propertyId),
    getUtilities(propertyId),
    getHomeLease(propertyId),
    getExtraHomeLeases(propertyId),
    getBookings(propertyId),
  ]);
  const repairs = maintenance.flatMap((m) =>
    m.paid_by === "owners" && m.cost_cents !== null ? [{ spent_on: m.done_on, amount_cents: m.cost_cents, label: m.work, maintenance: true, extra_id: m.extra_id }] : [],
  );
  const loan =
    property && loanCounts(property, propertyUseOn(uses, todayIso())) && property.loan_payment_cents && property.loan_start && property.loan_end
      ? { payment_cents: property.loan_payment_cents, start: property.loan_start, end: property.loan_end }
      : null;
  return {
    leases: [...(current ? [current] : []), ...upcoming, ...previous],
    costs: contracts,
    expenses: [...expenses.map((e) => ({ spent_on: e.spent_on, amount_cents: e.amount_cents, label: e.description, extra_id: e.extra_id })), ...repairs],
    loan,
    uses,
    home: home && { ...home, rents: home.home_rent },
    extraHomes: extraHomes.flatMap((h) => (h.extra_id ? [{ ...h, extra_id: h.extra_id, rents: h.home_rent }] : [])),
    bookings,
    bills: utilities.flatMap((u) => u.tenant_bill.map((b) => ({ id: u.id, month: b.month, amount_cents: b.amount_cents }))),
  };
});
