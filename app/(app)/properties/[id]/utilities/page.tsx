import { UtilityBills } from "../tenant-bills/utility-bills";

// OWNER > Utilities (a home, a property not in use): see UtilityBills.
export default function UtilitiesPage({ params, searchParams }: PageProps<"/properties/[id]/utilities">) {
  return <UtilityBills params={params} searchParams={searchParams} tab="utilities" />;
}
