"use client";

import { useActionState, useId, useRef, useState, type ReactNode } from "react";
import { useAppSettings } from "@/components/app-settings";
import { useCurrencySymbol } from "@/components/property-currency";
import { DateField } from "@/components/date-field";
import { DialogButton, DialogFooter, useCloseWhenDone } from "@/components/dialog";
import { FilesField, uploadDocuments } from "@/components/document-upload";
import { DocumentsSection, useDocumentChanges, type SectionDocument } from "@/components/documents-section";
import { CompanyPicker } from "@/components/company-picker";
import { ExtraSelect, type ExtraChoices } from "@/components/extra-parts";
import { Field, MonthPicker } from "@/components/form-parts";
import type { CompanyPick } from "@/lib/companies";
import type { Messages } from "@/lib/i18n/en";
import { monthNames, todayIso } from "@/lib/i18n/locale";
import { errorTextClass, inputClass, labelClass } from "@/lib/ui";
import type { CostFormState } from "../bills/actions";
import { addPolicy, removePolicy, renewPolicy, updatePolicy } from "./actions";

type T = Messages["insurance"];
type Action = (state: CostFormState, formData: FormData) => Promise<CostFormState>;
// What the Documents section and the new policy's picker say (the documents' texts).
type FileLabels = Parameters<typeof useDocumentChanges>[1];
// refused: files that weren't added, with why (the policy or the renewal itself was saved).
type FilesState = CostFormState & { refused?: string[] };

// End insurance (a new policy replaces it), in a dialog over the policy's Edit: the last month it is paid for.
// months: the months it can end in, worked out from its premiums on the server (the action checks them again).
export function EndPolicyDialog({ label, buttonClassName, subtitle, t, action, months }: {
  label: ReactNode;
  buttonClassName: string;
  subtitle: string;
  t: T;
  action: Action;
  months: string[];
}) {
  return (
    <DialogButton label={label} buttonClassName={buttonClassName} title={t.endTitle} subtitle={subtitle} width="max-w-lg">
      <EndPolicyForm t={t} action={action} months={months} />
    </DialogButton>
  );
}

function EndPolicyForm({ t, action, months }: { t: T; action: Action; months: string[] }) {
  const { locale, common } = useAppSettings();
  const [state, formAction, pending] = useActionState(action, {});
  useCloseWhenDone(state);
  const thisMonth = `${todayIso().slice(0, 7)}-01`;
  const error = state.errors?.lastMonth;
  const hintId = `${useId()}-hint`;
  return (
    <form noValidate action={formAction} className="flex flex-col gap-4">
      <MonthPicker
        name="lastMonth"
        legend={t.fields.lastMonth}
        months={months}
        picked={state.values?.lastMonth || (months.includes(thisMonth) ? thisMonth : months[0])}
        monthNames={monthNames(locale)}
        labels={common}
        error={error && t.errors[error]}
        hintId={hintId}
      />
      <p id={hintId} className="text-sm text-muted">
        {t.endHint}
      </p>
      <DialogFooter failed={state.failed ? t.saveFailed : undefined} pending={pending} save={t.end} cancel={t.cancel} danger />
    </form>
  );
}

