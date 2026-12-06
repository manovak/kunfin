// Runs once when the server starts, before it takes requests: brings the database up to date (lib/db/startup.ts).
// A missing or unreachable database doesn't stop the server; the setup wizard shows what is wrong.
// One line in the server's log says how it went, for whoever runs kunfin: no data and no password, only the state
// and the database's own message (the app's code never logs: CONSTRAINTS.md G2).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startDatabase } = await import("./lib/db/startup.ts");
  const result = await startDatabase();
  if (result.state === "no-url") console.warn("kunfin: DATABASE_URL is not set");
  else if (result.state === "failed") console.error(`kunfin: the database isn't ready: ${result.message}`);
  else console.info(result.ran.length ? `kunfin: database updated (${result.ran.join(", ")})` : "kunfin: database up to date");
}
