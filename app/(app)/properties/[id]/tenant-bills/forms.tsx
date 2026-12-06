"use client";

import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useId, type ReactNode } from "react";
import { useAppSettings } from "@/components/app-settings";
import { useCurrencySymbol } from "@/components/property-currency";
import { DialogButton, DialogFooter, useCloseWhenDone } from "@/components/dialog";
import { CompanyPicker } from "@/components/company-picker";
import { DocumentsSection, useDocumentChanges, type SectionDocument } from "@/components/documents-section";
import { Choices, Field, MonthPicker } from "@/components/form-parts";
import type { CompanyPick } from "@/lib/companies";
import type { Messages } from "@/lib/i18n/en";
import { monthNames } from "@/lib/i18n/locale";
import { errorTextClass, secondaryButtonClass } from "@/lib/ui";
import { UTILITY_KINDS } from "@/lib/validate";
import { addTenantBill, addUtility, removeTenantBill, removeUtility, stopUtility, updateTenantBill, updateUtility, type BillFormState } from "./actions";

type T = Messages["tenantBills"];
type Action = (state: BillFormState, formData: FormData) => Promise<BillFormState>;
// The button that opens a dialog: its content and look (ariaLabel names it when the content alone doesn't).
type Opener = { label: ReactNode; ariaLabel?: string; buttonClassName: string };
// What the Documents section says (the documents' texts).
type FileLabels = Parameters<typeof useDocumentChanges>[1];

function useBillForm(action: Action, initial: Record<string, string>, t: T) {
  const [state, formAction, pending] = useActionState(action, { values: initial });
  useCloseWhenDone(state);
  const id = useId(); // several utility and bill dialogs are on the tab
  const message = (key: string) => {
    const error = state.errors?.[key];
    return error && t.errors[error];
  };
  const value = (key: string) => state.values?.[key] ?? "";
  return { state, formAction, pending, message, value, id };
}

// A utility in a dialog over the tab: Add utility, or its Edit, at the bottom left Remove while it has no bills, else
// Stop tracking (lastMonths: the months it can stop after, from its latest bill on; lastMonth: the one set, if any).
// providers: an Edit's Provider section (components/provider-history.tsx), in place of the company and customer number;
// documents: an Edit's Documents (files: their texts).
export function UtilityDialog({ label, buttonClassName, t, propertyId, utility, initial, companies, providers, files, documents }: Opener & {
  t: T;
  propertyId: string;
  utility?: { id: string; name: string; hasBills: boolean; lastMonths: string[]; lastMonth: string };
  initial: Record<string, string>;
  companies: CompanyPick;
  providers?: ReactNode;
  files: FileLabels;
  documents?: SectionDocument[];
}) {
  const action = utility ? updateUtility.bind(null, propertyId, utility.id) : addUtility.bind(null, propertyId);
  return (
    <DialogButton
      label={label}
      buttonClassName={buttonClassName}
      title={utility ? t.editUtilityTitle : t.newUtilityTitle}
      width="max-w-3xl"
      footerStart={utility?.hasBills && <StopTrackingDialog t={t} action={stopUtility.bind(null, propertyId, utility.id)} months={utility.lastMonths} lastMonth={utility.lastMonth} subtitle={utility.name} />}
      remove={
        utility && !utility.hasBills
          ? { action: removeUtility.bind(null, propertyId, utility.id), question: t.removeUtilityConfirm, label: t.removeUtility }
          : undefined
      }
    >
      <UtilityForm
        t={t}
        action={action}
        initial={initial}
        companies={companies}
        providers={providers}
        propertyId={propertyId}
        utilityId={utility?.id}
        files={files}
        documents={documents}
      />
    </DialogButton>
  );
}

// Stop tracking, over a utility's Edit: the last month it is tracked (or Ongoing, to track it on again); then it no
// longer shows in the years after, and its bills stay. Its save is red.
function StopTrackingDialog({ t, action, months, lastMonth, subtitle }: { t: T; action: Action; months: string[]; lastMonth: string; subtitle: string }) {
  return (
    <DialogButton label={t.stopTracking} buttonClassName={secondaryButtonClass} title={t.stopTracking} subtitle={subtitle} width="max-w-lg">
      <StopTrackingForm t={t} action={action} months={months} lastMonth={lastMonth} />
    </DialogButton>
  );
}

function StopTrackingForm({ t, action, months, lastMonth }: { t: T; action: Action; months: string[]; lastMonth: string }) {
  const { locale, common } = useAppSettings();
  const form = useBillForm(action, { lastMonth }, t);
  return (
    <form noValidate action={form.formAction} className="flex flex-col gap-4">
      <MonthPicker
        name="lastMonth"
        legend={t.fields.lastMonth}
        months={months}
        picked={form.value("lastMonth")}
        monthNames={monthNames(locale)}
        labels={common}
        error={form.message("lastMonth")}
        noneLabel={t.tracked}
      />
      <p className="text-sm text-muted">{t.stopHint}</p>
      <DialogFooter failed={form.state.failed ? t.saveFailed : undefined} pending={form.pending} save={t.stopTracking} cancel={t.cancel} danger />
    </form>
  );
}