// A policy in a dialog over the tab: Add (withPremium: also the premium per year, which counts from the start date)
// or the running policy's Edit: its premiums (amounts, an AmountHistory), then End insurance (end) and Remove for one
// added by mistake at the bottom left, and its Documents at the foot. One with documents can't be removed (it says so;
// End insurance keeps it with its documents instead). removeWarning: what removing takes out of past results.
// extras: its For select (the property or one of its extras), when it has extras.
export function InsuranceDialog({ label, buttonClassName, t, files, propertyId, policy, initial, companies, extras, withPremium = false, amounts, end, documents }: {
  label: ReactNode;
  buttonClassName: string;
  t: T;
  files: FileLabels;
  propertyId: string;
  policy?: { id: string; hasDocuments: boolean; removeWarning?: string };
  initial: Record<string, string>;
  companies: CompanyPick;
  extras?: ExtraChoices;
  withPremium?: boolean;
  amounts?: ReactNode;
  end?: ReactNode;
  documents?: SectionDocument[];
}) {
  const action = policy ? updatePolicy.bind(null, propertyId, policy.id) : addPolicy.bind(null, propertyId);
  return (
    <DialogButton
      label={label}
      buttonClassName={buttonClassName}
      title={policy ? t.editTitle : t.newTitle}
      width="max-w-3xl"
      footerStart={end}
      remove={
        policy && !policy.hasDocuments
          ? {
              action: removePolicy.bind(null, propertyId, policy.id),
              question: policy.removeWarning ? `${t.removeConfirm} ${policy.removeWarning}` : t.removeConfirm,
              label: t.remove,
            }
          : undefined
      }
    >
      <InsuranceForm
        t={t}
        files={files}
        propertyId={propertyId}
        policyId={policy?.id}
        action={action}
        initial={initial}
        companies={companies}
        extras={extras}
        withPremium={withPremium}
        amounts={amounts}
        documents={documents}
        note={policy?.hasDocuments ? t.hasDocuments : undefined}
      />
    </DialogButton>
  );
}

// Insurer, policy number, start and renewal dates, and notes, then its premiums (amounts) and its Documents (a running
// policy's Edit), added and removed once it is saved. note: why it can't be removed (instead of Remove).
function InsuranceForm({ t, files: fileLabels, propertyId, policyId, action, initial, companies, extras, withPremium, amounts, documents, note }: {
  t: T;
  files: FileLabels;
  propertyId: string;
  policyId?: string;
  action: Action;
  initial: Record<string, string>;
  companies: CompanyPick;
  extras?: ExtraChoices;
  withPremium: boolean;
  amounts?: ReactNode;
  documents?: SectionDocument[];
  note?: string;
}) {
  const symbol = useCurrencySymbol();
  const docs = useDocumentChanges(propertyId, fileLabels);
  const save = async (state: FilesState, formData: FormData): Promise<FilesState> => {
    const result = await action(state, formData);
    if (!result.done || !policyId || !documents) return result;
    const refused = await docs.apply({ contractId: policyId });
    if (refused.length === 0) return result;
    return { values: Object.fromEntries(Object.keys(initial).map((field) => [field, String(formData.get(field) ?? "")])), refused };
  };
  const [state, formAction, pending] = useActionState<FilesState, FormData>(save, { values: initial });
  useCloseWhenDone(state);
  const id = useId(); // Add and Edit can both be on the tab
  const message = (key: string) => {
    const error = state.errors?.[key];
    return error && t.errors[error];
  };
  const value = (key: string) => state.values?.[key] ?? "";
  return (
    <form noValidate action={formAction} className="flex flex-col gap-4">
      <ExtraSelect id={id} choices={extras} picked={value("extraId")} refused={state.extraRefused} error={message("extraId")} />
      <div className="grid gap-4 md:grid-cols-2">
        <CompanyPicker
          id={`${id}-companyId`}
          name="companyId"
          label={t.fields.companyId}
          companies={companies}
          emptyLabel={t.fields.noCompany}
          picked={value("companyId")}
          hint={t.fields.companiesHint}
          error={message("companyId")}
        />
        <Field id={`${id}-policyNumber`} name="policyNumber" label={t.fields.policyNumber} maxLength={100} defaultValue={value("policyNumber")} error={message("policyNumber")} />
        <DateField id={`${id}-startDate`} name="startDate" label={t.fields.startDate} required defaultValue={value("startDate")} error={message("startDate")} />
        <DateField id={`${id}-renewalDate`} name="renewalDate" label={t.fields.renewalDate} defaultValue={value("renewalDate")} error={message("renewalDate")} />
      </div>
      <label className={labelClass}>
        {t.fields.coverage}
        <textarea
          name="coverage"
          rows={3}
          maxLength={500}
          defaultValue={value("coverage")}
          aria-invalid={state.errors?.coverage ? true : undefined}
          className={`${inputClass} py-3`}
        />
        {state.errors?.coverage && <span className={errorTextClass}>{message("coverage")}</span>}
      </label>
      {amounts}
      {withPremium && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            id={`${id}-amount`}
            name="amount"
            label={`${t.fields.premium} (${symbol})`}
            inputMode="decimal"
            required
            defaultValue={value("amount")}
            error={message("amount")}
            hint={t.premiumHint}
          />
        </div>
      )}
      {documents && <DocumentsSection labels={fileLabels} documents={documents} changes={docs} />}
      {state.refused && (
        <div role="alert" className="flex flex-col gap-1">
          {state.refused.map((why) => (
            <p key={why} className={errorTextClass}>
              {why}
            </p>
          ))}
        </div>
      )}
      {note && <p className="text-sm font-normal text-muted">{note}</p>}
      <DialogFooter failed={state.failed ? t.saveFailed : undefined} pending={pending} save={t.save} cancel={t.cancel} />
    </form>
  );
}

