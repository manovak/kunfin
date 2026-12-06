"use client";

import { createClient } from "@supabase/supabase-js";
import { strFromU8, unzip, type Unzipped } from "fflate";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useAppSettings } from "@/components/app-settings";
import type { Messages } from "@/lib/i18n/en";
import { formatDate } from "@/lib/i18n/locale";
import { backupFiles, parseBackupData, type BackupData } from "@/lib/restore";
import { supabaseEnv } from "@/lib/supabase/env";
import { buttonClass, choiceClass, errorTextClass, secondaryButtonClass } from "@/lib/ui";
import { prepareRestoreFiles, restoreBackup } from "./restore-actions";

type T = Messages["settings"]["backup"]["restore"];
type Picked = { data: BackupData; text: string; zip: Unzipped; people: { id: string; name: string; admin: boolean }[] };

// Server actions take at most 1 MB (Next's default); a backup's data without its files is usually a few dozen KB.
// shortcut: a bigger one is refused with a message pointing to README.txt; raise serverActions.bodySizeLimit if a real one ever is.
const MAX_DATA = 900_000;
const TYPES: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", png: "image/png" };
const BATCH = 50; // upload addresses asked for at a time (prepareRestoreFiles takes no more)

// Restore from a backup, on a new, empty copy: pick the ZIP (opened here in the browser), say which person in it you
// are, then every file goes straight to storage (as uploads do) and all the data goes in in one step. A failed try
// leaves the data as it was, so it can simply be tried again.
export function RestoreButton({ t }: { t: T }) {
  const { locale } = useAppSettings();
  const router = useRouter();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null); // what refused it (the database, storage), small under the error
  const [done, setDone] = useState<{ others: string[]; missing: number } | null>(null);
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
        const named = backupFiles(backup.data.tables);
        const paths = named.filter((path) => backup.zip[`documents/${path}`]);
        const { url, key } = supabaseEnv();
        const storage = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).storage;
        for (let start = 0; start < paths.length; start += BATCH) {
          const prepared = await prepareRestoreFiles(paths.slice(start, start + BATCH));
          if (!prepared.ok) return fail("detail" in prepared ? prepared.detail : null);
          for (const [i, { path, token }] of prepared.tickets.entries()) {
            setStatus(t.files.replace("{n}", String(start + i + 1)).replace("{total}", String(paths.length)));
            if (!token) continue; // already there from an earlier try
            const file = new Blob([backup.zip[`documents/${path}`].slice()], { type: TYPES[path.split(".").pop() ?? ""] });
            const sent = await storage.from("documents").uploadToSignedUrl(path, token, file, { contentType: file.type });
            if (sent.error && !/exist|duplicate/i.test(sent.error.message)) return fail(`${path}: ${sent.error.message}`);
          }
        }
        setStatus(t.data);
        const result = await restoreBackup(backup.text, me);
        if (!result.ok) {
          setDetail(result.detail ?? null);
          return setError(t[result.error]);
        }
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
  return (
    <div className="flex flex-col items-start gap-3">
      {picked ? (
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
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => run(picked)} disabled={pending} className={buttonClass}>
              {status ?? t.start}
            </button>
            <button type="button" onClick={() => setPicked(null)} disabled={pending} className={secondaryButtonClass}>
              {t.cancel}
            </button>
          </div>
        </>
      ) : (
        <label className={`${secondaryButtonClass} inline-flex cursor-pointer items-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand`}>
          {pending ? t.reading : t.choose}
          <input
            type="file"
            accept=".zip,application/zip"
            disabled={pending}
            onChange={(event) => event.target.files?.[0] && open(event.target.files[0])}
            className="sr-only"
          />
        </label>
      )}
      {error && (
        <p role="alert" className={errorTextClass}>
          {error}
        </p>
      )}
      {error && detail && <p className="text-xs break-words text-muted">{detail}</p>}
    </div>
  );
}
