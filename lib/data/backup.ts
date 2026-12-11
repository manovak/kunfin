import { randomUUID } from "node:crypto";
import { sql, type Kysely, type Transaction } from "kysely";
import { db } from "../db/client.ts";
import type { DB } from "../db/types.ts";
import { BACKUP_TABLES, type BackupTable } from "../backup.ts";
import { Refused, refuseInDemo, requireAdmin, type Actor } from "./access.ts";
import { asRow } from "./rows.ts";

// Backup and restore (Settings → Backup & Export, and the setup wizard's "Yes, restore a backup"): administrators only.
// A backup is every row of every table in BACKUP_TABLES; its files come separately (lib/data/files.ts). A restore puts
// a backup's rows into a copy that is still empty, in one transaction, so a failed try changes nothing.

type Row = Record<string, unknown>;
type Column = { name: string; type: string };

// Each backup table's own columns, as this database has them (a generated column is left out: the database makes it).
async function columnsOf(ex: Kysely<DB> | Transaction<DB>): Promise<Map<string, Column[]>> {
  const { rows } = await sql<{ table_name: string; column_name: string; data_type: string; extra: string }>`
    select table_name, column_name, data_type, extra from information_schema.columns
    where table_schema = database() order by table_name, ordinal_position`.execute(ex);
  const map = new Map<string, Column[]>();
  for (const r of rows) {
    if (/generated/i.test(r.extra)) continue;
    map.set(r.table_name, [...(map.get(r.table_name) ?? []), { name: r.column_name, type: r.data_type }]);
  }
  return map;
}

// Every row of every backup table, as the pages read rows (times as ISO text, json as its value).
export async function backupRows(actor: Actor): Promise<Partial<Record<BackupTable, Row[]>>> {
  await requireAdmin(actor);
  const columns = await columnsOf(db());
  const tables: Partial<Record<BackupTable, Row[]>> = {};
  for (const table of BACKUP_TABLES) {
    const names = (columns.get(table) ?? []).map((c) => c.name);
    const rows = await db()
      .selectFrom(table as "organization")
      .select(names as "id"[])
      .execute();
    tables[table] = rows.map((row) => asRow(row as Row));
  }
  return tables;
}

// Once the browser has saved the ZIP: who made it and when (Last backup).
export async function recordBackup(actor: Actor): Promise<void> {
  await requireAdmin(actor);
  await db().insertInto("backup_log").values({ id: randomUUID(), created_by: actor.userId }).execute();
}

// How many rows these tables have now (Check a backup's "changed since").
export async function countRows<K extends string>(actor: Actor, tables: Record<K, BackupTable>): Promise<Record<K, number>> {
  await requireAdmin(actor);
  const entries = await Promise.all(
    Object.entries<BackupTable>(tables).map(async ([key, table]) => {
      const row = await db()
        .selectFrom(table as "organization")
        .select(sql<number>`count(*)`.as("n"))
        .executeTakeFirstOrThrow();
      return [key, Number(row.n)] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<K, number>;
}

// A copy with no property, supplier or reminder yet: the only kind a backup is restored into.
async function isEmpty(ex: Kysely<DB> | Transaction<DB>): Promise<boolean> {
  const found = await Promise.all(["property", "company", "reminder"].map((table) => ex.selectFrom(table as "property").select("id").limit(1).executeTakeFirst()));
  return found.every((row) => row === undefined);
}

// A backup's value as this database takes it: a time (ISO text) as a Date, json as its text, the rest as it is.
function valueFor(column: Column, value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if ((column.type === "datetime" || column.type === "timestamp") && typeof value === "string") return new Date(value);
  if (typeof value === "object") return JSON.stringify(value);
  return value;
}

// Rows in an order the foreign keys accept: a main property before its extras, an open reminder before its done times.
function inOrder(table: BackupTable, rows: Row[]): Row[] {
  if (table === "property") return [...rows].sort((a, b) => Number(a.main_property_id != null) - Number(b.main_property_id != null));
  if (table === "reminder") return [...rows].sort((a, b) => Number(a.repeat_of != null) - Number(b.repeat_of != null));
  return rows;
}

// Rows of the backup tables into this database (a restore, the demo's data), in BACKUP_TABLES order and inOrder within a
// table, so the foreign keys accept them. A column this database doesn't have is left out; one a row lacks takes its
// default. An error names the table and row.
export async function insertTables(tx: Transaction<DB>, tables: Partial<Record<BackupTable, Row[]>>, columns?: Map<string, Column[]>): Promise<void> {
  const known = columns ?? (await columnsOf(tx));
  for (const table of BACKUP_TABLES) {
    const own = known.get(table) ?? [];
    for (const [i, row] of inOrder(table, tables[table] ?? []).entries()) {
      const values = Object.fromEntries(own.filter((c) => c.name in row).map((c) => [c.name, valueFor(c, row[c.name])]));
      try {
        await tx
          .insertInto(table as "organization")
          .values(values as never)
          .execute();
      } catch (error) {
        // Which table and row refused, so the restore's message says where to look.
        throw new Error(`${table}, row ${i + 1}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
      }
    }
  }
}

export type RestoreProfile ={ display_name?: unknown; locale?: unknown; theme?: unknown; display_currency?: unknown };

// Restore a backup's rows (members left out: logins are not in a backup; lib/restore.ts pointPeopleAt credits their
// rows to the administrator restoring it) into this copy, which must still be empty ("notEmpty"). The companies it
// has (one made by the wizard or Settings, with nothing in it) give way to the backup's, at most 5. profile: the
// restoring administrator's name, language, look and currency, from their row in the backup. A column this database
// doesn't have is left out; one the backup lacks takes its default.
export async function restoreRows(actor: Actor, tables: Partial<Record<BackupTable, Row[]>>, profile: RestoreProfile): Promise<void> {
  refuseInDemo();
  await requireAdmin(actor);
  await db()
    .transaction()
    .execute(async (tx) => {
      if (!(await isEmpty(tx))) throw new Refused("notEmpty");
      const columns = await columnsOf(tx);
      if ((tables.organization?.length ?? 0) > 0) {
        const old = (await tx.selectFrom("organization").select("id").execute()).map((o) => o.id);
        if (old.length) {
          await tx.updateTable("member").set({ last_company_id: null }).where("last_company_id", "in", old).execute();
          await tx.deleteFrom("membership").where("organization_id", "in", old).execute();
          await tx.deleteFrom("reminder").where("organization_id", "in", old).execute();
          await tx.deleteFrom("organization").where("id", "in", old).execute();
        }
      }
      const rows = { ...tables, organization: tables.organization?.slice(0, 5) };
      delete rows.member; // logins are not in a backup: the copy keeps its own members
      await insertTables(tx, rows, columns);
      const text = (value: unknown) => (typeof value === "string" && value.length > 0 ? value : undefined);
      const me = {
        display_name: text(profile.display_name),
        locale: text(profile.locale),
        theme: text(profile.theme),
        display_currency: text(profile.display_currency),
      };
      const set = Object.fromEntries(Object.entries(me).filter(([, value]) => value !== undefined));
      if (Object.keys(set).length) await tx.updateTable("member").set(set).where("user_id", "=", actor.userId).execute();
      if (me.display_name) await tx.updateTable("auth_user").set({ name: me.display_name }).where("id", "=", actor.userId).execute();
    });
}
