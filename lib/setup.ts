// What a new property still needs, for the "Finish setting up" card on its Overview (docs/ui.md). Only what the owners
// can add later: a lease, a booking, a home's agreement, the purchase, fixed costs, insurance, documents, a photo, the
// land register.
import { groupOf, isRentedHome, type Use } from "./uses.ts";
import type { PropertyType } from "./validate.ts";

export type SetupStep = "lease" | "booking" | "agreement" | "purchase" | "costs" | "insurance" | "documents" | "photo" | "landRegister";

export type SetupInput = {
  use: Use;
  type: PropertyType; // a boat berth has no land register
  ownership: string;
  hasLease: boolean;
  hasBooking: boolean;
  hasHomeAgreement: boolean;
  hasCosts: boolean; // a fixed cost other than insurance
  hasInsurance: boolean;
  hasDocuments: boolean; // one of the property's own documents (with a type)
  hasPhoto: boolean;
  hasPurchase: boolean;
  hasLandRegister: boolean;
  hidden: boolean;
};

// What the property's Edit holds: the card gives these rows one Edit button between them (One Edit per item).
export const EDIT_STEPS: readonly SetupStep[] = ["purchase", "photo", "landRegister"];

// The missing ones, in the card's order; none once the owners hid the card. A home we rent has no purchase and no
// land register (the property form hides both), so it is not asked for them; nor is a boat berth, which usually has a
// concession instead of a land register entry.
export function setupSteps(p: SetupInput): SetupStep[] {
  if (p.hidden) return [];
  const owned = p.ownership !== "rent";
  const steps: [SetupStep, boolean][] = [
    ["lease", p.use === "long_term" && !p.hasLease],
    ["booking", p.use === "short_term" && !p.hasBooking],
    ["agreement", groupOf(p.use) === "home" && p.ownership === "rent" && !p.hasHomeAgreement],
    ["purchase", owned && !p.hasPurchase],
    ["costs", !p.hasCosts],
    ["insurance", !p.hasInsurance],
    ["documents", !p.hasDocuments],
    ["photo", !p.hasPhoto],
    ["landRegister", p.type !== "berth" && !isRentedHome(p.ownership, p.use) && !p.hasLandRegister],
  ];
  return steps.flatMap(([step, missing]) => (missing ? [step] : []));
}
