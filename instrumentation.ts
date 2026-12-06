// Runs once when the server starts, before it takes requests: brings the database up to date (lib/db/startup.ts).
// A missing or unreachable database doesn't stop the server; the setup wizard shows what is wrong.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startDatabase } = await import("./lib/db/startup.ts");
  await startDatabase();
}
