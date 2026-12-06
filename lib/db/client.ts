import { CompiledQuery, Kysely, MysqlDialect } from "kysely";
import { createPool } from "mysql2";
import type { DB } from "./types.ts";

// The app's one connection pool to MySQL or MariaDB (DATABASE_URL), shared by every request of this server.
// What comes back: a date as "YYYY-MM-DD" (as from Supabase), a time as a Date in UTC, a boolean as true or false,
// a number column as a number, json as its value (mysql2 reads MariaDB's json too). Write json as JSON.stringify(…).

const KEY = Symbol.for("kunfin.db");
const store = globalThis as typeof globalThis & { [KEY]?: Map<string, Kysely<DB>> };

export function createDb(url: string): Kysely<DB> {
  const pool = createPool({
    uri: url,
    timezone: "Z",
    dateStrings: ["DATE"],
    decimalNumbers: true,
    supportBigNumbers: true,
    connectionLimit: 5,
    // tinyint(1) is how both databases keep a boolean. field.string() reads the value, so it is called once.
    typeCast: (field, next) => {
      if (field.type !== "TINY" || field.length !== 1) return next();
      const value = field.string();
      return value === null ? null : value === "1";
    },
  });
  return new Kysely<DB>({
    dialect: new MysqlDialect({
      pool,
      // Every connection works in UTC, whatever the server's own time zone (current_timestamp defaults included).
      onCreateConnection: async (connection) => {
        await connection.executeQuery(CompiledQuery.raw("set time_zone = '+00:00'"));
      },
    }),
  });
}

// The pool for DATABASE_URL, made on first use and kept for the life of the server (also across dev reloads).
export function db(url = process.env.DATABASE_URL): Kysely<DB> {
  if (typeof window !== "undefined") throw new Error("db is server only");
  if (!url) throw new Error("DATABASE_URL is not set (see .env.example)");
  const pools = (store[KEY] ??= new Map());
  let pool = pools.get(url);
  if (!pool) {
    pool = createDb(url);
    pools.set(url, pool);
  }
  return pool;
}
