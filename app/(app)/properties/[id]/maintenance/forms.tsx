"use client";

import { useActionState, useId, useRef, useState, type ReactNode } from "react";
import { DateField } from "@/components/date-field";
import { useCurrencySymbol } from "@/components/property-currency";
import { DialogButton, DialogFooter, useCloseWhenDone } from "@/components/dialog";
import { DocumentsSection, useDocumentChanges, type SectionDocument } from "@/components/documents-section";
import { CompanyPicker } from "@/components/company-picker";
import { ExtraSelect, type ExtraChoices } from "@/components/extra-parts";
import { Choices, Field } from "@/components/form-parts";
import type { CompanyPick } from "@/lib/companies";
import type { Messages } from "@/lib/i18n/en";
import { errorTextClass, inputClass, labelClass } from "@/lib/ui";
import { PAID_BY, REMIND_IN } from "@/lib/validate";
import type { CostFormState } from "../bills/actions";
import { addMaintenance, removeMaintenance, updateMaintenance } from "./actions";

type T = Messages["maintenance"];
type Action = (state: CostFormState, formData: FormData) => Promise<CostFormState>;
// refused: documents that weren't added, with why (the entry itself was saved).
type EntryState = CostFormState & { refused?: string[] };
// What the document picker says (the documents' texts).
type FileLabels = Parameters<typeof useDocumentChanges>[1];

const FIELDS = ["doneOn", "work", "companyId", "cost", "paidBy", "notes", "remindIn", "remindOn", "extraId"];

// A maintenance entry in a dialog over the log: Add maintenance, or an entry's Edit, with Remove at the bottom left
// (it hides the entry; maintenance records are kept). initial: the form's values (an entry's, or today's date for a
// new one); companies: the companies to pick from (CompanyPicker); documents: the entry's documents so far (removed on Documents);
// extras: its For select (the property or one of its extras), when it has extras.
export function MaintenanceDialog({ label, buttonClassName, t, files, propertyId, entryId, initial, companies, extras, documents }: {
  label: ReactNode;
  buttonClassName: string;
  t: T;
  files: FileLabels;
  propertyId: string;
  entryId?: string;
  initial: Record<string, string>;
  companies: CompanyPick;
  extras?: ExtraChoices;
  documents?: SectionDocument[];
}) {
  return (
    <DialogButton
      label={label}
      buttonClassName={buttonClassName}
      title={entryId ? t.editTitle : t.newTitle}
      width="max-w-2xl"
      remove={entryId ? { action: removeMaintenance.bind(null, propertyId, entryId), question: t.removeConfirm, label: t.remove } : undefined}
    >
      <MaintenanceForm t={t} files={files} propertyId={propertyId} entryId={entryId} initial={initial} companies={companies} extras={extras} documents={documents} />
    </DialogButton>
  );
}

// When, what was done, by whom, what it cost and who paid, notes, Remind me next time, and its documents (picked here,
// added once it is saved). Once a new entry is in, a second Save (after a file failed) changes it instead of adding
// another; the files still to add stay picked.
function MaintenanceForm({ t, files: fileLabels, propertyId, entryId, initial, companies, extras, documents }: {
  t: T;
  files: FileLabels;
  propertyId: string;
  entryId?: string;
  initial: Record<string, string>;
  companies: CompanyPick;
  extras?: ExtraChoices;
  documents?: SectionDocument[];
}) {
  const symbol = useCurrencySymbol();
  const docs = useDocumentChanges(propertyId, fileLabels);
  const [remindIn, setRemindIn] = useState(initial.remindIn ?? "");
  const savedId = useRef(entryId);
  const action: Action = entryId ? updateMaintenance.bind(null, propertyId, entryId) : addMaintenance.bind(null, propertyId);
  const save = async (state: EntryState, formData: FormData): Promise<EntryState> => {
    const result = savedId.current && !entryId ? await updateMaintenance(propertyId, savedId.current, state, formData) : await action(state, formData);
    savedId.current = savedId.current ?? result.id;
    if (!result.done || !savedId.current) return result;
    const refused = await docs.apply({ maintenanceId: savedId.current });
    if (refused.length === 0) return result;
    return { values: Object.fromEntries(FIELDS.map((field) => [field, String(formData.get(field) ?? "")])), refused };
  };
  const [state, formAction, pending] = useActionState<EntryState, FormData>(save, { values: initial });
  useCloseWhenDone(state);
  const id = useId(); // an Add and several Edit dialogs can be on one page
  const message = (key: string) => {
    const error = state.errors?.[key];
    return error && t.errors[error];
  };
  const value = (key: string) => state.values?.[key] ?? "";
  return (
    <form noValidate action={formAction} className="flex flex-col gap-4">
      <ExtraSelect id={id} choices={extras} picked={value("extraId")} refused={state.extraRefused} />
      <div className="grid gap-4 sm:grid-cols-2">
        <DateField id={`${id}-doneOn`} name="doneOn" label={t.fields.doneOn} required defaultValue={value("doneOn")} error={message("doneOn")} />
        <Field id={`${id}-work`} name="work" label={t.fields.work} required maxLength={200} defaultValue={value("work")} error={message("work")} />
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
        <Field id={`${id}-cost`} name="cost" label={`${t.fields.cost} (${symbol})`} inputMode="decimal" defaultValue={value("cost")} error={message("cost")} />
      </div>
      <Choices name="paidBy" legend={t.fields.paidBy} options={PAID_BY.map((p) => [p, t.payers[p]])} picked={value("paidBy")} error={message("paidBy")} />
      <p className="text-xs font-normal text-muted">{t.costHint}</p>
      <label className={labelClass}>
        {t.fields.notes}
        <textarea
          name="notes"
          rows={3}
          maxLength={2000}
          defaultValue={value("notes")}
          aria-invalid={state.errors?.notes ? true : undefined}
          className={`${inputClass} py-3`}
        />
        {state.errors?.notes && <span className={errorTextClass}>{message("notes")}</span>}
      </label>
      {/* Remind me next time: a reminder in Coming up, counted from the date of the work, or on a date of its own. */}
      <div className="flex flex-col gap-3 border-t border-rule pt-4" onChange={(event) => event.target instanceof HTMLInputElement && event.target.name === "remindIn" && setRemindIn(event.target.value)}>
        <Choices name="remindIn" legend={t.remindTitle} options={REMIND_IN.map((option) => [option, t.remindIn[option]])} picked={remindIn} error={message("remindIn")} />
        {remindIn === "date" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <DateField id={`${id}-remindOn`} name="remindOn" label={t.fields.remindOn} required defaultValue={value("remindOn")} error={message("remindOn")} />
          </div>
        )}
        <p className="text-xs font-normal text-muted">{t.remindHint}</p>
      </div>
      <DocumentsSection labels={fileLabels} documents={documents ?? []} changes={docs} />
      <div>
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
