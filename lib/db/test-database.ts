import { createConnection, type RowDataPacket } from "mysql2/promise";

// For the database tests only: empties the test database (TEST_DATABASE_URL), so a test can start from nothing. It
// refuses any database whose name doesn't end in _test.
export async function emptyTestDatabase(target: string) {
  const conn = await createConnection({ uri: target, multipleStatements: true });
  try {
    const [[{ name }]] = await conn.query<RowDataPacket[]>("select database() as name");
    if (!String(name).endsWith("_test")) throw new Error(`Refusing to empty ${name}: a test database's name ends in _test`);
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
