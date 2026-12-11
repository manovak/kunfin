import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { db } from "../db/client.ts";
import { dropAllTables } from "../db/drop.ts";
import { migrate } from "../db/migrate.ts";
import { DEMO_LOGINS, DEMO_PASSWORD, demoData, type DemoFile, type DemoPerson } from "../demo-data.ts";
import { simplePdf } from "../demo-pdf.ts";
import { todayIso } from "../i18n/locale.ts";
import { isDemo } from "../demo.ts";
import { createLogin, getAuth } from "./auth.ts";
import { insertTables } from "./backup.ts";

// The demo (DEMO_MODE=1, demo.kunfin.app): its made-up data (lib/demo-data.ts), loaded once a day. The server checks it
// at start and every 15 minutes (instrumentation.ts); a new demo day starts at 03:00 in Stockholm, so the reset happens
// in the night, or at the first visit after it when the app was asleep.
//
// Only a database this loaded itself (marked in app_setting) is ever emptied, and the first load only goes into a
// database with no company and no person. So DEMO_MODE set on a copy with real data by mistake changes nothing: it
// answers "refused" and the server's log says so.

const MARK = "demo_loaded_on";
const ZONE = "Europe/Stockholm";
export type DemoRefresh = "current" | "loaded" | "refused";

export async function refreshDemo(url: string, now: Date = new Date()): Promise<DemoRefresh> {
  const day = todayIso(new Date(now.getTime() - 3 * 3_600_000), ZONE);
  const mark = await db().selectFrom("app_setting").select("value").where("name", "=", MARK).executeTakeFirst();
  if (mark?.value === day) return "current";
  if (!mark && !(await isEmpty())) return "refused";
  if (mark) await reset(url);
  try {
    await load(todayIso(now, ZONE), day);
  } catch (error) {
    await reset(url); // a half-made demo (its logins are written before the rest) is cleared, so the next try starts clean
    throw error;
  }
  return "loaded";
}

// The sign-in page's one-click demo login (DEMO_MODE=1 only), with the shown password. It skips the typed form's attempt
// limit, so nobody can lock the demo's logins by typing wrong passwords on purpose.
export async function signInAsDemo(headers: Headers, person: string): Promise<boolean> {
  const login = DEMO_LOGINS.find((l) => l.person === person);
  if (!isDemo() || !login) return false;
  const auth = await getAuth();
  await auth.api.signInEmail({ body: { email: login.email, password: DEMO_PASSWORD, rememberMe: true }, headers });
  return true;
}

async function isEmpty(): Promise<boolean> {
  const [company, person, login] = await Promise.all([
    db().selectFrom("organization").select("id").limit(1).executeTakeFirst(),
    db().selectFrom("member").select("user_id").limit(1).executeTakeFirst(),
    db().selectFrom("auth_user").select("id").limit(1).executeTakeFirst(),
  ]);
  return !company && !person && !login;
}

async function reset(url: string): Promise<void> {
  await dropAllTables(url, () => true); // only reached for the demo's own database (above)
  await migrate(url);
}

// A demo file's bytes: a photo from demo/photos (shipped with the server: next.config.ts), or a sample PDF. The photos
// are in kunfin-hub only (they aren't MIT: demo/photos/SOURCES.md): without the folder a property just has no photo.
async function makeFile(file: DemoFile): Promise<{ path: string; content: Buffer; mime: string } | null> {
  if (!("photo" in file)) return { path: file.path, content: simplePdf(file.pdf.title, file.pdf.lines), mime: "application/pdf" };
  const content = await readFile(path.join(process.cwd(), "demo", "photos", file.photo)).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  return content && { path: file.path, content, mime: "image/jpeg" };
}

async function load(today: string, day: string): Promise<void> {
  const people = {} as Record<DemoPerson, string>;
  for (const login of DEMO_LOGINS) people[login.person] = await createLogin({ email: login.email, name: login.name, password: DEMO_PASSWORD });
  const { tables, memberships, files } = demoData(today, people);
  const made = (await Promise.all(files.map(makeFile))).filter((f) => f !== null);
  const sizes = new Map(made.map((f) => [f.path, f.content.length]));
  for (const document of tables.document ?? []) document.size_bytes = sizes.get(String(document.path));
  for (const property of tables.property ?? []) if (property.photo_path && !sizes.has(String(property.photo_path))) property.photo_path = null;
  await db()
    .transaction()
    .execute(async (tx) => {
      await insertTables(tx, tables);
      await tx.insertInto("membership").values(memberships).execute();
      for (const file of made) {
        await tx.insertInto("stored_file").values({ path: file.path, content: file.content, mime_type: file.mime, size_bytes: file.content.length, created_by: people.admin }).execute();
      }
      // A backup made 40 days ago, so the demo doesn't open asking for one.
      await tx.insertInto("backup_log").values({ id: randomUUID(), created_by: people.admin, created_at: new Date(Date.parse(`${today}T10:00:00Z`) - 40 * 86_400_000) }).execute();
      await tx.insertInto("app_setting").values({ name: MARK, value: day }).execute();
    });
}
