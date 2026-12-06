"use client";

import { useActionState, useState, type ReactNode } from "react";
import { DateField } from "@/components/date-field";
import { DialogButton, DialogFooter, useCloseWhenDone } from "@/components/dialog";
import { DocumentsSection, useDocumentChanges, type SectionDocument } from "@/components/documents-section";
import { DayPicker, Field } from "@/components/form-parts";
import { useCurrencySymbol, usePropertyCurrency } from "@/components/property-currency";
import { useAppSettings } from "@/components/app-settings";
import type { Messages } from "@/lib/i18n/en";
import { formatDate, formatMoney } from "@/lib/i18n/locale";
import { choiceClass, errorTextClass } from "@/lib/ui";
import { parseCents } from "@/lib/validate";
import { LoanFields } from "../../loan-fields";
import type { HousingFormState, LoanFormState } from "./actions";

type T = Messages["housing"];
type Action = (state: HousingFormState, formData: FormData) => Promise<HousingFormState>;
type FileLabels = Parameters<typeof useDocumentChanges>[1];

// The documents that weren't added (the agreement or loan itself was saved).
function Refused({ why }: { why?: string[] }) {
  if (!why) return null;
  return (
    <div role="alert" className="flex flex-col gap-1">
      {why.map((line) => (
        <p key={line} className={errorTextClass}>
          {line}
        </p>
      ))}
    </div>
  );
}

// The rental agreement in a dialog over the tab, like a lease on Lease & rent: Add (from the empty card) or its one
// Edit. The rent due day as days to pick; a new agreement's monthly rent (withRent; an Edit changes rents in its Rent
// section, rents, unless its first rent failed to save); deposit; then its Documents (saved as Rental agreement once the
// agreement is, marked with extraId for a rented extra's). footerStart: End agreement… at the bottom left of its Edit.
export function HomeLeaseDialog({ label, ariaLabel, buttonClassName, t, files, propertyId, extraId, subtitle, action, initial, editing, withRent, rents, documents, footerStart }: {
  label: ReactNode;
  ariaLabel?: string;
  buttonClassName: string;
  t: T;
  files: FileLabels;
  propertyId: string;
  extraId?: string;
  subtitle?: string;
  action: Action;
  initial: Record<string, string>;
  editing: boolean;
  withRent: boolean;
  rents?: ReactNode;
  documents: SectionDocument[];
  footerStart?: ReactNode;
}) {
  return (
    <DialogButton label={label} ariaLabel={ariaLabel} buttonClassName={buttonClassName} title={editing ? t.editTitle : t.newTitle} subtitle={subtitle} width="max-w-3xl" footerStart={footerStart}>
      <HomeLeaseForm t={t} files={files} propertyId={propertyId} extraId={extraId} action={action} initial={initial} withRent={withRent} rents={rents} documents={documents} />
    </DialogButton>
  );
}

