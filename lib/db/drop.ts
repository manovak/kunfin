import { createConnection, type RowDataPacket } from "mysql2/promise";

// Drops every table and view of the database `target` names, so migrate() builds it again from nothing. Only for a
// database that holds nothing worth keeping: `allowed` gets its name and refuses any other (the tests' own,
// lib/db/test-database.ts; the demo's, lib/data/demo.ts).
export async function dropAllTables(target: string, allowed: (name: string) => boolean): Promise<void> {
  const conn = await createConnection({ uri: target, multipleStatements: true });
  try {
    const [[{ name }]] = await conn.query<RowDataPacket[]>("select database() as name");
    if (!allowed(String(name))) throw new Error(`Refusing to empty the database ${name}`);
    const [rows] = await conn.query<RowDataPacket[]>(
      "select table_name as name, table_type as type from information_schema.tables where table_schema = database()",
    );
    const views = rows.filter((row) => row.type === "VIEW").map((row) => `\`${row.name}\``);
    const tables = rows.filter((row) => row.type !== "VIEW").map((row) => `\`${row.name}\``);
    if (views.length) await conn.query(`drop view ${views.join(", ")}`);
    if (tables.length) await conn.query(`set foreign_key_checks = 0; drop table ${tables.join(", ")}; set foreign_key_checks = 1`);
  } finally {
    await conn.end();
  }
}
