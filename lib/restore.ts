// Restoring a backup (Settings → Data), the parts that need no database: reading the backup's data.json, pointing
// every person in it at the owner restoring it, and listing the files it names. Plain functions, so they are tested.
import { BACKUP_TABLES, type BackupTable } from "./backup.ts";

type Row = Record<string, unknown>;
export type BackupTables = Partial<Record<BackupTable, Row[]>>;
export type BackupData = { createdAt: string; tables: BackupTables };

// data.json as the backup wrote it ({ createdAt, tables: { name: rows } }), or null when it isn't one: an unknown table,
// or anything but a list of rows, means it is not a kunfin backup.
export function parseBackupData(text: string): BackupData | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(data) || typeof data.createdAt !== "string" || !isObject(data.tables)) return null;
  const tables: BackupTables = {};
  for (const [name, rows] of Object.entries(data.tables)) {
    const table = BACKUP_TABLES.find((t) => t === name);
    if (!table || !Array.isArray(rows) || !rows.every(isObject)) return null;
    tables[table] = rows;
  }
  return { createdAt: data.createdAt, tables };
}

function isObject(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The columns that hold a person's login.
const PEOPLE: [BackupTable, string[]][] = [
  ["reminder", ["created_by", "done_by"]],
  ["document", ["uploaded_by"]],
  ["rent_payment", ["created_by"]],
];

// Every person in the backup becomes the owner restoring it (me): logins are not in a backup, so co-owners are added
// again afterwards. The members are left out; the copy keeps the owner restoring it.
export function pointPeopleAt(tables: BackupTables, me: string): BackupTables {
  const out: BackupTables = { ...tables };
  delete out.member;
  for (const [table, columns] of PEOPLE) {
    out[table] = tables[table]?.map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, columns.includes(key) && value !== null ? me : value])));
  }
  return out;
}

// A backup made before the ten property types (01.12.2026) has type "land": it becomes a building plot, an agricultural
// plot or a forest by its land_kind, as the migration did (20261201120000_property_types.sql). Other or none: agricultural.
const LAND_TYPES: Record<string, string> = { building: "building_plot", agricultural: "agricultural_plot", forest: "forest" };
export function upgradeBackupTypes(tables: BackupTables): BackupTables {
  const property = tables.property?.map((row) =>
    row.type === "land" ? { ...row, type: LAND_TYPES[String(row.land_kind)] ?? "agricultural_plot" } : row,
  );
  return property ? { ...tables, property } : tables;
}

// Where the app itself puts files: a document (property/id.pdf|jpg|png), a property's photo, the logo. A restore puts
// files only where the app would.
const ID = "[0-9a-f-]{36}";
const STORED_FILE = new RegExp(`^(?:${ID}/${ID}\\.(?:pdf|jpg|png)|property-photos/${ID}/${ID}\\.jpg|organization/${ID}\\.(?:png|jpg))$`);
export const isStoredFilePath = (path: string) => STORED_FILE.test(path);

// The files the backup's rows name (documents, property photos, the logo), each restored to the same path.
export function backupFiles(tables: BackupTables): string[] {
  const paths = [
    ...(tables.document ?? []).map((row) => row.path),
    ...(tables.property ?? []).map((row) => row.photo_path),
    ...(tables.organization ?? []).map((row) => row.logo_path),
  ];
  return [...new Set(paths.filter((path): path is string => typeof path === "string"))];
}


// Check a backup (Settings → Backup & Export): what a backup holds, counted as the page shows it, and the files its rows
// name that the ZIP lacks (has: whether the ZIP has that entry). Nothing is restored.
export const CHECK_COUNTS = { companies: "organization", properties: "property", leases: "lease", costs: "expense", reminders: "reminder", documents: "document" } as const;
export type CheckCounts = Record<keyof typeof CHECK_COUNTS, number>;
export type BackupCheck = { createdAt: string; counts: CheckCounts; files: number; missing: number };

export function checkBackup(data: BackupData, has: (entry: string) => boolean): BackupCheck {
  const named = backupFiles(data.tables);
  const counts = Object.fromEntries(Object.entries(CHECK_COUNTS).map(([key, table]) => [key, data.tables[table]?.length ?? 0])) as CheckCounts;
  return { createdAt: data.createdAt, counts, files: named.length, missing: named.filter((path) => !has(`documents/${path}`)).length };
}
