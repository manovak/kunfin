"use client";

import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useAppSettings } from "@/components/app-settings";
import { useCurrencySymbol } from "@/components/property-currency";
import { DateField } from "@/components/date-field";
import { DialogButton, DialogFooter, useCloseWhenDone } from "@/components/dialog";
import { DocumentsSection, useDocumentChanges, type SectionDocument } from "@/components/documents-section";
import { DayPicker, Field, type InputProps } from "@/components/form-parts";
import type { Messages } from "@/lib/i18n/en";
import { errorTextClass, secondaryButtonClass } from "@/lib/ui";
import { createLease, updateLease, type LeaseField, type LeaseFormState, type TenantField } from "./actions";

type T = Messages["lease"];
// What the Documents section says (the documents' texts).
type FileLabels = Parameters<typeof useDocumentChanges>[1];
// refused: files that weren't added, with why (the lease itself was saved).
type LeaseState = LeaseFormState & { refused?: string[] };

// autoComplete off: the browser would otherwise offer the owner's own name and email for the tenant.
const TENANT_INPUTS: [TenantField, keyof T["fields"], InputProps][] = [
  ["tenantFirstName", "firstName", { required: true, autoComplete: "off" }],
  ["tenantLastName", "lastName", { required: true, autoComplete: "off" }],
  ["tenantPhone", "phone", { type: "tel", autoComplete: "off" }],
  ["tenantEmail", "email", { type: "email", autoComplete: "off" }],
  ["tenantOib", "oib", { inputMode: "numeric", autoComplete: "off" }],
];

const sectionClass = "flex flex-col gap-4 border-t border-rule pt-4 first:border-t-0 first:pt-0";

type Options = {
  // The saved lease when editing (its tenant rows are the tenant ids); nothing for a new lease.
  initial?: LeaseFormState;
  // "Starting rent" when editing, since later rent changes have their own dialog.
  rentLabel?: string;
  // Also ask for the current lease's last day (a new lease while that one runs until further notice).
  previousEnd?: boolean;
  // Also show the day the deposit was paid, to correct it (editing a lease).
  depositPaid?: boolean;
  // A running lease's Rent section (RentHistory), after its terms.
  rents?: ReactNode;
  // A current or future lease's documents, for the Documents section at the foot of its Edit.
  documents?: SectionDocument[];
};

// A lease in a dialog over the Lease & rent tab: Add new lease, or a current or future lease's Edit (leaseId, with
// load: its saved values, fetched when the dialog opens). Terms (dates, notice, rent, deposit) and its tenants are
// saved together; the database refuses overlapping dates; its documents are added and removed once it is saved.
// footerStart: the lease's way out at the bottom left (Close lease, or Cancel lease for one that hasn't started).
export function LeaseDialog({ label, buttonClassName, t, files, propertyId, leaseId, load, footerStart, ...options }: Options & {
  label: ReactNode;
  buttonClassName: string;
  t: T;
  files: FileLabels;
  propertyId: string;
  leaseId?: string;
  load?: () => Promise<LeaseFormState | null>;
  footerStart?: ReactNode;
}) {
  const action = leaseId ? updateLease.bind(null, propertyId, leaseId) : createLease.bind(null, propertyId);
  return (
    <DialogButton label={label} buttonClassName={buttonClassName} title={leaseId ? t.editTitle : t.newTitle} width="max-w-4xl" footerStart={footerStart}>
      {load ? (
        <SavedLeaseForm load={load} action={action} t={t} files={files} propertyId={propertyId} leaseId={leaseId} {...options} />
      ) : (
        <LeaseForm action={action} t={t} files={files} propertyId={propertyId} leaseId={leaseId} {...options} />
      )}
    </DialogButton>
  );
}

// The Edit form once the saved lease is in; null back means it can no longer change (ended meanwhile, archived).
function SavedLeaseForm({ load, ...form }: Parameters<typeof LeaseForm>[0] & { load: () => Promise<LeaseFormState | null> }) {
  const { common } = useAppSettings();
  const [initial, setInitial] = useState<LeaseFormState | null | "failed">(null);
  useEffect(() => {
    let live = true;
    load().then(
      (saved) => live && setInitial(saved ?? "failed"),
      () => live && setInitial("failed"),
    );
    return () => {
      live = false;
    };
  }, [load]);
  if (initial === "failed") return <p role="alert" className={errorTextClass}>{common.errorTitle}</p>;
  if (!initial) return <p className="text-sm text-muted">{common.loading}</p>;
  return <LeaseForm {...form} initial={initial} />;
}

