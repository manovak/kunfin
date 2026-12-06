import { cache } from "react";
import { getActor } from "@/lib/auth";
import { propertyPlaces } from "@/lib/data/companies";

// Where your properties are: the country, postal code and town of every property you can see, in all your companies (they
// share their suppliers). Picks the Directory's countries and a country's regions to show first.
export const listPropertyPlaces = cache(async (): Promise<{ country: string; postal_code: string | null; city: string | null }[]> => {
  const actor = await getActor();
  return actor ? propertyPlaces(actor) : [];
});