// "Renewed", in a dialog over the tab (from 30 days before the renewal date, and once it has passed): the next renewal
// date (a year on, already filled in), the premium from then on (today's, already filled in; hint: from which date and
// month) and, if you like, the new policy, added to its documents when it is saved. subtitle: the insurer.
export function RenewDialog({ label, buttonClassName, t, files, propertyId, policyId, subtitle, hint, initial }: {
  label: ReactNode;
  buttonClassName: string;
  t: T;
  files: FileLabels;
  propertyId: string;
  policyId: string;
  subtitle: string;
  hint: string;
  initial: Record<string, string>;
}) {
  return (
    <DialogButton label={label} buttonClassName={buttonClassName} title={t.renewed} subtitle={subtitle} width="max-w-lg">
      <RenewForm t={t} files={files} propertyId={propertyId} policyId={policyId} hint={hint} initial={initial} />
    </DialogButton>
  );
}

// Once renewed, a second Save (after a file failed) only adds the files still picked.
function RenewForm({ t, files: fileLabels, propertyId, policyId, hint, initial }: { t: T; files: FileLabels; propertyId: string; policyId: string; hint: string; initial: Record<string, string> }) {
  const symbol = useCurrencySymbol();
  const [files, setFiles] = useState<File[]>([]);
  const renewed = useRef(false);
  const save = async (state: FilesState, formData: FormData): Promise<FilesState> => {
    const result = renewed.current ? { done: true } : await renewPolicy(propertyId, policyId, state, formData);
    if (!result.done) return result;
    renewed.current = true;
    if (files.length === 0) return result;
    const { refused, left } = await uploadDocuments(propertyId, { contractId: policyId }, files, fileLabels);
    setFiles(left);
    if (refused.length === 0) return result;
    return { values: { renewalDate: String(formData.get("renewalDate") ?? ""), amount: String(formData.get("amount") ?? "") }, refused };
  };
  const [state, formAction, pending] = useActionState<FilesState, FormData>(save, { values: initial });
  useCloseWhenDone(state);
  const id = useId();
  const message = (key: string) => {
    const error = state.errors?.[key];
    return error && t.errors[error];
  };
  return (
    <form noValidate action={formAction} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <DateField id={`${id}-renewalDate`} name="renewalDate" label={t.fields.nextRenewal} required defaultValue={state.values?.renewalDate ?? ""} error={message("renewalDate")} />
        <Field
          id={`${id}-amount`}
          name="amount"
          label={`${t.fields.premium} (${symbol})`}
          inputMode="decimal"
          required
          defaultValue={state.values?.amount ?? ""}
          error={message("amount")}
        />
      </div>
      <p className="text-xs font-normal text-muted">{hint}</p>
      <div className="flex flex-col gap-2 border-t border-rule pt-4">
        <h3 className="font-semibold">{t.newPolicy}</h3>
        <FilesField label={fileLabels.add} labels={fileLabels} files={files} onChange={setFiles} />
        {state.refused && (
          <div role="alert" className="flex flex-col gap-1">
            {state.refused.map((why) => (
              <p key={why} className={errorTextClass}>
                {why}
              </p>
            ))}
          </div>
        )}
      </div>
      <DialogFooter failed={state.failed ? t.saveFailed : undefined} pending={pending} save={t.save} cancel={t.cancel} />
    </form>
  );
}