function LeaseForm({ action, initial = {}, t, files: fileLabels, propertyId, leaseId, rentLabel = t.fields.rent, previousEnd = false, depositPaid = false, rents, documents }: Options & {
  action: (state: LeaseFormState, formData: FormData) => Promise<LeaseFormState>;
  t: T;
  files: FileLabels;
  propertyId: string;
  leaseId?: string;
}) {
  const symbol = useCurrencySymbol();
  const docs = useDocumentChanges(propertyId, fileLabels);
  // shortcut: once the lease is saved, a second Save (after a file failed) only adds the files still picked, as its new
  // tenants have no ids on screen and would be added twice; send the lease again once the saved ids come back.
  const saved = useRef(false);
  const save = async (state: LeaseState, formData: FormData): Promise<LeaseState> => {
    const result = saved.current ? { ...state, done: true } : await action(state, formData);
    if (!result.done || !leaseId || !documents) return result;
    saved.current = true;
    const refused = await docs.apply({ leaseId });
    return refused.length === 0 ? result : { ...result, done: false, refused };
  };
  const [state, formAction, pending] = useActionState<LeaseState, FormData>(save, initial);
  useCloseWhenDone(state);
  const id = useId(); // Add and Edit dialogs can be on one page
  const [rows, setRows] = useState(initial.rows ?? ["new"]); // a key per tenant row on screen
  const [removed, setRemoved] = useState<string[]>([]); // saved tenants taken off the lease, sent on save
  const message = (key: string) => {
    const error = state.errors?.[key];
    return error && t.errors[error];
  };
  const leaseInput = (name: LeaseField, label: string, props: InputProps & { hint?: string } = {}) => (
    <Field id={`${id}-${name}`} name={name} label={label} defaultValue={state.values?.[name] ?? ""} error={message(name)} {...props} />
  );
  const dateInput = (name: LeaseField, label: string, props: { hint?: string; required?: boolean } = {}) => (
    <DateField id={`${id}-${name}`} name={name} label={label} defaultValue={state.values?.[name] ?? ""} error={message(name)} {...props} />
  );

  return (
    <form noValidate action={formAction} className="flex flex-col gap-4">
      <section className={sectionClass}>
        <h3 className="font-semibold">{t.terms}</h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {dateInput("startDate", t.fields.startDate, { required: true })}
          {dateInput("endDate", t.fields.endDate, { hint: t.endDateHint })}
          {leaseInput("noticeMonths", t.fields.noticeMonths, { inputMode: "numeric" })}
          {leaseInput("rent", `${rentLabel} (${symbol})`, { inputMode: "decimal", required: true })}
          {leaseInput("deposit", `${t.fields.deposit} (${symbol})`, { inputMode: "decimal" })}
          {depositPaid && dateInput("depositPaidOn", t.fields.depositPaidOn, { hint: t.depositPaidOnHint })}
          {previousEnd && dateInput("previousEnd", t.previousEnd, { required: true, hint: t.previousEndHint })}
        </div>
        {/* The rent's due day, as a rented home's on Housing (Rent received and Needs attention go by it). */}
        <DayPicker name="dueDay" legend={t.dueLegend} picked={state.values?.dueDay ?? ""} hint={t.dueHint} lastLabel={t.lastDayOfMonth} error={message("dueDay")} />
      </section>
      {rents}

      <section className={sectionClass}>
        <h3 className="font-semibold">{t.tenants}</h3>
        {rows.map((key, position) => {
          const i = state.rows?.indexOf(key) ?? -1; // where this row was in the last submit, if it was there
          const tenantId = state.tenants?.[i]?.tenantId ?? "";
          return (
            <fieldset key={key} className="flex flex-col gap-3 rounded-3xl border border-line p-4">
              <legend className="px-1 text-sm font-semibold">{t.tenant.replace("{n}", String(position + 1))}</legend>
              <input type="hidden" name="tenantRow" value={key} />
              <input type="hidden" name="tenantId" value={tenantId} />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {TENANT_INPUTS.map(([name, label, props]) => (
                  <Field
                    key={name}
                    id={`${id}-tenant-${key}-${label}`}
                    name={name}
                    label={t.fields[label]}
                    defaultValue={state.tenants?.[i]?.[name] ?? ""}
                    error={message(`tenant.${i}.${label}`)}
                    {...props}
                  />
                ))}
              </div>
              {rows.length > 1 && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    setRows(rows.filter((k) => k !== key));
                    if (tenantId) setRemoved([...removed, tenantId]);
                  }}
                  className={`${secondaryButtonClass} self-start`}
                >
                  {t.removeTenant}
                </button>
              )}
            </fieldset>
          );
        })}
        {removed.map((tenantId) => (
          <input key={tenantId} type="hidden" name="removedTenant" value={tenantId} />
        ))}
        {state.errors?.tenants && <p className={errorTextClass}>{message("tenants")}</p>}
        <button type="button" disabled={pending} onClick={() => setRows([...rows, String(Date.now())])} className={`${secondaryButtonClass} self-start`}>
          {t.addTenant}
        </button>
      </section>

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
      <DialogFooter failed={state.failed && t[state.failed]} pending={pending} save={t.save} cancel={t.cancel} />
    </form>
  );
}
