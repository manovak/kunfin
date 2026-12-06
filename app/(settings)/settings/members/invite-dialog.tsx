"use client";

import { useActionState, useState } from "react";
import { DialogButton, DialogFooter, useCloseWhenDone } from "@/components/dialog";
import { Field, SelectBox } from "@/components/form-parts";
import { CheckIcon, PlusIcon } from "@/components/icons";
import type { Messages } from "@/lib/i18n/en";
import { ROLES } from "@/lib/roles";
import {
  buttonClass,
  buttonRowClass,
  errorTextClass,
  inputClass,
  roleSelectClass,
  rowClass,
  secondaryButtonClass,
  segmentClass,
  segmentedClass,
  smallButtonClass,
} from "@/lib/ui";
import { inviteSomeone, type InviteState } from "./actions";

type Props = { t: Messages["settings"]; common: Messages["common"]; companies: { id: string; name: string }[]; canInviteAdmin: boolean };

// Invite (with the plus icon, as every add button): an email, a name to start with, administrator (administrators
// only) or a role in each company you own; then the link to send, with Copy.
export function InviteDialog(props: Props) {
  const m = props.t.members;
  return (
    <DialogButton
      label={
        <>
          <PlusIcon />
          {m.invite}
        </>
      }
      buttonClassName={`${buttonClass} inline-flex items-center gap-2`}
      title={m.inviteTitle}
      subtitle={m.inviteHint}
      width="max-w-lg"
    >
      <InviteForm {...props} />
    </DialogButton>
  );
}

function InviteForm({ t, common, companies, canInviteAdmin }: Props) {
  const m = t.members;
  const [state, action, pending] = useActionState<InviteState, FormData>(inviteSomeone, {});
  const [admin, setAdmin] = useState(false);
  const [copied, setCopied] = useState(false);
  const [done, setDone] = useState(false);
  useCloseWhenDone({ done });
  if (state.link) {
    const link = state.link;
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted">{m.linkReady}</p>
        <input readOnly value={link} aria-label={m.copy} onFocus={(event) => event.target.select()} className={inputClass} />
        <div className={buttonRowClass}>
          <button
            type="button"
            className={`${secondaryButtonClass} inline-flex items-center justify-center gap-1.5`}
            onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}
          >
            {copied ? (
              <>
                <CheckIcon />
                {m.copied}
              </>
            ) : (
              m.copy
            )}
          </button>
          <button type="button" className={buttonClass} onClick={() => setDone(true)}>
            {m.done}
          </button>
        </div>
      </div>
    );
  }
  return (
    <form noValidate action={action} className="flex flex-col gap-4">
      <Field id="invite-email" name="email" type="email" label={m.email} defaultValue={state.values?.email} autoComplete="off" required error={state.error === "email" ? m.inviteErrors.email : undefined} />
      <Field id="invite-name" name="name" label={m.name} hint={m.nameHint} defaultValue={state.values?.name} maxLength={100} autoComplete="off" />
      {canInviteAdmin && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">{m.access}</legend>
          <div className={segmentedClass}>
            <label className={segmentClass}>
              <input type="radio" name="access" value="" checked={!admin} onChange={() => setAdmin(false)} className="sr-only" />
              {m.inCompanies}
            </label>
            <label className={segmentClass}>
              <input type="radio" name="access" value="admin" checked={admin} onChange={() => setAdmin(true)} className="sr-only" />
              {t.roles.admin}
            </label>
          </div>
          {admin && <p className="text-sm text-muted">{m.adminHint}</p>}
        </fieldset>
      )}
      {!admin && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">{m.companiesLabel}</legend>
          {companies.map((company) => (
            <div key={company.id} className={`flex items-center justify-between gap-3 ${rowClass}`}>
              <span className="min-w-0 truncate font-medium">{company.name}</span>
              <input type="hidden" name="company" value={company.id} />
              <RoleSelect name={`role-${company.id}`} label={company.name} t={t} />
            </div>
          ))}
          {state.error === "access" && (
            <p role="alert" className={errorTextClass}>
              {m.inviteErrors.access}
            </p>
          )}
        </fieldset>
      )}
      <DialogFooter failed={state.error === "failed" ? m.inviteErrors.failed : undefined} pending={pending} save={m.inviteSave} cancel={common.cancel} />
    </form>
  );
}

// A company's role picker in the invite, coloured like the grid's as it changes.
function RoleSelect({ name, label, t }: { name: string; label: string; t: Messages["settings"] }) {
  const [role, setRole] = useState("");
  return (
    <SelectBox name={name} value={role} onChange={(event) => setRole(event.target.value)} aria-label={label} className={roleSelectClass(role)}>
      <option value="">{t.members.noAccess}</option>
      {ROLES.map((r) => (
        <option key={r} value={r}>
          {t.roles[r]}
        </option>
      ))}
    </SelectBox>
  );
}

// Waiting to join: only the link's hash is kept, so Copy new link makes a new link (the old one stops working) and
// copies it; when that fails (no link made, or the clipboard refused), it says so under the buttons. make: the action
// that makes it (an invite's newInviteLink, or a person's newSignInLink in their Edit).
export function CopyNewLink({ make, label, copiedLabel, failedLabel }: { make: () => Promise<string | null>; label: string; copiedLabel: string; failedLabel: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <span className="flex flex-col items-end gap-1">
      <button
        type="button"
        className={`${smallButtonClass} inline-flex items-center gap-1.5`}
        onClick={async () => {
          const link = await make();
          if (!link) return setState("failed");
          await navigator.clipboard.writeText(link).then(
            () => setState("copied"),
            () => setState("failed"),
          );
        }}
      >
        {state === "copied" ? (
          <>
            <CheckIcon />
            {copiedLabel}
          </>
        ) : (
          label
        )}
      </button>
      {state === "failed" && (
        <span role="alert" className={errorTextClass}>
          {failedLabel}
        </span>
      )}
    </span>
  );
}
