"use client";

import { strFromU8, unzip, type Unzipped } from "fflate";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { useAppSettings } from "@/components/app-settings";
import type { Messages } from "@/lib/i18n/en";
import { formatDate } from "@/lib/i18n/locale";
import { backupFiles, parseBackupData, type BackupData } from "@/lib/restore";
import { buttonClass, choiceClass, errorTextClass, secondaryButtonClass, wizardButtonRowClass } from "@/lib/ui";
import { restoreBackup } from "./restore-actions";

type T = Messages["settings"]["backup"]["restore"];
type Picked = { data: BackupData; text: string; zip: Unzipped; people: { id: string; name: string; admin: boolean }[] };

// Server actions take at most 1 MB (Next's default); a backup's data without its files is usually a few dozen KB.
// shortcut: a bigger one is refused with a message pointing to README.txt; raise serverActions.bodySizeLimit if a real one ever is.
const MAX_DATA = 900_000;
const TYPES: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", png: "image/png" };

// Restore from a backup, on a new, empty copy: pick the ZIP (opened here in the browser), say which person in it you
// are, then all the data goes in in one step (a failed try changes nothing), and then every file is sent as uploads are
// (app/(app)/files/route.ts). A file that didn't go in is sent again by pressing the button again; one already there is
// fine. next: where to go once everything is in (the setup wizard's last step); else the page shows what was restored.
// back: the wizard's Back, bottom left, with Restore bottom right (greyed out until a backup is picked) and no Cancel.
export function RestoreButton({ t, next, back }: { t: T; next?: string; back?: ReactNode }) {
  const { locale } = useAppSettings();
  const router = useRouter();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null); // what refused it (the database, storage), small under the error
  const [done, setDone] = useState<{ others: string[]; missing: number } | null>(null);
  const [restored, setRestored] = useState(false); // the data is in; only files are left
  const [pending, startTransition] = useTransition();

  const open = (file: File) =>
    startTransition(async () => {
      setError(null);
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const zip = await new Promise<Unzipped>((resolve, reject) => unzip(bytes, (failure, entries) => (failure ? reject(failure) : resolve(entries))));
        const text = zip["data.json"] ? strFromU8(zip["data.json"]) : "";
        const data = parseBackupData(text);
        if (!data) return setError(t.notBackup);
        const people = (data.tables.member ?? []).map((m) => ({ id: String(m.user_id), name: String(m.display_name || "—"), admin: m.is_admin === true || m.role === "owner" }));
        setPicked({ data, text, zip, people });
        setMe(people.find((p) => p.admin)?.id ?? people[0]?.id ?? null); // an older backup marks them owner
      } catch {
        setError(t.notBackup);
      }
    });

  const run = (backup: Picked) =>
    startTransition(async () => {
      setError(null);
      setDetail(null);
      const fail = (why: string | null | undefined) => {
        setDetail(why ?? null);
        setError(t.failed);
      };
      if (backup.text.length > MAX_DATA) return setError(t.tooBig);
      try {
        if (!restored) {
          setStatus(t.data);
          const result = await restoreBackup(backup.text, me);
          if (!result.ok) {
            setDetail(result.detail ?? null);
            return setError(t[result.error]);
          }
          setRestored(true);
        }
        const named = backupFiles(backup.data.tables);
        const paths = named.filter((path) => backup.zip[`documents/${path}`]);
        for (const [i, path] of paths.entries()) {
          setStatus(t.files.replace("{n}", String(i + 1)).replace("{total}", String(paths.length)));
          const file = new Blob([backup.zip[`documents/${path}`].slice()], { type: TYPES[path.split(".").pop() ?? ""] });
          const sent = await fetch(`/files?path=${encodeURIComponent(path)}`, { method: "PUT", body: file, headers: { "Content-Type": file.type } });
          const why = sent.ok ? "" : await sent.text();
          if (!sent.ok && why !== "exists") return fail(`${path}: ${why || sent.status}`); // exists: in from an earlier try
        }
        if (next) return router.push(next);
        setDone({ others: backup.people.filter((p) => p.id !== me).map((p) => p.name), missing: named.length - paths.length });
        router.refresh();
      } catch (thrown) {
        fail(thrown instanceof Error ? thrown.message : String(thrown));
      } finally {
        setStatus(null);
      }
    });

  if (done) {
    return (
      <div role="status" className="flex flex-col gap-1.5 text-sm">
        <p className="font-semibold">{t.done}</p>
        {done.others.length > 0 && <p>{t.addAgain.replace("{names}", done.others.join(", "))}</p>}
        {done.missing > 0 && <p>{t.missing.replace("{n}", String(done.missing))}</p>}
      </div>
    );
  }
  const picker = (
    <label className={`${secondaryButtonClass} inline-flex cursor-pointer items-center has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand`}>
      {pending && !status ? t.reading : t.choose}
      <input
        type="file"
        accept=".zip,application/zip"
        disabled={pending || restored}
        onChange={(event) => event.target.files?.[0] && open(event.target.files[0])}
        className="sr-only"
      />
    </label>
  );
  const errors = (
    <>
      {error && (
        <p role="alert" className={errorTextClass}>
          {error}
        </p>
      )}
      {error && detail && <p className="text-xs break-words text-muted">{detail}</p>}
    </>
  );
  const people = picked && (
    <>
      <p className="text-sm">{t.from.replace("{date}", formatDate(locale, picked.data.createdAt.slice(0, 10)))}</p>
      {picked.people.length > 1 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">{t.whoAreYou}</legend>
          {picked.people.map((person) => (
            <label key={person.id} className={choiceClass}>
              <input type="radio" name="restore-me" checked={me === person.id} onChange={() => setMe(person.id)} disabled={pending} className="size-4 accent-brand" />
              {person.name}
            </label>
          ))}
        </fieldset>
      )}
    </>
  );
  const restore = (
    <button type="button" onClick={() => picked && run(picked)} disabled={pending || !picked} className={buttonClass}>
      {status ?? t.start}
    </button>
  );

  if (back !== undefined) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col items-start gap-3">
          {picker}
          {people}
          {errors}
        </div>
        <div className={wizardButtonRowClass}>
          {back}
          {restore}
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-start gap-3">
      {picked ? (
        <>
          {people}
          <div className="flex flex-wrap gap-2">
            {restore}
            <button type="button" onClick={() => setPicked(null)} disabled={pending} className={secondaryButtonClass}>
              {t.cancel}
            </button>
          </div>
        </>
      ) : (
        picker
      )}
      {errors}
    </div>
  );
}
