"use client";

import { useActionState, useId, useRef, useState, type ReactNode } from "react";
import { useAppSettings } from "@/components/app-settings";
import { useCurrencySymbol } from "@/components/property-currency";
import { DateField } from "@/components/date-field";
import { DialogButton, DialogFooter, useCloseWhenDone } from "@/components/dialog";
import { DocumentsSection, useDocumentChanges, type SectionDocument } from "@/components/documents-section";
import { CompanyPicker } from "@/components/company-picker";
import { ExtraSelect, type ExtraChoices } from "@/components/extra-parts";
import { Choices, Field, MonthPicker } from "@/components/form-parts";
import type { CompanyPick } from "@/lib/companies";
import type { Messages } from "@/lib/i18n/en";
import { monthNames } from "@/lib/i18n/locale";
import { errorTextClass, rowClass, rowEditClass, smallButtonClass } from "@/lib/ui";
import { FREQUENCIES, OWNER_COST_KINDS } from "@/lib/validate";
import { addExpense, addFixedCost, removeExpense, removeFixedCost, updateExpense, updateFixedCost, type CostFormState } from "./actions";

type T = Messages["costs"];
type Action = (state: CostFormState, formData: FormData) => Promise<CostFormState>;
// refused: files that weren't added, with why (the cost itself was saved).
type FilesState = CostFormState & { refused?: string[] };

// Why some files weren't added (the item itself was saved), above the dialog's buttons.
function Refused({ refused }: { refused?: string[] }) {
  return (
    refused && (
      <div role="alert" className="flex flex-col gap-1">
        {refused.map((why) => (
          <p key={why} className={errorTextClass}>
            {why}
          </p>
        ))}
      </div>
    )
  );
}
// The button that opens a dialog: its content and look.
type Opener = { label: ReactNode; buttonClassName: string; ariaLabel?: string };
// companies: the companies to pick "Paid to" from (CompanyPicker; lib/costs.ts companyPick). extras: its For select
// (the property or one of its extras), when it has extras.
type Companies = { companies: CompanyPick; extras?: ExtraChoices };

function useCostForm<S extends CostFormState>(action: (state: Awaited<S>, formData: FormData) => Promise<S>, initial: Record<string, string>, t: T) {
  const [state, formAction, pending] = useActionState<S, FormData>(action, { values: initial } as Awaited<S>);
  useCloseWhenDone(state);
  const id = useId(); // an Add and several Edit dialogs can be on one page
  const message = (key: string) => {
    const error = state.errors?.[key];
    return error && t.errors[error];
  };
  const value = (key: string) => state.values?.[key] ?? "";
  return { state, formAction, pending, message, value, id };
}
type Form = Pick<ReturnType<typeof useCostForm>, "state" | "pending" | "message" | "value" | "id">;

function PaidTo({ t, companies, form }: { t: T; form: Form } & Companies) {
  return (
    <CompanyPicker
      id={`${form.id}-companyId`}
      name="companyId"
      label={t.fields.companyId}
      companies={companies}
      emptyLabel={t.fields.noCompany}
      picked={form.value("companyId")}
      hint={t.fields.companiesHint}
      error={form.message("companyId")}
    />
  );
}

function Footer({ t, form }: { t: T; form: Form }) {
  return <DialogFooter failed={form.state.failed ? t.saveFailed : undefined} pending={form.pending} save={t.save} cancel={t.cancel} />;
}

// Fixed (fixedFrequency, e.g. an insurance premium is always yearly): no "How often" choice, and its own label.
type AmountOptions = { fixedFrequency?: string; amountLabel?: string };

