// The administrators' backup (Settings → Backup & Export): every row of every table, as data.json (what a restore
// reads) and as SQL inserts, every file, and a README on restoring. The tables themselves are not in it: kunfin makes
// them on its first start (db/migrations).

// The tables in the order a restore inserts them, each after the ones it points to.
export const BACKUP_TABLES = [
  "organization",
  "member",
  "company",
  "company_contact",
  "property",
  "property_use",
  "property_link",
  "home_lease",
  "home_rent",
  "home_lease_contact",
  "booking",
  "lease",
  "tenant",
  "rent_period",
  "rent_payment",
  "contract",
  "contract_amount",
  "expense",
  "utility",
  "tenant_bill",
  "provider",
  "maintenance",
  "reminder",
  "document",
] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number];

// A time as kunfin writes one ("2026-10-21T12:00:00.000Z", UTC); a backup from the Supabase version ends "+00:00".
const ISO_TIME = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2}(?:\.\d+)?)(?:Z|\+00:00)$/;

// A value as an SQL literal for MySQL/MariaDB: null, numbers and booleans as they are; a time as the database writes
// one; anything else quoted, its quotes doubled and its backslashes doubled (MySQL reads a backslash as an escape).
export function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  const text = typeof value === "string" ? value : JSON.stringify(value);
  const time = ISO_TIME.exec(text);
  if (time) return `'${time[1]} ${time[2].slice(0, 12)}'`;
  return `'${text.replaceAll("\\", "\\\\").replaceAll("'", "''")}'`;
}

// data.sql: one insert per row, in restore order, in one transaction, for a database kunfin has set up (its tables made
// on its first start). Foreign key checks are off while it runs, so the rows can go in table by table.
export function backupSql(tables: Partial<Record<BackupTable, Record<string, unknown>[]>>, createdAt: string): string {
  const lines = [`-- kunfin backup, ${createdAt}. Run on an empty kunfin database (see README.txt).`, "set foreign_key_checks = 0;", "start transaction;"];
  for (const table of BACKUP_TABLES) {
    for (const row of tables[table] ?? []) {
      const columns = Object.keys(row);
      lines.push(`insert into ${table} (${columns.map((c) => `\`${c}\``).join(", ")}) values (${columns.map((c) => sqlLiteral(row[c])).join(", ")});`);
    }
  }
  lines.push("commit;", "set foreign_key_checks = 1;");
  return `${lines.join("\n")}\n`;
}

export function backupReadme(createdAt: string, missing: string[]): string {
  return `kunfin backup, ${createdAt}

data.json    every row of every table: what kunfin restores
data.sql     the same rows as SQL inserts for MySQL or MariaDB
documents/   every uploaded file (documents, property photos, logos), in folders named as kunfin names them
${missing.length > 0 ? `\nNot in this backup (the file could not be read): ${missing.join(", ")}\n` : ""}
This backup holds personal data (tenants' names, OIB, phone numbers, guests' names). Keep it private and delete old
copies: the app removes a guest's name 2 years after check-out, but this file keeps the names it was made with.

Restore it in kunfin, on a new copy: its setup wizard asks "Do you have a backup?" once you have made your account;
pick Yes and choose this ZIP. Or, in a copy that is still empty: Settings > Backup & Export > Restore from backup.
The data and every file go back as they were. Logins are not in a backup: you restore it as the administrator, and
the others are invited again afterwards (Settings > Members).

---

kunfin sigurnosna kopija, ${createdAt}

data.json    svi redci svih tablica: ono što kunfin vraća
data.sql     isti redci kao SQL naredbe za MySQL ili MariaDB
documents/   sve učitane datoteke (dokumenti, fotografije nekretnina, logotipi), u mapama kako ih kunfin imenuje

Ova kopija sadrži osobne podatke (imena stanara, OIB, telefone). Čuvaj je na privatnom mjestu i briši stare kopije.

Vraćanje u kunfinu, na novoj kopiji: čarobnjak za postavljanje pita "Do you have a backup?" kad napraviš svoj račun;
odaberi Yes i ovaj ZIP. Ili, u kopiji koja je još prazna: Postavke > Sigurnosna kopija i izvoz > Vrati iz sigurnosne
kopije. Podaci i sve datoteke vraćaju se kakvi su bili. Korisnički računi nisu u kopiji: vraćaš je kao administrator,
a ostale poslije ponovno pozoveš (Postavke > Članovi).
`;
}
