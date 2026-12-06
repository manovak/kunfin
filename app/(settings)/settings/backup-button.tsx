"use client";

import { strToU8, zip, type Zippable } from "fflate";
import { useState, useTransition } from "react";
import { errorTextClass, smallButtonClass } from "@/lib/ui";
import { prepareBackup, recordBackup } from "./backup-actions";

// Download backup: the browser fetches each document from storage itself, packs everything into one ZIP
// (data.sql, data.json, README.txt, documents/…) and saves it. Nothing is kept on the server but who made it and when.
export function BackupButton({ labels }: { labels: { download: string; working: string; failed: string } }) {
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  const run = () =>
    startTransition(async () => {
      setFailed(false);
      try {
        const backup = await prepareBackup();
        const entries: Zippable = {
          "README.txt": strToU8(backup.readme),
          "data.sql": strToU8(backup.sql),
          "data.json": strToU8(backup.json),
        };
        for (const file of backup.files) {
          const response = await fetch(file.url);
          if (!response.ok) throw new Error(`could not download ${file.path}`);
          entries[`documents/${file.path}`] = [new Uint8Array(await response.arrayBuffer()), { level: 0 }]; // PDFs and photos are compressed already
        }
        const packed = await new Promise<Uint8Array>((resolve, reject) => zip(entries, (error, data) => (error ? reject(error) : resolve(data))));
        const url = URL.createObjectURL(new Blob([packed.slice()], { type: "application/zip" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = `kunfin-backup-${backup.createdAt.slice(0, 10)}.zip`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        // The ZIP is saved by now; if noting it fails, only Last backup stays behind, so the download isn't called failed.
        await recordBackup().catch(() => undefined);
      } catch {
        setFailed(true);
      }
    });

  return (
    <div className="flex flex-col items-end gap-1.5">
      <button type="button" onClick={run} disabled={pending} className={smallButtonClass}>
        {pending ? labels.working : labels.download}
      </button>
      {failed && (
        <p role="alert" className={errorTextClass}>
          {labels.failed}
        </p>
      )}
    </div>
  );
}
