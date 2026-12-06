"use client";

import { useActionState, useId, type ReactNode } from "react";
import { DialogButton, DialogFooter, useCloseDialogNow, useCloseWhenDone } from "@/components/dialog";
import { Field, Select } from "@/components/form-parts";
import { websiteLabel, type CompanyCategory, type CompanyFormTexts } from "@/lib/companies";
import type { Messages } from "@/lib/i18n/en";
import { secondaryButtonClass } from "@/lib/ui";
import { addCompany, removeCompany, updateCompany, type CompanyFormState } from "./actions";

type T = Messages["manage"];

// A company in a dialog over Settings → Suppliers: Add company, or a company's Edit. uses: how many records use it; one that
// nothing uses can be removed (added by mistake).
export function CompanyDialog({ label, buttonClassName, t, company, uses = 0, category, links }: {
  label: ReactNode;
  buttonClassName: string;
  t: T;
  company?: Company;
  uses?: number;
  category?: CompanyCategory; // a new one's group (Settings → Suppliers or Maintenance companies)
  links?: [string, string][]; // the list entries it can be linked to ("From the list"; a supplier's Edit)
}) {
  return (
    <DialogButton
      label={label}
      buttonClassName={buttonClassName}
      title={company ? t.editCompanyTitle : t.addCompany}
      width="max-w-xl"
      remove={company && uses === 0 ? { action: removeCompany.bind(null, company.id), question: t.removeConfirm, label: t.removeCompany } : undefined}
    >
      <CompanyForm t={t} company={company} category={category} links={links} inUse={company && uses > 0 ? t.inUse.replace("{n}", String(uses)) : undefined} />
    </DialogButton>
  );
}

// Add new company from a company picker (components/company-picker.tsx), in a dialog over the form it is in: this same
// form, its group and the name typed so far filled in; onSaved: the company added, onExisting: the one that already
// has that name ("Select it").
export function AddCompanyDialog({ label, buttonClassName, t, category, name, onSaved, onExisting }: {
  label: ReactNode;
  buttonClassName: string;
  t: CompanyFormTexts & { addCompany: string };
  category: CompanyCategory;
  name: string;
  onSaved: (company: Company) => void;
  onExisting: (company: Company) => void;
}) {
  return (
    <DialogButton label={label} buttonClassName={buttonClassName} title={t.addCompany} width="max-w-xl">
      <CompanyForm t={t} category={category} name={name} onSaved={onSaved} onExisting={onExisting} />
    </DialogButton>
  );
}

// catalogKey, listWebsite: the list entry it stands for and that entry's website (Settings → Suppliers).
type Company = { id: string; name: string; category: string; website?: string | null; catalogKey?: string | null; listWebsite?: string | null };

// Its name and optional website (its group comes with it), the same rules wherever it is added (a name used once,
// upper and lower case alike); with links, "From the list" links it to a list entry, whose website it shows while its
// own is empty. inUse: why it can't be removed (instead of Remove). From a picker: category and name to start with,
// onSaved told the company added, onExisting the one that has the name already, which a "Select it" under the name
// then picks.
function CompanyForm({ t, company, inUse, category = "bills", name = "", links, onSaved, onExisting }: {
  t: CompanyFormTexts;
  company?: Company;
  inUse?: string;
  category?: CompanyCategory;
  name?: string;
  links?: [string, string][];
  onSaved?: (company: Company) => void;
  onExisting?: (company: Company) => void;
}) {
  const initial: CompanyFormState = {
    values: company ? { name: company.name, category: company.category, website: company.website ?? "", catalogKey: company.catalogKey ?? "" } : { name, category },
  };
  const add = async (state: CompanyFormState, formData: FormData) => {
    const result = await addCompany(state, formData);
    if (result.company) onSaved?.(result.company);
    return result;
  };
  const [state, formAction, pending] = useActionState(company ? updateCompany.bind(null, company.id) : add, initial);
  useCloseWhenDone(state);
  const closeNow = useCloseDialogNow();
  const id = useId(); // an Add and several Edit dialogs are on Settings → Suppliers
  const message = (key: string) => {
    const error = state.errors?.[key];
    return error && t.errors[error === "tooLong" ? "tooLong" : error === "invalidWebsite" ? "website" : "required"];
  };
  const duplicate = state.duplicate;
  return (
    <form noValidate action={formAction} className="flex flex-col gap-4">
      <Field
        id={`${id}-name`}
        name="name"
        label={t.fields.name}
        required
        maxLength={200}
        defaultValue={state.values?.name ?? ""}
        error={message("name") || (duplicate && t.exists.replace("{name}", duplicate.name))}
      />
      {duplicate && onExisting && (
        <button
          type="button"
          onClick={() => {
            onExisting(duplicate);
            closeNow();
          }}
          className={secondaryButtonClass}
        >
          {t.selectExisting}
        </button>
      )}
      <Field
        id={`${id}-website`}
        name="website"
        label={t.fields.website}
        hint={company?.listWebsite ? t.fields.websiteFromList.replace("{site}", websiteLabel(company.listWebsite)) : t.fields.websiteHint}
        inputMode="url"
        autoComplete="url"
        maxLength={200}
        defaultValue={state.values?.website ?? ""}
        error={message("website")}
      />
      {/* The group isn't asked: a new one gets its tab's (Suppliers or Maintenance companies), an edited one keeps its own. */}
      <input type="hidden" name="category" value={state.values?.category || category} />
      {links && (
        <Select
          id={`${id}-link`}
          name="catalogKey"
          label={t.fields.fromList}
          options={links}
          emptyLabel={t.fields.notLinked}
          picked={state.values?.catalogKey}
          hint={t.fields.fromListHint}
          error={message("catalogKey")}
        />
      )}
      {inUse && <p className="text-sm font-normal text-muted">{inUse}</p>}
      <DialogFooter failed={state.failed ? t.saveFailed : undefined} pending={pending} save={t.save} cancel={t.cancel} />
    </form>
  );
}
