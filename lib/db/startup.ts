import { migrate } from "./migrate.ts";

// What happened to the database when this server started (instrumentation.ts runs startDatabase once), so the setup
// wizard can say what is missing or wrong instead of the server not starting. Kept on globalThis: Next.js may load
// this file more than once (the instrumentation and the pages are built separately).
export type DbStartup =
  | { state: "no-url" } // DATABASE_URL isn't set
  | { state: "ready"; ran: string[] } // up to date; ran: the migrations this start applied
  | { state: "failed"; message: string }; // can't connect, or a migration failed (the message names no password)

const KEY = Symbol.for("kunfin.dbStartup");
const store = globalThis as typeof globalThis & { [KEY]?: DbStartup };

export function dbStartup(): DbStartup | undefined {
  return store[KEY];
}

export async function startDatabase(url = process.env.DATABASE_URL): Promise<DbStartup> {
  let result: DbStartup;
  if (!url) result = { state: "no-url" };
  else {
    try {
      result = { state: "ready", ran: await migrate(url) };
    } catch (error) {
      result = { state: "failed", message: error instanceof Error ? error.message : String(error) };
    }
  }
  store[KEY] = result;
  return result;
}
