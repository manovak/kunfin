"use client";

import { zip, type Zippable } from "fflate";
import { useState, useTransition } from "react";
import { DialogButton, DialogFooter, useCloseDialogNow } from "@/components/dialog";
import { SelectBox } from "@/components/form-parts";
import type { Messages } from "@/lib/i18n/en";
import { inputClass, labelClass, smallButtonClass } from "@/lib/ui";
import { prepareYearDocuments } from "./export-actions";

type T = Messages["settings"]["data"]["export"];
type D = Messages["settings"]["data"]["documents"];
type Choice = { companies: { id: string; name: string }[]; company: string; years: string[]; year: string };

// Export to Excel (Settings → Backup & Export): pick a company and a year, and Download asks the export route for the
// file (a plain GET form, so the browser saves it); the window closes as it starts.
export function ExportButton({ t, href, ...choice }: { t: T; href: string } & Choice) {
  return (
    <DialogButton label={t.button} buttonClassName={smallButtonClass} title={t.window} subtitle={t.hint} width="max-w-md">
      <ExportForm t={t} href={href} {...choice} />
    </DialogButton>
  );
}

function ExportForm({ t, href, ...choice }: { t: T; href: string } & Choice) {
  const close = useCloseDialogNow();
  return (
    <form action={href} method="get" onSubmit={() => setTimeout(close)} className="flex flex-col gap-5">
      <CompanyYear labels={t} {...choice} />
      <DialogFooter pending={false} save={t.download} cancel={t.cancel} />
    </form>
  );
}

// Documents for a year: the same choice; Download gets the year's documents as signed links (export-actions.ts), and
// the browser fetches each and packs them into one ZIP, as the backup does. Closes when every file is in.
export function YearDocumentsButton({ t, labels, ...choice }: { t: D; labels: T } & Choice) {
  return (
    <DialogButton label={t.button} buttonClassName={smallButtonClass} title={t.label} subtitle={t.rule} width="max-w-md">
      <YearDocumentsForm t={t} labels={labels} {...choice} />
    </DialogButton>
  );
}

function YearDocumentsForm({ t, labels, ...choice }: { t: D; labels: T } & Choice) {
  const close = useCloseDialogNow();
  const [status, setStatus] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (form: FormData) =>
    startTransition(async () => {
      const company = String(form.get("company"));
      const year = String(form.get("year"));
      const name = choice.companies.find((c) => c.id === company)?.name ?? "kunfin";
      setMessage(null);
      try {
        setStatus(t.preparing);
        const { files, missing } = await prepareYearDocuments(company, year);
        if (files.length === 0) return setMessage({ text: t.none.replace("{year}", year).replace("{company}", name), failed: false });
        const entries: Zippable = {};
        for (const [i, file] of files.entries()) {
          setStatus(t.working.replace("{n}", String(i + 1)).replace("{total}", String(files.length)));
          const response = await fetch(file.url);
          if (!response.ok) throw new Error(`could not download ${file.entry}`);
          entries[file.entry] = [new Uint8Array(await response.arrayBuffer()), { level: 0 }]; // PDFs and photos are compressed already
        }
        const packed = await new Promise<Uint8Array>((resolve, reject) => zip(entries, (error, data) => (error ? reject(error) : resolve(data))));
        const url = URL.createObjectURL(new Blob([packed.slice()], { type: "application/zip" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = `kunfin ${name} ${year} ${t.fileName}.zip`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        if (missing > 0) setMessage({ text: t.missing.replace("{n}", String(missing)), failed: true });
        else close();
      } catch {
        setMessage({ text: t.failed, failed: true });
      } finally {
        setStatus(null);
      }
    });

  return (
    <form action={run} className="flex flex-col gap-5">
      <CompanyYear labels={labels} {...choice} />
      {message && !message.failed && (
        <p role="status" className="text-sm text-muted">
          {message.text}
        </p>
      )}
      <DialogFooter failed={message?.failed ? message.text : undefined} pending={pending} save={status ?? t.download} cancel={labels.cancel} />
    </form>
  );
}

function CompanyYear({ labels, companies, company, years, year }: { labels: T } & Choice) {
  return (
    <>
      <label className={labelClass}>
        {labels.company}
        <SelectBox name="company" defaultValue={company} className={inputClass}>
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectBox>
      </label>
      <label className={labelClass}>
        {labels.year}
        <SelectBox name="year" defaultValue={year} className={inputClass}>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </SelectBox>
      </label>
    </>
  );
}
