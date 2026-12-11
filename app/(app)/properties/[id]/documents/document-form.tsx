"use client";

import { useActionState, useId, useState, type ReactNode } from "react";
import { removeDocument, updateDocument } from "@/app/(app)/documents/actions";
import { useAppSettings } from "@/components/app-settings";
import { DialogButton, DialogFooter, LockedButton, useCloseWhenDone } from "@/components/dialog";
import { FilesField, uploadDocuments } from "@/components/document-upload";
import { ExtraSelect, type ExtraChoices } from "@/components/extra-parts";
import { Field, Select } from "@/components/form-parts";
import type { Messages } from "@/lib/i18n/en";
import { errorTextClass } from "@/lib/ui";

type T = Messages["documents"];
type AddError = "required" | "tooLong" | "noFiles";
// refused: files that weren't added, with why.
type AddState = { values?: Record<string, string>; errors?: Record<string, AddError>; refused?: string[]; done?: boolean; extraRefused?: boolean };

// Add documents, in a dialog over the Documents tab: a drop area for the files first, then their type (required) and
// an optional note for them all, and what they are for (extras: the property or one of its extras, when it has
// extras; extra: the one picked to start with, as from an extra's Edit). Save always answers: what is missing is said
// under it. It closes once they are in.
export function AddDocumentsDialog({ label, ariaLabel, buttonClassName, t, propertyId, categories, extras, extra }: {
  label: ReactNode;
  ariaLabel?: string;
  buttonClassName: string;
  t: T;
  propertyId: string;
  categories: [string, string][];
  extras?: ExtraChoices;
  extra?: string;
}) {
  const { demo } = useAppSettings();
  if (demo) return <LockedButton label={label} className={buttonClassName} />; // the demo takes no files
  return (
    <DialogButton label={label} ariaLabel={ariaLabel} buttonClassName={buttonClassName} title={t.add} width="max-w-lg">
      <AddDocuments t={t} propertyId={propertyId} categories={categories} extras={extras} extra={extra} />
    </DialogButton>
  );
}

function AddDocuments({ t, propertyId, categories, extras, extra }: { t: T; propertyId: string; categories: [string, string][]; extras?: ExtraChoices; extra?: string }) {
  const [files, setFiles] = useState<File[]>([]);
  const save = async (_state: AddState, formData: FormData): Promise<AddState> => {
    const values = { category: String(formData.get("category") ?? ""), note: String(formData.get("note") ?? ""), extraId: String(formData.get("extraId") ?? "") };
    const errors: Record<string, AddError> = {};
    if (files.length === 0) errors.files = "noFiles";
    if (!values.category) errors.category = "required";
    if (values.note.trim().length > 200) errors.note = "tooLong";
    if (Object.keys(errors).length > 0) return { values, errors };
    const { refused, left, extraRefused } = await uploadDocuments(propertyId, { category: values.category, ...(values.extraId ? { extraId: values.extraId } : {}) }, files, t, values.note);
    setFiles(left);
    if (extraRefused) return { values, extraRefused, ...(refused.length > 0 ? { refused } : {}) };
    return refused.length > 0 ? { values, refused } : { done: true };
  };
  const [state, formAction, pending] = useActionState(save, {});
  useCloseWhenDone(state);
  const id = useId();
  const message = (key: string) => {
    const error = state.errors?.[key];
    return error && (error === "noFiles" ? t.noFiles : t.errors[error]);
  };
  return (
    <form noValidate action={formAction} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <FilesField label={t.dropHere} labels={t} files={files} onChange={setFiles} drop />
        {message("files") && <p className={errorTextClass}>{message("files")}</p>}
      </div>
      <Select
        id={`${id}-category`}
        name="category"
        required
        label={t.fields.category}
        options={categories}
        emptyLabel={t.pickCategory}
        picked={state.values?.category ?? ""}
        error={message("category")}
      />
      <Field id={`${id}-note`} name="note" label={t.fields.note} maxLength={200} defaultValue={state.values?.note ?? ""} error={message("note")} />
      <ExtraSelect id={id} choices={extras} picked={state.values?.extraId ?? extra ?? ""} refused={state.extraRefused} />
      {state.refused && (
        <div role="alert" className="flex flex-col gap-1">
          {state.refused.map((why) => (
            <p key={why} className={errorTextClass}>
              {why}
            </p>
          ))}
        </div>
      )}
      <DialogFooter pending={pending} save={t.save} cancel={t.cancel} />
    </form>
  );
}

// A document's note and, for the property's own documents (categories given), its type and what it is for (extras,
// when the property has extras), in a dialog over the tab, with Remove at the bottom left (it asks first; the file
// goes too).
export function DocumentEditDialog({ label, ariaLabel, buttonClassName, t, documentId, name, initial, categories, extras }: {
  label: ReactNode;
  ariaLabel: string;
  buttonClassName: string;
  t: T;
  documentId: string;
  name: string;
  initial: Record<string, string>;
  categories: [string, string][] | null;
  extras?: ExtraChoices;
}) {
  return (
    <DialogButton
      label={label}
      ariaLabel={ariaLabel}
      buttonClassName={buttonClassName}
      title={t.editTitle}
      subtitle={name}
      width="max-w-lg"
      remove={{ action: removeDocument.bind(null, documentId), question: t.removeConfirm, label: t.remove }}
    >
      <DocumentForm t={t} documentId={documentId} initial={initial} categories={categories} extras={extras} />
    </DialogButton>
  );
}

function DocumentForm({ t, documentId, initial, categories, extras }: {
  t: T;
  documentId: string;
  initial: Record<string, string>;
  categories: [string, string][] | null;
  extras?: ExtraChoices;
}) {
  const [state, formAction, pending] = useActionState(updateDocument.bind(null, documentId), { values: initial });
  useCloseWhenDone(state);
  const id = useId(); // one Edit dialog per document on the tab
  const message = (key: string) => {
    const error = state.errors?.[key];
    return error && t.errors[error];
  };
  const value = (key: string) => state.values?.[key] ?? "";
  return (
    <form noValidate action={formAction} className="flex flex-col gap-4">
      {categories && (
        <Select
          id={`${id}-category`}
          name="category"
          required
          label={t.fields.category}
          options={categories}
          emptyLabel={t.noCategory}
          picked={value("category")}
          error={message("category")}
        />
      )}
      <Field id={`${id}-note`} name="note" label={t.fields.note} maxLength={200} defaultValue={value("note")} error={message("note")} />
      {categories && <ExtraSelect id={id} choices={extras} picked={value("extraId")} refused={state.extraRefused} />}
      <DialogFooter failed={state.failed ? t.saveFailed : undefined} pending={pending} save={t.save} cancel={t.cancel} />
    </form>
  );
}
