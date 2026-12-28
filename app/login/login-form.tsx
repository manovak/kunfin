"use client";

import { useActionState, useState, type ReactNode } from "react";
import { CodeField } from "@/components/code-field";
import type { Messages } from "@/lib/i18n/en";
import { buttonClass, cardClass, errorTextClass, inputClass, labelClass, pageTitleClass, textLinkClass, warningClass } from "@/lib/ui";
import { signIn, signInCode, type CodeKind } from "./actions";

// The sign-in card: email and password, then, for those who turned on two-step sign-in, the code in the same card
// (the app's code, a backup code, or an administrator's setup code), with Back to sign in under it. heading: the
// owners' company and the notes the page shows above the form (password changed, account deleted).
export function LoginForm({ t, heading }: { t: Messages["login"]; heading: ReactNode }) {
  const [round, setRound] = useState(0); // Back to sign in starts again with a fresh form
  const [email, setEmail] = useState<string>();
  return <PasswordStep key={round} t={t} heading={heading} email={email} back={(typed) => (setEmail(typed), setRound((n) => n + 1))} />;
}

function PasswordStep({ t, heading, email, back }: { t: Messages["login"]; heading: ReactNode; email?: string; back: (email?: string) => void }) {
  const [state, action, pending] = useActionState(signIn, { email });
  if (state.twoStep) return <CodeStep t={t} email={state.email ?? ""} back={() => back(state.email)} />;
  return (
    <div className={`${cardClass} w-full max-w-sm`}>
      <div className="flex flex-col gap-1">
        <h1 className={pageTitleClass}>{t.title}</h1>
        {heading}
      </div>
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
        <button type="submit" disabled={pending} className={`${buttonClass} w-full`}>
          {t.submit}
        </button>
      </form>
    </div>
  );
}

function CodeStep({ t, email, back }: { t: Messages["login"]; email: string; back: () => void }) {
  const [kind, setKind] = useState<CodeKind>("app");
  return (
    <>
      <CodeForm key={kind} t={t} kind={kind} email={email} pick={setKind} />
      <button type="button" onClick={back} className={`${textLinkClass} text-sm`}>
        ‹ {t.code.back}
      </button>
    </>
  );
}

// One way of the code step; a fresh form (no old error) each time the way changes.
function CodeForm({ t, kind, email, pick }: { t: Messages["login"]; kind: CodeKind; email: string; pick: (kind: CodeKind) => void }) {
  const [state, action, pending] = useActionState(signInCode, {});
  const c = t.code;
  const words = c[kind];
  const error = state.error === "invalid" ? words.invalid : state.error === "notAdmin" ? c.setup.notAdmin : state.error ? c[state.error] : null;
  const switchTo = (other: CodeKind, label: string) => (
    <button type="button" onClick={() => pick(other)} className={`${textLinkClass} self-center text-sm`}>
      {label}
    </button>
  );
  return (
    <div className={`${cardClass} w-full max-w-sm`}>
      <div className="flex flex-col gap-1">
        <h1 className={pageTitleClass}>{words.title}</h1>
        <p className="text-muted">{kind === "app" ? c.app.lead.replace("{email}", email) : words.lead}</p>
      </div>
      <form noValidate action={action} className="flex flex-col gap-4">
        <input type="hidden" name="kind" value={kind} />
        {kind === "app" ? (
          <CodeField name="code" label={c.app.label} hint={c.app.hint} invalid={state.error === "invalid"} focus />
        ) : (
          <label className={labelClass}>
            {words.label}
            <input
              name="code"
              type={kind === "setup" ? "password" : "text"}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              aria-invalid={state.error === "invalid"}
              className={`${inputClass} ${kind === "backup" ? "font-mono" : ""}`}
            />
            {kind === "backup" && <span className="text-sm font-normal text-muted">{c.backup.hint}</span>}
          </label>
        )}
        {kind === "setup" && <p className={warningClass}>{c.setup.warning}</p>}
        {error && (
          <p role="alert" className={errorTextClass}>
            {error}
          </p>
        )}
        <button type="submit" disabled={pending} className={`${buttonClass} w-full`}>
          {t.submit}
        </button>
      </form>
      {kind === "app" ? switchTo("backup", c.app.other) : kind === "backup" ? switchTo("app", c.backup.other) : switchTo("backup", c.setup.other)}
      {kind === "backup" && (
        <p className="border-t border-rule pt-4 text-sm text-muted">
          {c.backup.lost} {c.backup.admin}{" "}
          <button type="button" onClick={() => pick("setup")} className={textLinkClass}>
            {c.backup.useSetup}
          </button>
        </p>
      )}
    </div>
  );
}
