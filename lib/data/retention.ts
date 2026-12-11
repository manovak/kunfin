import { sql } from "kysely";
import { db } from "../db/client.ts";

// Personal data kunfin removes by itself (CONSTRAINTS.md, GDPR), as the Postgres version's nightly job did: a guest's
// name 2 years after check-out (the booking stays, marked with when its name went). The server runs it, not a person,
// so there is no actor (instrumentation.ts: at start, then once a day). Returns how many names went.
export async function removeOldGuestNames(): Promise<number> {
  const result = await db()
    .updateTable("booking")
    .set({ guest_name: null, name_removed_at: new Date() })
    .where("guest_name", "is not", null)
    .where("check_out", "<", sql<string>`current_date - interval 2 year`)
    .executeTakeFirst();
  return Number(result.numUpdatedRows);
}
