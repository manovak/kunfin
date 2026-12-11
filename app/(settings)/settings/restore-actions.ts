"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { Refused } from "@/lib/data/access";
import { restoreRows } from "@/lib/data/backup";
import { parseBackupData, pointPeopleAt, upgradeBackupTypes } from "@/lib/restore";

// Restore from a backup (Settings → Backup & Export, or the setup wizard), for an administrator of a new, empty copy
// only (lib/data/backup.ts checks the same again). Its files follow, sent by the browser through the usual upload
// (app/(app)/files/route.ts), once the rows that name them are in.

export type RestoreError = "notBackup" | "notEmpty" | "failed";
// detail: what the database said when it refused, shown small under the message (not logged: it can name rows), since
// a restore is rare and only an administrator of an empty copy sees it.
type RestoreResult = { ok: true } | { ok: false; error: RestoreError; detail?: string };

// Every row of the backup in one step, so a failed try changes no data. me: which person in the backup is the
// administrator restoring it (their name, language, look and currency come along); everyone's reminders, documents
// and payments are credited to them, since logins are not in a backup.
export async function restoreBackup(dataJson: string, me: string | null): Promise<RestoreResult> {
  const member = await requireAdmin(); // outside the try: it may send the browser to sign in
  const data = parseBackupData(dataJson);
  if (!data) return { ok: false, error: "notBackup" };
  try {
    const own = data.tables.member?.find((row) => row.user_id === me) ?? {};
    // An older backup's Land / Plot gets one of today's types.
    await restoreRows({ userId: member.id }, pointPeopleAt(upgradeBackupTypes(data.tables), member.id), own);
  } catch (thrown) {
    if (thrown instanceof Refused && thrown.code === "notEmpty") return { ok: false, error: "notEmpty" };
    return { ok: false, error: "failed", detail: thrown instanceof Error ? thrown.message : String(thrown) };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
