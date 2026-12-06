"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import { ImageField } from "@/app/(app)/properties/photo-field";
import { CompanyTile } from "@/components/company-tile";
import { DialogButton, DialogFooter, useCloseWhenDone } from "@/components/dialog";
import { Field, SelectBox } from "@/components/form-parts";
import type { Messages } from "@/lib/i18n/en";
import { inputClass, labelClass, rowClass, smallButtonClass } from "@/lib/ui";
import { NAME_MAX } from "@/lib/validate";
import { prepareLogoUpload, saveCompany, type CompanyEditState } from "../actions";
import { CheckIcon } from "@/components/icons";

const LOGO_SIDE = 512; // px; shown at 36 to 44 px, still sharp on any screen
const noSubscribe = () => () => {};
const shown = (zone: string) => zone.replaceAll("_", " ");

type Texts = { c: Messages["settings"]["companyList"]; logo: Messages["manage"]["organization"]["logo"]; zone: Messages["settings"]["timeZone"]; cancel: string };
// name: the saved one ("" while the ORG_NAME setting shows); shown: the name as kunfin shows it; logo: its address, or
// null; color: its colour class; address: its web address, built from the address kunfin is on now (so it follows a
// move to another domain).
export type EditableCompany = { id: string; name: string; shown: string; logo: string | null; color: string; timeZone: string; address: string };

// What an administrator's Edit offers at the foot: Remove (no properties) or Archive (with properties), each asking
// first; or, for the only active company, why neither.
export type Removal = { verb: "remove" | "archive"; label: string; question: string; action: (formData: FormData) => void | Promise<void> } | { note: string };

// A company's Edit (Settings → Companies): its name, its logo (with how both show in the menu and the rail as you
// change them), its time zone and its web address to copy. zones: the server's list of time zones.
export function CompanyDialog({ t, company, zones, removal }: { t: Texts; company: EditableCompany; zones: string[]; removal?: Removal }) {
  return (
    <DialogButton
      label={t.c.edit}
      ariaLabel={t.c.editLabel.replace("{name}", company.shown)}
      buttonClassName={smallButtonClass}
      title={t.c.editTitle.replace("{name}", company.shown)}
      subtitle={t.c.editHint}
      width="max-w-lg"
      remove={removal && "verb" in removal ? removal : undefined}
    >
      <CompanyForm t={t} company={company} zones={zones} note={removal && "note" in removal ? removal.note : undefined} />
    </DialogButton>
  );
}

function CompanyForm({ t, company, zones, note }: { t: Texts; company: EditableCompany; zones: string[]; note?: string }) {
  const [state, action, pending] = useActionState<CompanyEditState, FormData>(saveCompany.bind(null, company.id), {});
  useCloseWhenDone(state);
  const [name, setName] = useState(state.name ?? (company.name || company.shown));
  const [logo, setLogo] = useState(company.logo);
  const [zone, setZone] = useState(company.timeZone);
  const [copied, setCopied] = useState(false);
  // The device's own zone, known only in the browser (null while the page is made on the server).
  const device = useSyncExternalStore(noSubscribe, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => null);
  const shownName = name.trim() || company.shown;
  const fieldError = state.error && t.c.errors[state.error];
  return (
    <form noValidate action={action} className="flex flex-col gap-5">
      <Field
        id={`company-name-${company.id}`}
        name="name"
        label={t.c.name}
        required
        maxLength={NAME_MAX}
        value={name}
        onChange={(event) => setName(event.target.value)}
        autoComplete="organization"
        error={fieldError}
      />
      <ImageField
        name="logo"
        current={company.logo}
        maxSide={LOGO_SIDE}
        keepPng
        prepare={prepareLogoUpload}
        t={t.logo}
        placeholder={<CompanyTile name={shownName} logo={null} color={company.color} className="size-full text-2xl" />}
        frame="size-20"
        fit="object-contain p-2"
        onPicked={setLogo}
        onRemoved={() => setLogo(null)}
      />
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t.c.preview}</span>
        <div className={`flex flex-wrap items-center gap-x-6 gap-y-3 ${rowClass}`}>
          <span className="flex min-w-0 items-center gap-2.5">
            <CompanyTile name={shownName} logo={logo} color={company.color} className="size-9 rounded-xl text-xs" />
            <span className="min-w-0 truncate text-lg leading-tight font-semibold">{shownName}</span>
            <span className="text-xs text-muted">{t.c.previewMenu}</span>
          </span>
          <span className="flex items-center gap-3">
            <CompanyTile name={shownName} logo={logo} color={company.color} className="size-11 rounded-2xl text-sm ring-2 ring-brand ring-offset-2 ring-offset-surface-2" />
            <span className="text-xs text-muted">{t.c.previewRail}</span>
          </span>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <label className={labelClass}>
          {t.zone.title}
          <SelectBox name="timeZone" value={zone} onChange={(event) => setZone(event.target.value)} className={inputClass}>
            {zones.map((z) => (
              <option key={z} value={z}>
                {shown(z)}
              </option>
            ))}
          </SelectBox>
          <span className="text-xs font-normal text-muted">{t.zone.hint}</span>
        </label>
        {device && device !== zone && zones.includes(device) && (
          <button type="button" onClick={() => setZone(device)} className={smallButtonClass}>
            {t.zone.useDevice.replace("{zone}", shown(device))}
          </button>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t.c.address}</span>
        <span className={`flex items-center justify-between gap-3 ${rowClass}`}>
          <span className="min-w-0 break-all">{company.address.replace(/^https?:\/\//, "")}</span>
          <button type="button" onClick={() => navigator.clipboard.writeText(company.address).then(() => setCopied(true))} className={`${smallButtonClass} inline-flex items-center gap-1.5`}>
            {copied ? (
              <>
                <CheckIcon />
                {t.c.copied}
              </>
            ) : (
              t.c.copy
            )}
          </button>
        </span>
        <span className="text-xs text-muted">{t.c.addressHint}</span>
      </div>
      {note && <p className="text-sm text-muted">{note}</p>}
      <DialogFooter failed={state.failed ? t.c.editFailed : undefined} pending={pending} save={t.c.saveEdit} cancel={t.cancel} />
    </form>
  );
}
