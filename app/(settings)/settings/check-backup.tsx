"use client";

import { strFromU8, unzip, type Unzipped } from "fflate";
import { useState, useTransition } from "react";
import { useAppSettings } from "@/components/app-settings";
import { DialogButton } from "@/components/dialog";
import { CheckIcon } from "@/components/icons";
import type { Messages } from "@/lib/i18n/en";
import { formatDate, formatSize } from "@/lib/i18n/locale";
import { CHECK_COUNTS, checkBackup, parseBackupData, type BackupCheck, type CheckCounts } from "@/lib/restore";
import { resultClass, rowClass, secondaryButtonClass, smallButtonClass } from "@/lib/ui";
import { countsNow } from "./backup-actions";

type T = Messages["settings"]["backup"]["check"];
type Outcome = { name: string; size: number } & ({ error: "notZip" | "notBackup" } | { check: BackupCheck; now: CheckCounts | null });
const KEYS = Object.keys(CHECK_COUNTS) as (keyof CheckCounts)[];

// Check a backup (Settings → Backup & Export): a ZIP picked in a window is opened here in the browser and read the way a
// restore reads it, then counted: whole, whole but missing files, or not usable. Nothing is restored or uploaded, so it
// works on a copy that has data too. "Changed since" compares its counts with kunfin's now.
export function CheckBackupButton({ t }: { t: T }) {
  return (
    <DialogButton label={t.button} buttonClassName={smallButtonClass} title={t.label} subtitle={t.hint} width="max-w-lg">
      <CheckBackup t={t} />
    </DialogButton>
  );
}

function CheckBackup({ t }: { t: T }) {
  const { locale } = useAppSettings();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [pending, startTransition] = useTransition();

  const check = (file: File) =>
    startTransition(async () => {
      const about = { name: file.name, size: file.size };
      let zip: Unzipped;
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        zip = await new Promise<Unzipped>((resolve, reject) => unzip(bytes, (failure, entries) => (failure ? reject(failure) : resolve(entries))));
      } catch {
        return setOutcome({ ...about, error: "notZip" });
      }
      const data = zip["data.json"] ? parseBackupData(strFromU8(zip["data.json"])) : null;
      if (!data) return setOutcome({ ...about, error: "notBackup" });
      // Without today's counts only the "changed since" line is left out.
      const now = await countsNow().catch(() => null);
      setOutcome({ ...about, check: checkBackup(data, (entry) => entry in zip), now });
    });

  return (
    <div className="flex flex-col gap-4">
      {outcome && (
        <div className="flex flex-col gap-2">
          {"error" in outcome ? (
            <p role="status" className={resultClass("bad")}>
              {t[outcome.error]}
            </p>
          ) : (
            <Result t={t} check={outcome.check} now={outcome.now} date={formatDate(locale, outcome.check.createdAt.slice(0, 10))} />
          )}
          <p className="text-sm break-all text-muted">
            {outcome.name} · {formatSize(locale, outcome.size)}
          </p>
        </div>
      )}
      <label className={`${secondaryButtonClass} inline-flex cursor-pointer items-center self-start has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand`}>
        {pending ? t.checking : outcome ? t.another : t.choose}
        <input
          type="file"
          accept=".zip,application/zip"
          disabled={pending}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = ""; // the same file can be checked again
            if (file) check(file);
          }}
          className="sr-only"
        />
      </label>
    </div>
  );
}

function Result({ t, check, now, date }: { t: T; check: BackupCheck; now: CheckCounts | null; date: string }) {
  const changes = now
    ? KEYS.filter((key) => now[key] !== check.counts[key])
        .map((key) => `${t.counts[key]} ${check.counts[key]} → ${now[key]}`)
        .join(" · ")
    : "";
  const ok = (text: string) => (
    <li className={`${rowClass} flex items-start gap-2 text-sm`}>
      <span className="shrink-0 text-good">
        <CheckIcon />
      </span>
      {text}
    </li>
  );
  return (
    <>
      <p className="font-semibold">{t.from.replace("{date}", date)}</p>
      <p role="status" className={resultClass(check.missing > 0 ? "note" : "good")}>
        {check.missing > 0 ? t.missing.replace("{missing}", String(check.missing)).replace("{files}", String(check.files)) : t.whole}
      </p>
      <ul className="flex flex-col gap-1.5">
        {ok(t.dataReads)}
        <li className={`${rowClass} text-sm tabular-nums`}>{KEYS.map((key) => `${t.counts[key]} ${check.counts[key]}`).join(" · ")}</li>
        {check.missing === 0 && ok(t.allFiles.replace("{n}", String(check.files)))}
      </ul>
      {changes && <p className="text-sm text-muted">{t.changed.replace("{changes}", changes)}</p>}
    </>
  );
}
