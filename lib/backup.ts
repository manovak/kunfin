// The owners' backup (Settings → Data): every row of every table as SQL inserts, plus a README on restoring.
// The schema itself is not in it: it lives in supabase/migrations.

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

// A value as an SQL literal: null, numbers and booleans as they are, anything else quoted (a quote doubled).
export function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return `'${text.replaceAll("'", "''")}'`;
}

// data.sql: one insert per row, in restore order, in one transaction. Triggers and foreign key checks are off while it
// runs (session_replication_role), or every restored property would get its starting utilities a second time.
export function backupSql(tables: Partial<Record<BackupTable, Record<string, unknown>[]>>, createdAt: string): string {
  const lines = [
    `-- kunfin backup, ${createdAt}. Run on an empty database built from supabase/migrations (see README.txt).`,
    "begin;",
    "set local session_replication_role = replica;",
  ];
  for (const table of BACKUP_TABLES) {
    for (const row of tables[table] ?? []) {
      const columns = Object.keys(row);
      lines.push(`insert into public.${table} (${columns.join(", ")}) values (${columns.map((c) => sqlLiteral(row[c])).join(", ")});`);
    }
  }
  lines.push("commit;");
  return `${lines.join("\n")}\n`;
}

export function backupReadme(createdAt: string, missing: string[]): string {
  return `kunfin backup, ${createdAt}

data.sql     every row of every table, for restoring
data.json    the same data, readable in any editor
documents/   every uploaded file, in the same folders as in storage
${missing.length > 0 ? `\nNot in this backup (the file could not be read): ${missing.join(", ")}\n` : ""}
This backup holds personal data (tenants' names, OIB, phone numbers, guests' names). Keep it private and delete old
copies: the app removes a guest's name 2 years after check-out, but this file keeps the names it was made with.

Restore in the app (the easy way): set up a new copy and sign in as its first owner (docs/deploy.md, "Starting over
after a crash"), then on a computer Settings > Data > Restore from backup, and pick this ZIP.

Restore by hand instead, into an empty database (for example a new Supabase project):
1. Apply the migrations: npx supabase link --project-ref <ref>, then npx supabase db push.
2. Supabase dashboard > SQL Editor: run data.sql.
3. Storage > bucket "documents": upload the folders inside documents/, keeping their names.
4. Login accounts are not in the backup. In a new project, create them again (Authentication > Users) and point the
   rows at the new ids, for each person:
   update public.member set user_id = '<new id>' where user_id = '<old id>';
   and the same for reminder.created_by, reminder.done_by and document.uploaded_by.

---

kunfin sigurnosna kopija, ${createdAt}

data.sql     svi redci svih tablica, za vraćanje
data.json    isti podaci, čitljivi u bilo kojem uređivaču
documents/   sve učitane datoteke, u istim mapama kao u pohrani

Ova kopija sadrži osobne podatke (imena stanara, OIB, telefone). Čuvaj je na privatnom mjestu i briši stare kopije.

Vraćanje u aplikaciji (lakši način): postavi novu kopiju i prijavi se kao njezin prvi vlasnik (docs/deploy.md,
"Starting over after a crash"), zatim Postavke > Sigurnosna kopija > Vrati iz sigurnosne kopije i odaberi ovaj ZIP.

Vraćanje ručno, u praznu bazu (npr. novi Supabase projekt):
1. Primijeni migracije: npx supabase link --project-ref <ref>, zatim npx supabase db push.
2. Supabase nadzorna ploča > SQL Editor: pokreni data.sql.
3. Storage > spremnik "documents": učitaj mape iz documents/, s istim nazivima.
4. Korisnički računi nisu u kopiji. U novom projektu napravi ih ponovno (Authentication > Users) i poveži redke s novim
   id-jevima (koraci iznad, na engleskom).
`;
}