// months: the months it can start in; without them (a correction) its month stays and no picker shows.
function AmountFields({ t, months, form, fixedFrequency, amountLabel = t.fields.amount }: { t: T; months?: string[]; form: Form } & AmountOptions) {
  const { locale, common } = useAppSettings();
  const symbol = useCurrencySymbol();
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${form.id}-amount`} name="amount" label={`${amountLabel} (${symbol})`} inputMode="decimal" required defaultValue={form.value("amount")} error={form.message("amount")} />
      </div>
      {fixedFrequency ? (
        <input type="hidden" name="frequency" value={fixedFrequency} />
      ) : (
        <Choices
          name="frequency"
          legend={t.fields.frequency}
          options={FREQUENCIES.map((f) => [f, t.frequencies[f]])}
          picked={form.value("frequency")}
          error={form.message("frequency")}
        />
      )}
      {months && (
        <>
          <MonthPicker
            name="validFrom"
            legend={t.fields.validFrom}
            months={months}
            picked={form.value("validFrom")}
            monthNames={monthNames(locale)}
            labels={common}
            error={form.message("validFrom")}
            hintId={`${form.id}-validFrom-hint`}
          />
          <p id={`${form.id}-validFrom-hint`} className="text-xs font-normal text-muted">
            {t.amountHint}
          </p>
        </>
      )}
    </>
  );
}

// A fixed cost in a dialog over the tab: Add (type, name, provider and the first amount: startMonths) or a cost's Edit
// (the same details, its amounts: amounts, an AmountHistory, and its last month: lastMonths, then Remove), each with
// its optional reminder. The months come from the server. removeWarning: what removing takes out of past results, when
// the cost has already counted. providers: an Edit's Paid to section (components/provider-history.tsx), in place of
// the company and customer number (a new cost's first provider); documents: an Edit's Documents (files: their texts).
export function FixedCostDialog({ label, ariaLabel, buttonClassName, t, files, propertyId, contractId, initial, startMonths, lastMonths, amounts, providers, documents, companies, extras, removeWarning }: Opener & Companies & {
  t: T;
  files: FileLabels;
  propertyId: string;
  contractId?: string;
  initial: Record<string, string>;
  startMonths?: string[];
  lastMonths?: string[];
  amounts?: ReactNode;
  providers?: ReactNode;
  documents?: SectionDocument[];
  removeWarning?: string;
}) {
  const action = contractId ? updateFixedCost.bind(null, propertyId, contractId) : addFixedCost.bind(null, propertyId);
  return (
    <DialogButton
      label={label}
      ariaLabel={ariaLabel}
      buttonClassName={buttonClassName}
      title={contractId ? t.editFixedTitle : t.newFixedTitle}
      width="max-w-3xl"
      remove={
        contractId
          ? {
              action: removeFixedCost.bind(null, propertyId, contractId),
              question: removeWarning ? `${t.removeFixedConfirm} ${removeWarning}` : t.removeFixedConfirm,
              label: t.removeFixed,
            }
          : undefined
      }
    >
      <FixedCostForm
        t={t}
        files={files}
        propertyId={propertyId}
        contractId={contractId}
        action={action}
        initial={initial}
        startMonths={startMonths}
        lastMonths={lastMonths}
        amounts={amounts}
        providers={providers}
        documents={documents}
        companies={companies}
        extras={extras}
      />
    </DialogButton>
  );
}

// An Edit's Documents (documents) are added and removed once the cost is saved.
function FixedCostForm({ t, files, propertyId, contractId, action, initial, startMonths, lastMonths, amounts, providers, documents, companies, extras }: Companies & {
  t: T;
  files: FileLabels;
  propertyId: string;
  contractId?: string;
  action: Action;
  initial: Record<string, string>;
  startMonths?: string[];
  lastMonths?: string[];
  amounts?: ReactNode;
  providers?: ReactNode;
  documents?: SectionDocument[];
}) {
  const docs = useDocumentChanges(propertyId, files);
  const save = async (state: FilesState, formData: FormData): Promise<FilesState> => {
    const result = await action(state, formData);
    if (!result.done || !contractId || !documents) return result;
    const refused = await docs.apply({ contractId });
    return refused.length === 0 ? result : { ...result, done: false, refused };
  };
  const form = useCostForm(save, initial, t);
  const { locale, common } = useAppSettings();
  return (
    <form noValidate action={form.formAction} className="flex flex-col gap-4">
      <ExtraSelect id={form.id} choices={extras} picked={form.value("extraId")} refused={form.state.extraRefused} />
      <Choices name="kind" legend={t.fields.kind} options={OWNER_COST_KINDS.map((k) => [k, t.kinds[k]])} picked={form.value("kind")} error={form.message("kind")} />
      <div className="grid gap-4 md:grid-cols-3">
        <Field id={`${form.id}-name`} name="name" label={t.fields.name} hint={t.fields.nameHint} defaultValue={form.value("name")} error={form.message("name")} />
        {!providers && (
          <>
            <PaidTo t={t} companies={companies} form={form} />
            <Field
              id={`${form.id}-customerNumber`}
              name="customerNumber"
              label={t.fields.customerNumber}
              hint={t.fields.customerNumberHint}
              maxLength={100}
              defaultValue={form.value("customerNumber")}
              error={form.message("customerNumber")}
            />
          </>
        )}
      </div>
      {providers}
      {amounts}
      {startMonths && <AmountFields t={t} months={startMonths} form={form} />}
      {lastMonths && (
        <MonthPicker
          name="lastMonth"
          legend={t.fields.lastMonth}
          months={lastMonths}
          picked={form.value("lastMonth")}
          monthNames={monthNames(locale)}
          labels={common}
          error={form.message("lastMonth")}
          noneLabel={t.ongoing}
        />
      )}
      <RemindFields t={t} form={form} />
      {documents && <DocumentsSection labels={files} documents={documents} changes={docs} />}
      <Refused refused={form.state.refused} />
      <Footer t={t} form={form} />
    </form>
  );
}

// "Remind me when it's due": ticked, the date it is next due (the reminder repeats like the cost).
function RemindFields({ t, form }: { t: T; form: Form }) {
  const [on, setOn] = useState(form.value("remind") === "on");
  return (
    <div className="flex flex-col gap-3 border-t border-rule pt-4">
      <label className="flex items-center gap-3 font-semibold">
        <input type="checkbox" name="remind" value="on" checked={on} onChange={(event) => setOn(event.target.checked)} className="size-4 accent-brand" />
        {t.reminder.toggle}
      </label>
      {on && (
        <div className="grid gap-4 sm:grid-cols-2">
          <DateField
            id={`${form.id}-remindOn`}
            name="remindOn"
            label={t.reminder.firstDue}
            required
            defaultValue={form.value("remindOn")}
            error={form.message("remindOn")}
          />
        </div>
      )}
      <p className="text-xs font-normal text-muted">{t.reminder.hint}</p>
    </div>
  );
}

// A new amount from the 1st of a month (a fixed cost's, or a policy's premium per year: fixedFrequency), for a price
// change, in a dialog over the cost's Edit. months: the months it can start in, from the server.
export function AmountDialog({ label, buttonClassName, title, subtitle, t, action, initial, months, fixedFrequency, amountLabel }: Opener & AmountOptions & {
  title: string;
  subtitle?: string;
  t: T;
  action: Action;
  initial: Record<string, string>;
  months: string[];
}) {
  return (
    <DialogButton label={label} buttonClassName={buttonClassName} title={title} subtitle={subtitle} width="max-w-2xl">
      <AmountForm t={t} action={action} initial={initial} months={months} fixedFrequency={fixedFrequency} amountLabel={amountLabel} />
    </DialogButton>
  );
}

function AmountForm({ t, action, initial, months, fixedFrequency, amountLabel }: AmountOptions & { t: T; action: Action; initial: Record<string, string>; months: string[] }) {
  const form = useCostForm(action, initial, t);
  return (
    <form noValidate action={form.formAction} className="flex flex-col gap-4">
      <AmountFields t={t} months={months} form={form} fixedFrequency={fixedFrequency} amountLabel={amountLabel} />
      <Footer t={t} form={form} />
    </form>
  );
}

// One amount in a cost's (or a policy's) Edit: its month and amount. counted: it has counted in results already.
// correct: its correction, bound to it; remove: for any but the first, with its question (how much results change).
export type AmountRow = {
  id: string;
  label: string;
  value: string;
  initial: Record<string, string>;
  counted: boolean;
  correct: Action;
  remove?: () => Promise<void>;
  question?: string;
};

// The Amounts (or Premiums) section of a cost's Edit, after its details: "New amount from…" (a price change, from one
// of months; hidden with none left) and the amounts, newest first, each a row that opens over the Edit to correct a
// typo, or to remove one added by mistake. labels: the section's title, the new amount's button and dialog title, and
// the correction's title. subtitle: the cost's name, under each dialog's title.
export function AmountHistory({ t, labels, rows, months, change, changeInitial, subtitle, fixedFrequency, amountLabel }: AmountOptions & {
  t: T;
  labels: { title: string; add: string; correct: string };
  rows: AmountRow[];
  months: string[];
  change: Action;
  changeInitial: Record<string, string>;
  subtitle: string;
}) {
  const { common } = useAppSettings();
  return (
    <section className="flex flex-col gap-3 border-t border-rule pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">{labels.title}</h3>
        {months.length > 0 && (
          <AmountDialog
            label={labels.add}
            buttonClassName={smallButtonClass}
            title={labels.add}
            subtitle={subtitle}
            t={t}
            action={change}
            initial={changeInitial}
            months={months}
            fixedFrequency={fixedFrequency}
            amountLabel={amountLabel}
          />
        )}
      </div>
      <ul className="flex flex-col gap-2">
        {/* Rows come oldest first (as stored); the newest is shown on top. */}
        {[...rows].reverse().map((row) => (
          <li key={row.id}>
            <DialogButton
              label={
                <>
                  <span className="text-sm text-muted">{row.label}</span>
                  <span className="flex items-center gap-3">
                    <span className="font-semibold tabular-nums">{row.value}</span>
                    <span aria-hidden="true" className={rowEditClass}>
                      {common.edit}
                    </span>
                  </span>
                </>
              }
              ariaLabel={`${labels.correct}: ${row.label}, ${row.value}`}
              buttonClassName={`${rowClass} press flex min-h-11 w-full items-center justify-between gap-3 text-left hover:bg-line`}
              title={labels.correct}
              subtitle={`${subtitle} · ${row.label}`}
              width="max-w-lg"
              remove={row.remove && { action: row.remove, question: row.question ?? t.removeChangeConfirm, label: t.removeAmount }}
            >
              <CorrectForm t={t} row={row} fixedFrequency={fixedFrequency} amountLabel={amountLabel} />
            </DialogButton>
          </li>
        ))}
      </ul>
    </section>
  );
}

// A correction: the amount (and how often) only; its month stays.
function CorrectForm({ t, row, fixedFrequency, amountLabel }: AmountOptions & { t: T; row: AmountRow }) {
  const form = useCostForm(row.correct, row.initial, t);
  return (
    <form noValidate action={form.formAction} className="flex flex-col gap-4">
      <AmountFields t={t} form={form} fixedFrequency={fixedFrequency} amountLabel={amountLabel} />
      <p className="text-xs font-normal text-muted">{row.counted ? `${t.correctHint} ${t.correctCounted}` : t.correctHint}</p>
      <Footer t={t} form={form} />
    </form>
  );
}

// What the Documents section says (the documents' texts).
type FileLabels = Parameters<typeof useDocumentChanges>[1];

// A one-off cost in a dialog over the tab: Add, or its Edit (then Remove), with its Documents (receipts, invoices):
// those it has (receipts) and new ones picked here, added or removed when it is saved. hasReceipts: Remove says they
// go too.
export function ExpenseDialog({ label, buttonClassName, t, files, propertyId, expenseId, initial, companies, extras, receipts, hasReceipts = false }: Opener & Companies & {
  t: T;
  files: FileLabels;
  propertyId: string;
  expenseId?: string;
  initial: Record<string, string>;
  receipts?: SectionDocument[];
  hasReceipts?: boolean;
}) {
  const action = expenseId ? updateExpense.bind(null, propertyId, expenseId) : addExpense.bind(null, propertyId);
  return (
    <DialogButton
      label={label}
      buttonClassName={buttonClassName}
      title={expenseId ? t.editOneOffTitle : t.newOneOffTitle}
      width="max-w-2xl"
      remove={
        expenseId
          ? {
              action: removeExpense.bind(null, propertyId, expenseId),
              question: hasReceipts ? `${t.removeOneOffConfirm} ${t.removeReceipts}` : t.removeOneOffConfirm,
              label: t.removeOneOff,
            }
          : undefined
      }
    >
      <ExpenseForm t={t} files={files} propertyId={propertyId} expenseId={expenseId} action={action} initial={initial} companies={companies} extras={extras} receipts={receipts} />
    </DialogButton>
  );
}

const EXPENSE_FIELDS = ["spentOn", "description", "amount", "companyId", "extraId"];

// Saves the cost, then adds the picked files to it and removes those marked. Once a new cost is in, a second Save
// (after a file failed) changes it instead of adding another; the files still to add stay picked.
function ExpenseForm({ t, files: fileLabels, propertyId, expenseId, action, initial, companies, extras, receipts }: Companies & {
  t: T;
  files: FileLabels;
  propertyId: string;
  expenseId?: string;
  action: Action;
  initial: Record<string, string>;
  receipts?: SectionDocument[];
}) {
  const docs = useDocumentChanges(propertyId, fileLabels);
  const savedId = useRef(expenseId);
  const save = async (state: FilesState, formData: FormData): Promise<FilesState> => {
    const result = savedId.current && !expenseId ? await updateExpense(propertyId, savedId.current, state, formData) : await action(state, formData);
    if (!result.done) return result;
    savedId.current = savedId.current ?? result.id;
    if (!savedId.current) return result;
    const refused = await docs.apply({ expenseId: savedId.current });
    if (refused.length === 0) return result;
    return { values: Object.fromEntries(EXPENSE_FIELDS.map((field) => [field, String(formData.get(field) ?? "")])), refused };
  };
  const form = useCostForm(save, initial, t);
  const symbol = useCurrencySymbol();
  return (
    <form noValidate action={form.formAction} className="flex flex-col gap-4">
      <ExtraSelect id={form.id} choices={extras} picked={form.value("extraId")} refused={form.state.extraRefused} />
      <div className="grid gap-4 sm:grid-cols-2">
        <DateField id={`${form.id}-spentOn`} name="spentOn" label={t.fields.spentOn} required defaultValue={form.value("spentOn")} error={form.message("spentOn")} />
        <Field
          id={`${form.id}-amount`}
          name="amount"
          label={`${t.fields.amount} (${symbol})`}
          inputMode="decimal"
          required
          defaultValue={form.value("amount")}
          error={form.message("amount")}
        />
        <div className="sm:col-span-2">
          <Field
            id={`${form.id}-description`}
            name="description"
            label={t.fields.description}
            required
            maxLength={200}
            defaultValue={form.value("description")}
            error={form.message("description")}
          />
        </div>
        <PaidTo t={t} companies={companies} form={form} />
      </div>
      <DocumentsSection labels={fileLabels} documents={receipts ?? []} changes={docs} />
      <Refused refused={form.state.refused} />
      <Footer t={t} form={form} />
    </form>
  );
}
