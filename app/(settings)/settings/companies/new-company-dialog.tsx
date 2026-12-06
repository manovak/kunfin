"use client";

import { useActionState } from "react";
import { DialogButton, DialogFooter, useCloseWhenDone } from "@/components/dialog";
import { Field } from "@/components/form-parts";
import type { Messages } from "@/lib/i18n/en";
import { buttonClass } from "@/lib/ui";
import { NAME_MAX } from "@/lib/validate";
import { addOrganization, type NewCompanyState } from "../actions";
import { PlusIcon } from "@/components/icons";

type T = Messages["settings"]["companyList"];

// New company (administrators; with the plus icon, as every add button): just its name; its logo and time zone are set in General. The button is Settings →
// Companies' unless given (the rail's +).
export function NewCompanyDialog({
  t,
  cancel,
  label,
  ariaLabel,
  buttonClassName = `${buttonClass} inline-flex items-center gap-2`,
}: {
  t: T;
  cancel: string;
  label?: string;
  ariaLabel?: string;
  buttonClassName?: string;
}) {
  return (
    <DialogButton
      label={
        label ?? (
          <>
            <PlusIcon />
            {t.add}
          </>
        )
      } ariaLabel={ariaLabel} buttonClassName={buttonClassName} title={t.addTitle} subtitle={t.addHint} width="max-w-md">
      <NewCompanyForm t={t} cancel={cancel} />
    </DialogButton>
  );
}

function NewCompanyForm({ t, cancel }: { t: T; cancel: string }) {
  const [state, action, pending] = useActionState<NewCompanyState, FormData>(addOrganization, {});
  useCloseWhenDone(state);
  const fieldError = state.error === "required" || state.error === "tooLong" ? t.errors[state.error] : undefined;
  const failed = state.error === "full" || state.error === "failed" ? t.errors[state.error] : undefined;
  return (
    <form noValidate action={action} className="flex flex-col gap-4">
      <Field id="company-name" name="name" label={t.name} required maxLength={NAME_MAX} defaultValue={state.name} autoComplete="organization" error={fieldError} />
      <DialogFooter failed={failed} pending={pending} save={t.save} cancel={cancel} />
    </form>
  );
}
