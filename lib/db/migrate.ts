import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { createConnection, type RowDataPacket } from "mysql2/promise";

// The database's own changes, db/migrations/NNNN_name.sql: each file runs once, in name order, and is written down in
// kunfin_migration. Run when the server starts (instrumentation.ts), by `npm run db:migrate`, and by the database
// tests. Two servers starting at once take turns: the runner holds the lock kunfin_migrate while it works.
// MySQL and MariaDB can't undo a table change, so a file that fails halfway stays half done: a release is tried on a
// copy first and the database is backed up before it (docs/hosting-move.md, section 4).

const LOCK = "kunfin_migrate";
const FILE = /^\d{4}_[a-z0-9_]+\.sql$/;

export const migrationsDir = path.join(process.cwd(), "db", "migrations");

// Brings the database at url up to date; returns the files it ran (none when it already was).
export async function migrate(url: string, dir = migrationsDir): Promise<string[]> {
  if (typeof window !== "undefined") throw new Error("migrate is server only");
  const files = (await readdir(dir)).filter((name) => FILE.test(name)).sort();
  const db = await createConnection({ uri: url, multipleStatements: true, timezone: "Z" });
  try {
    await db.query("set time_zone = '+00:00'");
    const [[lock]] = await db.query<RowDataPacket[]>("select get_lock(?, 60) as got", [LOCK]);
    if (lock?.got !== 1) throw new Error("Another kunfin is updating this database. Try again in a minute.");
    try {
      await db.query(
        `create table if not exists kunfin_migration (
          name varchar(200) character set ascii collate ascii_bin not null primary key,
          applied_at datetime(3) not null default current_timestamp(3)
        ) engine = InnoDB`,
      );
      const [rows] = await db.query<RowDataPacket[]>("select name from kunfin_migration");
      const applied = new Set(rows.map((row) => String(row.name)));
      // A database a newer kunfin has updated: running older code on it could damage it.
      const unknown = [...applied].filter((name) => !files.includes(name));
      if (unknown.length > 0) throw new Error(`This database was updated by a newer kunfin (${unknown.join(", ")}). Install that version.`);
      const ran: string[] = [];
      for (const name of files) {
        if (applied.has(name)) continue;
        await db.query(await readFile(path.join(dir, name), "utf8"));
        await db.query("insert into kunfin_migration (name) values (?)", [name]);
        ran.push(name);
      }
      return ran;
    } finally {
      await db.query("select release_lock(?)", [LOCK]);
    }
  } finally {
    await db.end();
  }
}