function HomeLeaseForm({ t, files, propertyId, extraId, action, initial, withRent, rents, documents }: {
  t: T;
  files: FileLabels;
  propertyId: string;
  extraId?: string;
  action: Action;
  initial: Record<string, string>;
  withRent: boolean;
  rents?: ReactNode;
  documents: SectionDocument[];
}) {
  const symbol = useCurrencySymbol();
  const docs = useDocumentChanges(propertyId, files);
  const save: Action = async (state, formData) => {
    const result = await action(state, formData);
    if (!result.done) return result;
    const refused = await docs.apply({ category: "home_lease", extraId });
    return refused.length === 0 ? result : { ...result, done: false, refused };
  };
  const [state, formAction, pending] = useActionState(save, { values: initial });
  useCloseWhenDone(state);
  const message = (key: string) => {
    const error = state.errors?.[key];
    return error && t.errors[error];
  };
  const value = (key: string) => state.values?.[key] ?? "";
  return (
    <form noValidate action={formAction} className="flex flex-col gap-4">
      <Field id="home-landlord" name="landlord" label={t.fields.landlord} required maxLength={200} defaultValue={value("landlord")} error={message("landlord")} />
      <div className="grid gap-4 md:grid-cols-3">
        <DateField id="home-startDate" name="startDate" label={t.fields.startDate} required defaultValue={value("startDate")} error={message("startDate")} />
        <DateField id="home-endDate" name="endDate" label={t.fields.endDate} defaultValue={value("endDate")} hint={t.endHint} error={message("endDate")} />
        <Field id="home-noticeMonths" name="noticeMonths" label={t.fields.noticeMonths} inputMode="numeric" defaultValue={value("noticeMonths")} error={message("noticeMonths")} />
      </div>
      <DayPicker name="dueDay" legend={t.dueLegend} picked={value("dueDay")} hint={t.dueHint} lastLabel={t.lastDayOfMonth} error={message("dueDay")} />
      {withRent && (
        <div className="grid gap-4 md:grid-cols-2">
          <Field id="home-rent" name="rent" label={`${t.fields.rent} (${symbol})`} inputMode="decimal" required defaultValue={value("rent")} error={message("rent")} />
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Field id="home-deposit" name="deposit" label={`${t.fields.deposit} (${symbol})`} inputMode="decimal" defaultValue={value("deposit")} error={message("deposit")} />
        <DateField id="home-depositPaidOn" name="depositPaidOn" label={t.fields.depositPaidOn} defaultValue={value("depositPaidOn")} error={message("depositPaidOn")} />
      </div>
      {rents}
      <DocumentsSection labels={files} documents={documents} changes={docs} />
      <Refused why={state.refused} />
      <DialogFooter failed={state.failed ? t.saveFailed : undefined} pending={pending} save={t.save} cancel={t.cancel} />
    </form>
  );
}

// End agreement… (bottom left of the agreement's Edit), with its two ways out: We moved out (the last day, and the
// deposit back when there is one), or It was added by mistake (Cancel agreement: kept, but counts nothing).
export function EndAgreementDialog({ t, subtitle, buttonClassName, moveOut, cancel, depositCents, initial }: {
  t: T;
  subtitle: string;
  buttonClassName: string;
  moveOut: Action;
  cancel: (state: HousingFormState) => Promise<HousingFormState>;
  depositCents: number | null;
  initial: Record<string, string>;
}) {
  return (
    <DialogButton label={t.endAgreement} buttonClassName={buttonClassName} title={t.endTitle} subtitle={subtitle} width="max-w-lg">
      <EndAgreementForms t={t} moveOut={moveOut} cancel={cancel} depositCents={depositCents} initial={initial} />
    </DialogButton>
  );
}

function EndAgreementForms({ t, moveOut, cancel, depositCents, initial }: {
  t: T;
  moveOut: Action;
  cancel: (state: HousingFormState) => Promise<HousingFormState>;
  depositCents: number | null;
  initial: Record<string, string>;
}) {
  const [why, setWhy] = useState<"movedOut" | "byMistake">("movedOut");
  return (
    <div className="flex flex-col gap-5">
      <div role="radiogroup" aria-label={t.endTitle} className="grid gap-3 sm:grid-cols-2">
        {(["movedOut", "byMistake"] as const).map((choice) => (
          <label key={choice} className={choiceClass}>
            <input type="radio" name="endWhy" checked={why === choice} onChange={() => setWhy(choice)} className="size-4 accent-brand" />
            {t[choice]}
          </label>
        ))}
      </div>
      {why === "movedOut" ? <MoveOutForm t={t} action={moveOut} depositCents={depositCents} initial={initial} /> : <CancelHomeLeaseForm t={t} action={cancel} />}
    </div>
  );
}

// For one added by mistake (any time): it is kept but counts nothing, and a new one can be added.
function CancelHomeLeaseForm({ t, action }: { t: T; action: (state: HousingFormState) => Promise<HousingFormState> }) {
  const [state, formAction, pending] = useActionState(action, {});
  useCloseWhenDone(state);
  return (
    <form action={formAction} className="flex flex-col gap-5">
      <p>{t.cancelBody}</p>
      <DialogFooter failed={state.failed ? t.saveFailed : undefined} pending={pending} save={t.cancelAgreement} cancel={t.keepIt} danger />
    </form>
  );
}

// Moved out: the last day, and what came back of the deposit and when (empty: later, in this same dialog), with the
// part kept back worked out as you type (it counts as a cost on the day it came back). No deposit, nothing to return.
function MoveOutForm({ t, action, depositCents, initial }: { t: T; action: Action; depositCents: number | null; initial: Record<string, string> }) {
  const { locale } = useAppSettings();
  const currency = usePropertyCurrency();
  const symbol = useCurrencySymbol();
  const [state, formAction, pending] = useActionState(action, { values: initial });
  const [returned, setReturned] = useState(initial.returned ?? "");
  const [on, setOn] = useState<string | null>(initial.returnedOn || null);
  useCloseWhenDone(state);
  const message = (key: string) => {
    const error = state.errors?.[key];
    return error && t.errors[error];
  };
  const value = (key: string) => state.values?.[key] ?? "";
  const cents = parseCents(returned);
  const kept = depositCents !== null && typeof cents === "number" && cents <= depositCents && on ? depositCents - cents : null;
  return (
    <form noValidate action={formAction} className="flex flex-col gap-4">
      <DateField id="move-out-endDate" name="endDate" label={t.fields.lastDay} required defaultValue={value("endDate")} error={message("endDate")} />
      {depositCents !== null && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            id="move-out-returned"
            name="returned"
            label={`${t.fields.returned} (${symbol})`}
            inputMode="decimal"
            defaultValue={value("returned")}
            onChange={(event) => setReturned(event.target.value)}
            error={message("returned")}
          />
          <DateField id="move-out-returnedOn" name="returnedOn" label={t.fields.returnedOn} defaultValue={value("returnedOn")} onValue={setOn} error={message("returnedOn")} />
        </div>
      )}
      {depositCents !== null && (
        <p className="text-sm text-muted">
          {kept !== null && on
            ? t.keptOn.replace("{amount}", formatMoney(locale, kept, currency)).replace("{date}", formatDate(locale, on))
            : t.moveOutHint}
        </p>
      )}
      <DialogFooter failed={state.failed ? t.saveFailed : undefined} pending={pending} save={t.save} cancel={t.cancel} />
    </form>
  );
}

// Edit loan on Housing: the loan's figures (the same fields as in the property's details) and its Documents (saved as
// Loan once the loan is). tp: the property form's texts, for the fields.
export function LoanDialog({ label, buttonClassName, t, tp, files, propertyId, action, initial, documents }: {
  label: ReactNode;
  buttonClassName: string;
  t: T;
  tp: Messages["property"];
  files: FileLabels;
  propertyId: string;
  action: (state: LoanFormState, formData: FormData) => Promise<LoanFormState>;
  initial: Record<string, string>;
  documents: SectionDocument[];
}) {
  return (
    <DialogButton label={label} buttonClassName={buttonClassName} title={t.editLoanTitle} width="max-w-3xl">
      <LoanForm t={t} tp={tp} files={files} propertyId={propertyId} action={action} initial={initial} documents={documents} />
    </DialogButton>
  );
}

function LoanForm({ t, tp, files, propertyId, action, initial, documents }: {
  t: T;
  tp: Messages["property"];
  files: FileLabels;
  propertyId: string;
  action: (state: LoanFormState, formData: FormData) => Promise<LoanFormState>;
  initial: Record<string, string>;
  documents: SectionDocument[];
}) {
  const symbol = useCurrencySymbol();
  const docs = useDocumentChanges(propertyId, files);
  const save = async (state: LoanFormState, formData: FormData): Promise<LoanFormState> => {
    const result = await action(state, formData);
    if (!result.done) return result;
    const refused = await docs.apply({ category: "loan" });
    return refused.length === 0 ? result : { ...result, done: false, refused };
  };
  const [state, formAction, pending] = useActionState(save, { values: initial });
  useCloseWhenDone(state);
  return (
    <form noValidate action={formAction} className="flex flex-col gap-4">
      <p className="text-xs font-normal text-muted">{tp.loanHint}</p>
      <LoanFields
        id="housing-loan"
        t={tp}
        symbol={symbol}
        value={(name) => state.values?.[name] ?? ""}
        error={(name) => {
          const error = state.errors?.[name];
          return error && tp.errors[error];
        }}
      />
      <DocumentsSection labels={files} documents={documents} changes={docs} />
      <Refused why={state.refused} />
      <DialogFooter failed={state.failed ? t.saveFailed : undefined} pending={pending} save={t.save} cancel={t.cancel} />
    </form>
  );
}
