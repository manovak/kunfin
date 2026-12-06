"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useAppSettings } from "@/components/app-settings";
import { DialogButton, DialogFooter, useCloseDialogNow } from "@/components/dialog";
import { SelectBox } from "@/components/form-parts";
import { BanknoteIcon, CalendarIcon, FileIcon, HomeIcon, IdCardIcon, MailIcon, PhoneIcon, ReceiptIcon, UserIcon } from "@/components/icons";
import type { Messages } from "@/lib/i18n/en";
import { formatDate, formatMoney, plural } from "@/lib/i18n/locale";
import type { PersonData } from "@/lib/person-data";
import { capsLabelClass, iconLineClass, inputClass, labelClass, lineIconClass, rowClass, smallButtonClass, tagClass } from "@/lib/ui";
import { loadPerson } from "./personal-actions";

type T = Messages["settings"]["personal"]["person"];

// One person's data (Settings → Backup & Export → Personal data, administrators): pick a person, see what kunfin holds
// about them (each thing on its own line with its icon, as a contractor's contacts), and Download it as an Excel file
// (a plain GET to the person route; the window closes as it starts).
export function PersonDataButton({ t, href, people }: { t: T; href: string; people: { ids: string; label: string }[] }) {
  return (
    <DialogButton label={t.button} buttonClassName={smallButtonClass} title={t.window} subtitle={t.hint} width="max-w-lg">
      <PersonForm t={t} href={href} people={people} />
    </DialogButton>
  );
}

function PersonForm({ t, href, people }: { t: T; href: string; people: { ids: string; label: string }[] }) {
  const close = useCloseDialogNow();
  const [person, setPerson] = useState<PersonData | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <form action={href} method="get" onSubmit={() => setTimeout(close)} className="flex flex-col gap-5">
      <label className={labelClass}>
        {t.tenant}
        <SelectBox
          name="tenants"
          defaultValue=""
          required
          onChange={(event) => {
            const ids = event.target.value;
            startTransition(async () => setPerson(ids ? await loadPerson(ids) : null));
          }}
          className={inputClass}
        >
          <option value="" disabled>
            {t.pick}
          </option>
          {people.map((p) => (
            <option key={p.ids} value={p.ids}>
              {p.label}
            </option>
          ))}
        </SelectBox>
      </label>
      {pending ? <p className="text-sm text-muted">{t.loading}</p> : person && <Person t={t} person={person} />}
      <DialogFooter pending={pending || !person} save={t.download} cancel={t.cancel} />
    </form>
  );
}

function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className={iconLineClass}>
      <span className={`${lineIconClass} *:size-4`}>{icon}</span>
      <span className="min-w-0 break-words">{children}</span>
    </span>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className={capsLabelClass}>{title}</p>
      {children}
    </div>
  );
}

function Person({ t, person }: { t: T; person: PersonData }) {
  const { locale } = useAppSettings();
  const date = (iso: string) => formatDate(locale, iso);
  // Tenant bills by utility (and property, when there are several), with how many.
  const bills = new Map<string, { utility: string; property: string; count: number }>();
  for (const b of person.bills) {
    const key = `${b.property}|${b.utility}`;
    bills.set(key, { utility: b.utility, property: b.property, count: (bills.get(key)?.count ?? 0) + 1 });
  }
  const properties = new Set(person.leases.map((l) => l.property)).size;
  const row = `${rowClass} flex flex-col gap-1.5 text-sm`;
  return (
    <div className="flex flex-col gap-4">
      <Group title={t.groups.details}>
        <div className={row}>
          <Line icon={<UserIcon />}>
            <span className="text-base font-semibold">{person.name}</span>
          </Line>
          {person.cleared ? (
            <span className="text-muted">{t.cleared.replace("{date}", date(person.cleared))}</span>
          ) : (
            <>
              {person.phone && (
                <Line icon={<PhoneIcon />}>
                  <span className="tabular-nums">{person.phone}</span>
                </Line>
              )}
              {person.email && <Line icon={<MailIcon />}>{person.email}</Line>}
              {person.oib && (
                <Line icon={<IdCardIcon />}>
                  <span className="tabular-nums">{t.oib.replace("{last}", person.oib.slice(-4))}</span>
                </Line>
              )}
            </>
          )}
        </div>
      </Group>
      {person.leases.length > 0 && (
        <Group title={t.groups.leases}>
          {person.leases.map((l) => (
            <div key={`${l.property}-${l.from}`} className={row}>
              <span className="flex items-center justify-between gap-2">
                <Line icon={<HomeIcon />}>
                  <span className="text-base font-semibold">{[l.property, l.city].filter(Boolean).join(", ")}</span>
                </Line>
                {l.current && <span className={`${tagClass} bg-surface`}>{t.current}</span>}
              </span>
              <Line icon={<CalendarIcon />}>
                <span className="tabular-nums">{l.to ? `${date(l.from)} – ${date(l.to)}` : t.from.replace("{date}", date(l.from))}</span>
              </Line>
              {l.rentCents !== null && (
                <Line icon={<BanknoteIcon />}>
                  <span className="tabular-nums">{t.perMonth.replace("{amount}", formatMoney(locale, l.rentCents, l.currency))}</span>
                </Line>
              )}
            </div>
          ))}
        </Group>
      )}
      {bills.size > 0 && (
        <Group title={t.groups.bills}>
          <div className={row}>
            {[...bills.entries()].map(([key, b]) => (
              <Line key={key} icon={<ReceiptIcon />}>
                {b.utility}
                <span className="text-muted">
                  {" · "}
                  {plural(locale, b.count, t.bills)}
                  {properties > 1 && ` · ${b.property}`}
                </span>
              </Line>
            ))}
          </div>
        </Group>
      )}
      {person.documents.length > 0 && (
        <Group title={t.groups.documents}>
          <div className={row}>
            {person.documents.map((d, i) => (
              <Line key={i} icon={<FileIcon />}>
                {d.name}
                <span className="text-muted"> · {d.property}</span>
              </Line>
            ))}
          </div>
        </Group>
      )}
    </div>
  );
}
