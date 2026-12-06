import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

// Where your properties are: the country, postal code and town of every property you can see, in all your companies (they
// share their suppliers). Picks the Directory's countries and a country's regions to show first.
export const listPropertyPlaces = cache(async (): Promise<{ country: string; postal_code: string | null; city: string | null }[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("property").select("country, postal_code, city");
  if (error) throw error;
  return data;
});
