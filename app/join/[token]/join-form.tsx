"use client";

import { useActionState, useState } from "react";
import { PasswordField, StrengthMeter } from "@/app/(settings)/settings/account/settings-forms";
import { Field } from "@/components/form-parts";
import type { Messages } from "@/lib/i18n/en";
import { buttonClass, errorTextClass } from "@/lib/ui";
import type { JoinState } from "./actions";

// Your name (the invite's, to change), a password with its strength, and again; then Join.
export function JoinForm({ t, account, action, email, name }: {
  t: Messages["join"];
  account: Messages["settings"];
  action: (state: JoinState, formData: FormData) => Promise<JoinState>;
  email: string;
  name: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [password, setPassword] = useState("");
  const error = state.error === "passwordTooShort" || state.error === "passwordMismatch" ? account[state.error] : state.error && t[state.error];
  return (
    <form noValidate action={formAction} className="flex flex-col gap-4">
      <Field id="join-name" name="name" label={t.name} defaultValue={name} maxLength={100} autoComplete="name" />
      <input type="email" name="email" value={email} autoComplete="username" readOnly hidden />
      <div className="flex flex-col gap-2">
        <PasswordField t={account} name="password" label={account.newPassword} autoComplete="new-password" onChange={setPassword} />
        <StrengthMeter t={account} password={password} own={[name, email]} />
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
    </form>
  );
}
