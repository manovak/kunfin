import { Refused } from "@/lib/data/access";

// A change through lib/data, as a form's action reads it: its result (data), or the code of the rule that refused it
// (error.code, as the Postgres version raised it: KU007…; "" for anything else).
export async function tried<T>(change: () => Promise<T>): Promise<{ data: T; error: null } | { data: null; error: { code: string } }> {
  try {
    return { data: await change(), error: null };
  } catch (error) {
    return { data: null, error: { code: error instanceof Refused ? error.code : "" } };
  }
}