// Type, own name (for Other), meter number, and its company and customer number: a new one's first provider, or an
// Edit's Provider section (providers), where they can change from a month on.
// An Edit also has its Documents (documents, for utilityId): added and removed once the utility is saved.
function UtilityForm({ t, action, initial, companies, providers, propertyId, utilityId, files, documents }: {
  t: T;
  action: Action;
  initial: Record<string, string>;
  companies: CompanyPick;
  providers?: ReactNode;
  propertyId: string;
  utilityId?: string;
  files: FileLabels;
  documents?: SectionDocument[];
}) {
  const docs = useDocumentChanges(propertyId, files);
  const save: Action = async (state, formData) => {
    const result = await action(state, formData);
    if (!result.done || !utilityId || !documents) return result;
    const refused = await docs.apply({ utilityId });
    return refused.length === 0 ? result : { ...result, done: false, refused };
  };
  const form = useBillForm(save, initial, t);
  return (
    <form noValidate action={form.formAction} className="flex flex-col gap-4">
      <Choices name="kind" legend={t.fields.kind} options={UTILITY_KINDS.map((k) => [k, t.kinds[k]])} picked={form.value("kind")} error={form.message("kind")} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${form.id}-name`} name="name" label={t.fields.name} hint={t.fields.nameHint} maxLength={100} defaultValue={form.value("name")} error={form.message("name")} />
        {!providers && (
          <>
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
        <Field
          id={`${form.id}-meterNumber`}
          name="meterNumber"
          label={t.fields.meterNumber}
          hint={t.fields.meterNumberHint}
          maxLength={100}
          defaultValue={form.value("meterNumber")}
          error={form.message("meterNumber")}
        />
      </div>
      {providers}
      {documents && <DocumentsSection labels={files} documents={documents} changes={docs} />}
      {form.state.refused && (
        <div role="alert" className="flex flex-col gap-1">
          {form.state.refused.map((why) => (
            <p key={why} className={errorTextClass}>
              {why}
            </p>
          ))}
        </div>
      )}
      <DialogFooter failed={form.state.failed ? t.saveFailed : undefined} pending={form.pending} save={t.save} cancel={t.cancel} />
    </form>
  );
}

// A bill in a dialog over the tab: Add bill for a utility (utilityId), or a bill's Edit (billId, then Remove).
// months: the months a bill can be for, from the server. tabHref: the tab, opened on the saved bill's year.
export function BillDialog({ label, ariaLabel, buttonClassName, title, t, propertyId, utilityId, billId, initial, months, tabHref }: Opener & {
  title: string;
  t: T;
  propertyId: string;
  utilityId?: string;
  billId?: string;
  initial: Record<string, string>;
  months: string[];
  tabHref: string;
}) {
  const action = billId ? updateTenantBill.bind(null, propertyId, billId) : addTenantBill.bind(null, propertyId, utilityId ?? "");
  return (
    <DialogButton
      label={label}
      ariaLabel={ariaLabel}
      buttonClassName={buttonClassName}
      title={title}
      width="max-w-lg"
      remove={billId ? { action: removeTenantBill.bind(null, propertyId, billId), question: t.removeBillConfirm, label: t.removeBill } : undefined}
    >
      <BillForm t={t} action={action} initial={initial} months={months} tabHref={tabHref} isNew={!billId} />
    </DialogButton>
  );
}

// The month (calendar) and the amount. Once saved, the tab shows that bill's year (a December bill entered in January).
// A new bill also has "No bill this month": a month that cost nothing, saved as 0 in one click.
function BillForm({ t, action, initial, months, tabHref, isNew }: { t: T; action: Action; initial: Record<string, string>; months: string[]; tabHref: string; isNew: boolean }) {
  const symbol = useCurrencySymbol();
  const { locale, common } = useAppSettings();
  const form = useBillForm(action, initial, t);
  const router = useRouter();
  const year = form.state.done ? form.state.year : undefined;
  useEffect(() => {
    if (year) router.replace(`${tabHref}?year=${year}`, { scroll: false });
  }, [year, tabHref, router]);
  // Not a submit button: Enter in the amount field must still save what was typed (a form's first submit button gets it).
  const saveNoBill = (button: HTMLButtonElement) => {
    const data = new FormData(button.form ?? undefined);
    data.set("noBill", "1");
    startTransition(() => form.formAction(data));
  };
  return (
    <form noValidate action={form.formAction} className="flex flex-col gap-4">
      <MonthPicker
        name="month"
        legend={t.fields.month}
        months={months}
        picked={form.value("month")}
        monthNames={monthNames(locale)}
        labels={common}
        error={form.message("month")}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${form.id}-amount`} name="amount" label={`${t.fields.amount} (${symbol})`} inputMode="decimal" required defaultValue={form.value("amount")} error={form.message("amount")} />
        {/* Beside the amount from sm (sm:mt-7 centres it on the 44 px field under its label), under it on a phone. */}
        {isNew && (
          <button type="button" disabled={form.pending} onClick={(e) => saveNoBill(e.currentTarget)} className={`${secondaryButtonClass} sm:mt-7`}>
            {t.noBill}
          </button>
        )}
      </div>
      <DialogFooter failed={form.state.failed ? t.saveFailed : undefined} pending={form.pending} save={t.save} cancel={t.cancel} />
    </form>
  );
}
