import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { db } from "../db/client.ts";
import type { Actor } from "./access.ts";
import { createLogin, deleteLogin } from "./auth.ts";

// The setup wizard's data (app/setup). One of the two ways in without a signed-in person (docs/security.md): it acts
// only while kunfin has no administrator, makes exactly one, and the setup code guards it (lib/setup.ts). Then the
// first company, for that administrator only, while there is none.

const DONE = Symbol.for("kunfin.setUp");
const store = globalThis as typeof globalThis & { [DONE]?: boolean };

// Whether kunfin has an administrator (an active member who is one).
export async function hasAdministrator(): Promise<boolean> {
  const row = await db().selectFrom("member").select("user_id").where("is_admin", "=", true).where("removed_at", "is", null).executeTakeFirst();
  return Boolean(row);
}

// For proxy.ts on every request: false until the wizard has made the administrator, then true for good (kept in
// memory once true, so a set-up kunfin asks the database nothing extra). No database, or none reachable: false.
export async function isSetUp(): Promise<boolean> {
  if (store[DONE]) return true;
  if (!process.env.DATABASE_URL) return false;
  try {
    store[DONE] = await hasAdministrator();
  } catch {
    return false;
  }
  return store[DONE];
}

// What the first step shows: the database's name and version, and how many of kunfin's tables it has.
export async function databaseFacts(): Promise<{ version: string; tables: number }> {
  const version = await sql<{ v: string }>`select version() as v`.execute(db());
  const tables = await sql<{ n: number }>`
    select count(*) as n from information_schema.tables
    where table_schema = database() and table_type = 'BASE TABLE' and table_name <> 'kunfin_migration'`.execute(db());
  const raw = version.rows[0]?.v ?? "";
  // "11.8.9-MariaDB-log" → "MariaDB 11.8.9"; MySQL says only its number.
  const number = raw.split("-")[0];
  return { version: /mariadb/i.test(raw) ? `MariaDB ${number}` : `MySQL ${number}`, tables: Number(tables.rows[0]?.n ?? 0) };
}

// Make the administrator: a login and an administrator's member row, once. Two tries at the same moment take turns
// (the lock kunfin_setup); the second finds an administrator and gets null, as any try after the first.
export async function createAdministrator(person: { name: string; email: string; password: string }): Promise<string | null> {
  return db()
    .connection()
    .execute(async (connection) => {
      const lock = await sql<{ got: number }>`select get_lock('kunfin_setup', 30) as got`.execute(connection);
      if (Number(lock.rows[0]?.got) !== 1) return null;
      try {
        if (await hasAdministrator()) return null;
        const userId = await createLogin(person);
        try {
          await db().insertInto("member").values({ user_id: userId, display_name: person.name, is_admin: true }).execute();
        } catch (error) {
          await deleteLogin(userId);
          throw error;
        }
        store[DONE] = true;
        return userId;
      } finally {
        await sql`select release_lock('kunfin_setup')`.execute(connection);
      }
    });
}

// How many companies there are (the wizard's last steps run while there is none).
export async function companyCount(): Promise<number> {
  const row = await db().selectFrom("organization").select(sql<number>`count(*)`.as("n")).executeTakeFirstOrThrow();
  return Number(row.n);
}

// A company's address from its name (/c/<slug>), as the Postgres version made it: lower case, č ć ž š đ and a few
// accented letters plain, anything else a dash, at most 50 characters; "company" when nothing is left.
export function companySlug(name: string): string {
  const plain = name.toLowerCase().replace(/[čćžšđäöüåéèáíóú]/g, (c) => "cczsdaouaeeaiou"["čćžšđäöüåéèáíóú".indexOf(c)]);
  const slug = plain.replace(/[^a-z0-9]+/g, "-").slice(0, 50).replace(/^-+|-+$/g, "");
  return slug || "company";
}

// The first company, by the administrator the wizard made, while there is none: they own it and start in it.
// Returns its address, or null when they aren't an administrator or a company exists already.
export async function createFirstCompany(actor: Actor, name: string): Promise<string | null> {
  return db()
    .transaction()
    .execute(async (tx) => {
      const admin = await tx.selectFrom("member").select("user_id").where("user_id", "=", actor.userId).where("is_admin", "=", true).where("removed_at", "is", null).executeTakeFirst();
      if (!admin) return null;
      const existing = await tx.selectFrom("organization").select("id").limit(1).forUpdate().executeTakeFirst();
      if (existing) return null;
      const id = randomUUID();
      const slug = companySlug(name);
      await tx.insertInto("organization").values({ id, name, slug }).execute();
      await tx.insertInto("membership").values({ organization_id: id, user_id: actor.userId, role: "owner" }).execute();
      await tx.updateTable("member").set({ last_company_id: id }).where("user_id", "=", actor.userId).execute();
      return slug;
    });
}
