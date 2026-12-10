import { sql } from "kysely";
import { db } from "../db/client.ts";
import { requireSomewhere, type Actor } from "./access.ts";

// Exchange rates (lib/exchange-rates.ts): the latest stored per currency, and today's when fetched. Shared by every
// company, like suppliers: any member reads them and stores a day's fetched rates (the Dashboard asks for them).

export async function latestRates(actor: Actor): Promise<{ currency: string; day: string; per_eur: number }[]> {
  await requireSomewhere(actor, "view");
  return db().selectFrom("latest_rate").select(["currency", "day", "per_eur"]).execute();
}

// A day's rates; one already stored for that currency and day stays as it is.
export async function storeRates(actor: Actor, rows: { currency: string; day: string; per_eur: number; source: string }[]): Promise<void> {
  await requireSomewhere(actor, "view");
  if (rows.length === 0) return;
  await db()
    .insertInto("exchange_rate")
    .values(rows)
    .onDuplicateKeyUpdate({ per_eur: sql<number>`per_eur` })
    .execute();
}
