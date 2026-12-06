"use client";

import { useActionState, useState } from "react";
import { PasswordField, StrengthMeter } from "@/app/(settings)/settings/account/settings-forms";
import type { Messages } from "@/lib/i18n/en";
import { buttonClass, errorTextClass } from "@/lib/ui";
import type { ResetState } from "./actions";

// A new password with its strength, and again; then Save and sign in (as joining does, without the name).
export function ResetForm({ t, account, action, email }: {
  t: Messages["reset"];
  account: Messages["settings"];
  action: (state: ResetState, formData: FormData) => Promise<ResetState>;
  email: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [password, setPassword] = useState("");
  const error = state.error === "passwordTooShort" || state.error === "passwordMismatch" ? account[state.error] : state.error && t[state.error];
  return (
    <form noValidate action={formAction} className="flex flex-col gap-4">
      <input type="email" name="email" value={email} autoComplete="username" readOnly hidden />
      <div className="flex flex-col gap-2">
        <PasswordField t={account} name="password" label={account.newPassword} autoComplete="new-password" onChange={setPassword} />
        <StrengthMeter t={account} password={password} own={[email]} />
      </div>
      <PasswordField t={account} name="confirm" label={account.confirmPassword} autoComplete="new-password" />
      {error && (
        <p role="alert" className={errorTextClass}>
          {error}
        </p>
      )}
      <button type="submit" disabled={pending} className={buttonClass}>
        {t.save}
      </button>
      <p className="text-sm text-muted">{t.others}</p>
    </form>
  );
}
