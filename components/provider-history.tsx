"use client";

import { useActionState, useId } from "react";
import { addProvider, correctProvider, removeProvider, type ProviderFormState, type ProviderOwner } from "@/app/(app)/properties/[id]/provider-actions";
import { useAppSettings } from "@/components/app-settings";
import { CompanyPicker } from "@/components/company-picker";
import { DateField } from "@/components/date-field";
import { DialogButton, DialogFooter, useCloseWhenDone } from "@/components/dialog";
import { Field, MonthPicker } from "@/components/form-parts";
import type { CompanyPick } from "@/lib/companies";
import type { Messages } from "@/lib/i18n/en";
import { monthNames, todayIso } from "@/lib/i18n/locale";
import { rowClass, rowEditClass, smallButtonClass } from "@/lib/ui";

type T = Messages["providers"];
type Action = (state: ProviderFormState, formData: FormData) => Promise<ProviderFormState>;
// One period: its company (or "Not set"), when ("Jan 2020 – Mar 2026", "from Apr 2026"), its fields for a correction,
// and whether it is the first (it can't be removed).
export type ProviderRow = { id: string; name: string; when: string; initial: Record<string, string>; first: boolean };

// The Provider section of a utility's or fixed cost's Edit (title: "Provider", or "Paid to" on a fixed cost), built like
// Amounts (bills/forms.tsx AmountHistory): "New provider from…" (the month, the company and the customer number; the
// first one, while there is none, without a month: it covers the time before too) and the periods, newest first, each a
// row that opens over the Edit to correct its company or customer number, or to remove one added by mistake (not the
// first). Each dialog saves at once. months: the months a new one can start in (lib/providers.ts providerMonths);
// subtitle: the utility's or cost's name, under each dialog's title.
export function ProviderHistory({ t, title, subtitle, propertyId, owner, rows, months, companies }: {
  t: T;
  title: string;
  subtitle: string;
  propertyId: string;
  owner: ProviderOwner;
  rows: ProviderRow[];
  months: string[];
  companies: CompanyPick;
}) {
  const { common } = useAppSettings();
  const first = rows.length === 0;
  const today = todayIso();
  return (
    <section className="flex flex-col gap-3 border-t border-rule pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">{title}</h3>
        {(first || months.length > 0) && (
          <DialogButton label={first ? t.addFirst : t.add} buttonClassName={smallButtonClass} title={t.addTitle} subtitle={subtitle} width="max-w-2xl">
            <ProviderForm
              t={t}
              action={addProvider.bind(null, propertyId, owner)}
              initial={{ validFrom: months.find((month) => month > today) ?? months.at(-1) ?? "" }}
              months={first ? null : months}
              companies={companies}
              hint={first ? t.firstHint : t.monthHint}
            />
          </DialogButton>
        )}
      </div>
      {first && <p className="text-sm text-muted">{t.none}</p>}
      <ul className="flex flex-col gap-2">
        {[...rows].reverse().map((row) => (
          <li key={row.id}>
            <DialogButton
              label={
                <>
                  <span className="min-w-0 font-semibold break-words">{row.name}</span>
                  <span className="flex shrink-0 items-center gap-3">
                    <span className="text-sm text-muted tabular-nums">{row.when}</span>
                    <span aria-hidden="true" className={rowEditClass}>
                      {common.edit}
                    </span>
                  </span>
                </>
              }
              ariaLabel={`${t.correct}: ${row.name}, ${row.when}`}
              buttonClassName={`${rowClass} press flex min-h-11 w-full items-center justify-between gap-3 text-left hover:bg-line`}
              title={t.correct}
              subtitle={`${subtitle} · ${row.when}`}
              width="max-w-2xl"
              remove={row.first ? undefined : { action: removeProvider.bind(null, propertyId, row.id), question: t.removeConfirm, label: t.remove }}
            >
              <ProviderForm t={t} action={correctProvider.bind(null, propertyId, row.id)} initial={row.initial} months={null} companies={companies} hint={t.correctHint} />
            </DialogButton>
          </li>
        ))}
      </ul>
    </section>
  );
}

// A period's company and customer number; for a new one after the first, also the month it starts (months).
function ProviderForm({ t, action, initial, months, companies, hint }: {
  t: T;
  action: Action;
  initial: Record<string, string>;
  months: string[] | null;
  companies: CompanyPick;
  hint: string;
}) {
  const [state, formAction, pending] = useActionState(action, { values: initial });
  useCloseWhenDone(state);
  const { locale, common } = useAppSettings();
  const id = useId(); // several of these dialogs can be on one page
  const message = (key: string) => {
    const error = state.errors?.[key];
    return error && t.errors[error];
  };
  const value = (key: string) => state.values?.[key] ?? "";
  return (
    <form noValidate action={formAction} className="flex flex-col gap-4">
      {months && (
        <MonthPicker
          name="validFrom"
          legend={t.validFrom}
          months={months}
          picked={value("validFrom")}
          monthNames={monthNames(locale)}
          labels={common}
          error={message("validFrom")}
          hintId={`${id}-hint`}
        />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <CompanyPicker
          id={`${id}-companyId`}
          name="companyId"
          label={t.company}
          companies={companies}
          emptyLabel={t.noCompany}
          picked={value("companyId")}
          error={message("companyId")}
        />
        <Field
          id={`${id}-customerNumber`}
          name="customerNumber"
          label={t.customerNumber}
          hint={t.customerNumberHint}
          maxLength={100}
          defaultValue={value("customerNumber")}
          error={message("customerNumber")}
        />
      </div>
      <p id={`${id}-hint`} className="text-xs font-normal text-muted">
        {hint}
      </p>
      {/* Its contract, both optional: the reminder comes the notice period before the end. */}
      <div className="grid gap-4 sm:grid-cols-2">
        <DateField id={`${id}-contractEndsOn`} name="contractEndsOn" label={t.contractEndsOn} defaultValue={value("contractEndsOn")} error={message("contractEndsOn")} />
        <Field
          id={`${id}-noticeDays`}
          name="noticeDays"
          label={t.noticeDays}
          inputMode="numeric"
          maxLength={3}
          defaultValue={value("noticeDays")}
          error={message("noticeDays")}
        />
      </div>
      <p className="text-xs font-normal text-muted">{t.contractHint}</p>
      <DialogFooter failed={state.failed ? t.saveFailed : undefined} pending={pending} save={t.save} cancel={t.cancel} />
    </form>
  );
}
