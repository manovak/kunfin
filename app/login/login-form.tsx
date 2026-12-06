"use client";

import { useActionState } from "react";
import type { Messages } from "@/lib/i18n/en";
import { buttonClass, errorTextClass, inputClass, labelClass } from "@/lib/ui";
import { signIn } from "./actions";

export function LoginForm({ t }: { t: Messages["login"] }) {
  const [state, action, pending] = useActionState(signIn, {});
  return (
    <form noValidate action={action} className="flex flex-col gap-4">
      <label className={labelClass}>
        {t.email}
        <input name="email" type="email" autoComplete="email" required defaultValue={state.email} className={inputClass} />
      </label>
      <label className={labelClass}>
        {t.password}
        <input name="password" type="password" autoComplete="current-password" required className={inputClass} />
      </label>
      {state.error && (
        <p role="alert" className={errorTextClass}>
          {t[state.error]}
        </p>
      )}
      <button type="submit" disabled={pending} className={buttonClass}>
        {t.submit}
      </button>
    </form>
  );
}
