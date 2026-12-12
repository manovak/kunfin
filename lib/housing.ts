import { cache } from "react";
import { getActor } from "@/lib/auth";
import { homeLeases } from "@/lib/data/housing";
import type { Row } from "@/lib/data/rows";

// A home rented from someone (Housing, docs/property-uses.md §4): its agreement (one open per property; a cancelled one
// is kept but counts nothing, so it is left out here) with its rent over time, soonest first (lib/data/housing.ts). A
// rented extra's agreement sits on its main property too, marked with extra_id (docs/property-types-extras.md §4):
// getHomeLease reads the property's own (extraId null) or one extra's, getExtraHomeLeases all of a property's extras'.
export type HomeRent = Row<"home_rent">;
export type HomeContact = Row<"home_lease_contact">;
export type HomeLease = Omit<Row<"home_lease">, "landlord_name"> & {
  landlord_name: string;
  home_rent: HomeRent[];
  rent_payment: Pick<Row<"rent_payment">, "month" | "paid_on">[];
  home_lease_contact: HomeContact[];
};

// The agreement runs until its end date has passed (empty: until further notice).
export const agreementRuns = (lease: { end_date: string | null }, today: string) => lease.end_date === null || lease.end_date >= today;

// Moved out for good: the agreement has ended and its deposit is settled (no deposit, or what came back is recorded).
export const agreementSettled = (lease: { end_date: string | null; deposit_cents: number | null; deposit_returned_on: string | null }, today: string) =>
  !agreementRuns(lease, today) && (lease.deposit_cents === null || lease.deposit_returned_on !== null);

// An extra's agreement may still lack its landlord (one added with the extra, or moved from its rent cost, while the
// main property had none to copy): "" then, which its card shows as just "We rent it" and its Edit asks for.
const withLandlord = <T extends { landlord_name: string | null }>(row: T) => ({ ...row, landlord_name: row.landlord_name ?? "" });

const leasesFor = async (filter: Parameters<typeof homeLeases>[1]) => {
  const actor = await getActor();
  return actor ? (await homeLeases(actor, filter)).map(withLandlord) : [];
};

// A property's agreements, its own and its extras'.
const propertyLeases = cache((propertyId: string): Promise<HomeLease[]> => leasesFor({ property: propertyId }));

export const getHomeLease = async (propertyId: string, extraId: string | null = null): Promise<HomeLease | null> =>
  (await propertyLeases(propertyId)).find((lease) => lease.extra_id === extraId) ?? null;

// A main property's extras' open agreements (the Extras tab, an extra's Edit, the results).
export const getExtraHomeLeases = async (propertyId: string): Promise<HomeLease[]> => (await propertyLeases(propertyId)).filter((lease) => lease.extra_id !== null);

// These extras' open agreements, wherever they are (Settings → Properties, for each extra's line).
export const listExtrasHomeLeases = cache((extraIds: string[]) => leasesFor({ extras: extraIds }));

// Every agreement with its rents and the months paid, a property's own and its extras' (extra_id), for Needs
// attention's "Rent due" (lib/attention.ts).
export const listHomeLeases = cache(() => leasesFor({}));
