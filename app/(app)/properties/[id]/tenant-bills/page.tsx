import { UtilityBills } from "./utility-bills";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.property.tabs["tenant-bills"]);

// TENANT > Tenant bills (a long-term rental): see UtilityBills.
export default function TenantBillsPage({ params, searchParams }: PageProps<"/properties/[id]/tenant-bills">) {
  return <UtilityBills params={params} searchParams={searchParams} tab="tenant-bills" />;
}
