"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Field } from "@/components/form-parts";
import type { Messages } from "@/lib/i18n/en";
import { buttonClass, errorTextClass, secondaryButtonClass, wizardButtonRowClass } from "@/lib/ui";
import { createAccount, createCompany, enterCode, type AccountState, type CodeState, type CompanyState } from "./actions";

type T = Messages["setup"];

// The setup wizard's three forms (app/setup/page.tsx): the setup code, your account, the first company. Each keeps
// what was typed after an error (but never a password or the code).

export function CodeForm({ t }: { t: T }) {
  const [state, action, pending] = useActionState<CodeState, FormData>(enterCode, {});
  return (
    <form noValidate action={action} className="flex flex-col gap-5">
      <Field
        id="setup-code"
        name="code"
        type="password"
        label={t.code.label}
        required
        autoComplete="off"
        hint={t.code.hint}
        error={state.error ? t.code[state.error] : undefined}
      />
      <div className={wizardButtonRowClass}>
        <Link href="/setup" className={`${secondaryButtonClass} inline-flex items-center justify-center`}>
          {t.back}
        </Link>
        <button type="submit" disabled={pending} className={buttonClass}>
          {t.next}
        </button>
      </div>
    </form>
  );
}

export function AccountForm({ t }: { t: T }) {
  const [state, action, pending] = useActionState<AccountState, FormData>(createAccount, {});
  const a = t.account;
  const error = (field: "name" | "email" | "password" | "confirm") => {
    const e = state.error;
    if (!e) return undefined;
    if (field === "name" && (e === "nameRequired" || e === "nameTooLong")) return a[e];
    if (field === "email" && e === "emailInvalid") return a[e];
    if (field === "password" && e === "passwordTooShort") return a[e];
    if (field === "confirm" && e === "passwordMismatch") return a[e];
    return undefined;
  };
  return (
    <form noValidate action={action} className="flex flex-col gap-5">
      <Field id="setup-name" name="name" label={a.name} required maxLength={100} autoComplete="name" defaultValue={state.name} error={error("name")} />
      <Field id="setup-email" name="email" type="email" label={a.email} required autoComplete="email" hint={a.emailHint} defaultValue={state.email} error={error("email")} />
      <Field id="setup-password" name="password" type="password" label={a.password} required autoComplete="new-password" hint={a.passwordHint} error={error("password")} />
      <Field id="setup-confirm" name="confirm" type="password" label={a.confirm} required autoComplete="new-password" error={error("confirm")} />
      {state.error === "failed" && (
        <p role="alert" className={errorTextClass}>
          {a.failed}
        </p>
      )}
      <div className={wizardButtonRowClass}>
        <Link href="/setup?step=code" className={`${secondaryButtonClass} inline-flex items-center justify-center`}>
          {t.back}
        </Link>
        <button type="submit" disabled={pending} className={buttonClass}>
          {t.next}
        </button>
      </div>
    </form>
  );
}

export function CompanyForm({ t }: { t: T }) {
  const [state, action, pending] = useActionState<CompanyState, FormData>(createCompany, {});
  const c = t.company;
  return (
    <form noValidate action={action} className="flex flex-col gap-5">
      <Field
        id="setup-company"
        name="name"
        label={c.name}
        required
        maxLength={100}
        autoComplete="organization"
        defaultValue={state.name}
        error={state.error === "required" || state.error === "tooLong" ? c[state.error] : undefined}
      />
      {state.error === "failed" && (
        <p role="alert" className={errorTextClass}>
          {c.failed}
        </p>
      )}
      <div className={wizardButtonRowClass}>
        <Link href="/setup?step=backup" className={`${secondaryButtonClass} inline-flex items-center justify-center`}>
          {t.back}
        </Link>
        <button type="submit" disabled={pending} className={buttonClass}>
          {c.create}
        </button>
      </div>
    </form>
  );
}
