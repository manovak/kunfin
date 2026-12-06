import { cache } from "react";
import { getActor } from "@/lib/auth";
import { contractorJobs, getContractor as findContractor, listContractors as allContractors } from "@/lib/data/suppliers";
import { UUID } from "@/lib/properties";
import type { Tables } from "@/lib/supabase/database.types";

// Contractors as the pages read them: the maintenance companies (shared by all your companies) with their contacts
// (lib/data/suppliers.ts).
export type Contact = Tables<"company_contact">;
export type Contractor = Tables<"company"> & { company_contact: Contact[] };
// A job from the maintenance log that a contractor did, with its property's street and its documents (offers,
// invoices, warranties); only the companies you can see, so only their documents.
export type ContractorJob = Pick<Tables<"maintenance">, "id" | "done_on" | "work" | "cost_cents" | "currency" | "property_id"> & {
  property: { street: string } | null;
  document: Tables<"document">[];
};

export const listContractors = cache(async (): Promise<Contractor[]> => {
  const actor = await getActor();
  return actor ? allContractors(actor) : [];
});

// One contractor, or null when the id isn't one.
export const getContractor = cache(async (id: string): Promise<Contractor | null> => {
  const actor = await getActor();
  if (!actor || !UUID.test(id)) return null;
  return findContractor(actor, id);
});

// Its jobs, the latest first (removed entries left out), each with its documents, the newest first.
export const listContractorJobs = cache(async (id: string): Promise<ContractorJob[]> => {
  const actor = await getActor();
  if (!actor || !UUID.test(id)) return [];
  return contractorJobs(actor, id);
});

// The main contact: the one marked, else the first by name.
export const mainContact = (contacts: Contact[]): Contact | undefined =>
  contacts.find((c) => c.is_main) ?? [...contacts].sort((a, b) => a.name.localeCompare(b.name))[0];
