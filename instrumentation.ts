// Runs once when the server starts, before it takes requests: brings the database up to date (lib/db/startup.ts).
// A missing or unreachable database doesn't stop the server; the setup wizard shows what is wrong.
// One line in the server's log says how it went, for whoever runs kunfin: no data and no password, only the state
// and the database's own message (the app's code never logs: CONSTRAINTS.md G2).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // After a form's server action redirects, Next.js fetches the next page from this server to send it along. It asks
  // the site's public address, which a host's server can't always reach from inside (Hostinger can't), and may wait on
  // it: ask this server's own port instead. Next's own setting for it (internal). Under LiteSpeed (Hostinger) the app
  // listens on a socket LiteSpeed hands it, not on PORT, so this fails at once too and Next falls back to a plain page
  // change: "failed to get redirect response" in the log there is expected and harmless (one more round trip).
  if (process.env.NODE_ENV === "production" && !process.env.__NEXT_PRIVATE_ORIGIN) {
    process.env.__NEXT_PRIVATE_ORIGIN = `http://127.0.0.1:${process.env.PORT ?? 3000}`;
  }
  const { startDatabase } = await import("./lib/db/startup.ts");
  const result = await startDatabase();
  if (result.state === "no-url") console.warn("kunfin: DATABASE_URL is not set");
  else if (result.state === "failed") console.error(`kunfin: the database isn't ready: ${result.message}`);
  else console.info(result.ran.length ? `kunfin: database updated (${result.ran.join(", ")})` : "kunfin: database up to date");
  if (result.state !== "ready") return;
  if (process.env.DEMO_MODE === "1") await keepDemoFresh(process.env.DATABASE_URL as string);
  await removeOldDataDaily();
}

// DEMO_MODE=1 (demo.kunfin.app): the made-up data loaded again each night (lib/data/demo.ts), checked now and then every
// 15 minutes. One line in the log when it loads, refuses (a database that isn't the demo's) or fails.
async function keepDemoFresh(url: string) {
  const { refreshDemo } = await import("./lib/data/demo.ts");
  const run = () =>
    refreshDemo(url)
      .then((state) => {
        if (state === "loaded") console.info("kunfin: demo data loaded");
        if (state === "refused") console.error("kunfin: DEMO_MODE is on, but this database has data the demo didn't load: nothing was changed");
      })
      .catch((error: unknown) => console.error(`kunfin: loading the demo data failed: ${error instanceof Error ? error.message : String(error)}`));
  await run();
  setInterval(run, 15 * 60 * 1000).unref();
}

// The personal data kunfin removes by itself (lib/data/retention.ts): now, then every 24 hours while the server runs.
// The timer doesn't keep the server alive. A failed try is one line in the log and is tried again the next day.
async function removeOldDataDaily() {
  const { removeOldGuestNames } = await import("./lib/data/retention.ts");
  const run = () =>
    removeOldGuestNames().catch((error: unknown) => console.error(`kunfin: removing old guest names failed: ${error instanceof Error ? error.message : String(error)}`));
  await run();
  setInterval(run, 24 * 60 * 60 * 1000).unref();
}
