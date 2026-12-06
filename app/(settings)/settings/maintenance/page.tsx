import { redirect } from "next/navigation";
import { companyPath, getOrganization } from "@/lib/organization";

// Maintenance companies moved to Contractors in the main menu (18.11.2026); an old bookmark lands there.
export default async function MaintenanceCompaniesPage() {
  redirect(companyPath(await getOrganization(), "/contractors"));
}
