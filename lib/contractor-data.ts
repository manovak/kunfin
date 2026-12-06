import { cache } from "react";
import { UUID } from "@/lib/properties";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/lib/supabase/database.types";

// Contractors as the pages read them: the maintenance companies (shared by all your companies) with their contacts.
export type Contact = Tables<"company_contact">;
export type Contractor = Tables<"company"> & { company_contact: Contact[] };
// A job from the maintenance log that a contractor did, with its property's street and its documents (offers,
// invoices, warranties); only the companies you can see, so only their documents.
export type ContractorJob = Pick<Tables<"maintenance">, "id" | "done_on" | "work" | "cost_cents" | "currency" | "property_id"> & {
  property: { street: string } | null;
  document: Tables<"document">[];
};

export const listContractors = cache(async (): Promise<Contractor[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("company").select("*, company_contact(*)").eq("category", "maintenance").order("name");
  if (error) throw error;
  return data;
});

// One contractor, or null when the id isn't one.
export const getContractor = cache(async (id: string): Promise<Contractor | null> => {
  if (!UUID.test(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("company").select("*, company_contact(*)").eq("id", id).eq("category", "maintenance").maybeSingle();
  if (error) throw error;
  return data;
});

// Its jobs, the latest first (removed entries left out), each with its documents, the newest first. The property is
// named by its column (property!property_id): a job also points at a property through extra_id.
export const listContractorJobs = cache(async (id: string): Promise<ContractorJob[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("maintenance")
    .select("id, done_on, work, cost_cents, currency, property_id, property!property_id(street), document(*)")
    .eq("company_id", id)
    .is("removed_at", null)
    .order("done_on", { ascending: false })
    .order("created_at", { referencedTable: "document", ascending: false });
  if (error) throw error;
  return data;
});

// The main contact: the one marked, else the first by name.
export const mainContact = (contacts: Contact[]): Contact | undefined =>
  contacts.find((c) => c.is_main) ?? [...contacts].sort((a, b) => a.name.localeCompare(b.name))[0];
