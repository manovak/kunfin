"use client";

import { useActionState, useId, useState, useTransition } from "react";
import { DialogButton, DialogFooter, useCloseWhenDone } from "@/components/dialog";
import { Field } from "@/components/form-parts";
import { CheckIcon, EyeIcon } from "@/components/icons";
import type { Messages } from "@/lib/i18n/en";
import { languageNames, type Locale } from "@/lib/i18n/locale";
import { passwordStrength } from "@/lib/password";
import type { Motion, Theme } from "@/lib/validate";
import {
  dangerButtonClass,
  errorTextClass,
  inputClass,
  labelClass,
  okTextClass,
  roundButtonClass,
  segmentClass,
  segmentedClass,
  sectionTitleClass,
  settingLabelClass,
  settingRowClass,
  smallButtonClass,
  warningClass,
} from "@/lib/ui";
import {
  changeEmail,
  changePassword,
  deleteMyAccount,
  savePreference,
  updateName,
  type DeleteState,
  type EmailState,
  type NameState,
  type PasswordState,
  type Preference,
} from "./actions";

type Settings = Messages["settings"];
type Common = Messages["common"];

const THEMES: Theme[] = ["system", "light", "dark"];
const MOTIONS: Motion[] = ["system", "less"];
const LEVELS = ["weak", "fair", "good", "strong"] as const;

// Name → Edit: your name in a dialog.
export function NameDialog({ t, common, name }: { t: Settings; common: Common; name: string }) {
  return (
    <DialogButton label={common.edit} buttonClassName={smallButtonClass} title={t.name} subtitle={t.nameHint} width="max-w-md">
      <NameForm t={t} common={common} name={name} />
    </DialogButton>
  );
}

function NameForm({ t, common, name }: { t: Settings; common: Common; name: string }) {
  const [state, action, pending] = useActionState<NameState, FormData>(updateName, {});
  useCloseWhenDone(state);
  return (
    <form noValidate action={action} className="flex flex-col gap-4">
      <Field
        id="member-name"
        name="name"
        label={t.name}
        defaultValue={state.name ?? name}
        maxLength={100}
        autoComplete="name"
        error={state.error === "nameTooLong" ? t.nameTooLong : undefined}
      />
      <DialogFooter failed={state.error === "saveFailed" ? t.saveFailed : undefined} pending={pending} save={common.save} cancel={common.cancel} />
    </form>
  );
}

// Email → Edit: the new email twice and your password; a red note to check it for typos (no test message yet), and
// that the other devices are signed out.
export function EmailDialog({ t, common }: { t: Settings; common: Common }) {
  return (
    <DialogButton label={common.edit} buttonClassName={smallButtonClass} title={t.changeEmail} width="max-w-md">
      <EmailForm t={t} common={common} />
    </DialogButton>
  );
}

function EmailForm({ t, common }: { t: Settings; common: Common }) {
  const [state, action, pending] = useActionState<EmailState, FormData>(changeEmail, {});
  useCloseWhenDone(state);
  const email = { type: "email", maxLength: 254, autoCapitalize: "none", spellCheck: false } as const;
  return (
    <form noValidate action={action} className="flex flex-col gap-4">
      <Field id="new-email" name="email" label={t.newEmail} defaultValue={state.email} autoComplete="email" {...email} />
      <Field id="confirm-email" name="confirm" label={t.confirmEmail} defaultValue={state.confirm} autoComplete="off" {...email} />
      <PasswordField t={t} name="password" label={t.currentPassword} autoComplete="current-password" />
      <p className={warningClass}>
        <b className="font-semibold">{t.emailWarningTitle}</b>
        {t.emailWarning}
      </p>
      <DialogFooter failed={state.error && t[state.error]} pending={pending} save={t.changeEmail} cancel={common.cancel} />
    </form>
  );
}

// Password → Change: the current password, the new one with its strength, and again; a red note that every device,
// this one too, is signed out afterwards. own: your name and email, which the meter warns about.
export function PasswordDialog({ t, common, own }: { t: Settings; common: Common; own: string[] }) {
  return (
    <DialogButton label={t.change} buttonClassName={smallButtonClass} title={t.changePassword} width="max-w-md">
      <PasswordForm t={t} common={common} own={own} />
    </DialogButton>
  );
}

function PasswordForm({ t, common, own }: { t: Settings; common: Common; own: string[] }) {
  const [state, action, pending] = useActionState<PasswordState, FormData>(changePassword, {});
  const [password, setPassword] = useState("");
  return (
    <form noValidate action={action} className="flex flex-col gap-4">
      <PasswordField t={t} name="current" label={t.currentPassword} autoComplete="current-password" />
      <div className="flex flex-col gap-2">
        <PasswordField t={t} name="password" label={t.newPassword} autoComplete="new-password" onChange={setPassword} />
        <StrengthMeter t={t} password={password} own={own} />
      </div>
      <PasswordField t={t} name="confirm" label={t.confirmPassword} autoComplete="new-password" />
      <p className={warningClass}>
        <b className="font-semibold">{t.signOutWarningTitle}</b>
        {t.signOutWarning}
      </p>
      <DialogFooter failed={state.error && t[state.error]} pending={pending} save={t.changePassword} cancel={common.cancel} />
    </form>
  );
}

// Delete my account → a window: what happens (a red box), your password, and a red Delete my account. The page shows
// it only when you may (deleteRefusal); after the delete the action sends you to the sign-in page.
export function DeleteAccountDialog({ t, common }: { t: Settings; common: Common }) {
  return (
    <DialogButton label={t.deleteAccount.title} buttonClassName={dangerButtonClass} title={t.deleteAccount.title} width="max-w-md">
      <DeleteAccountForm t={t} common={common} />
    </DialogButton>
  );
}

function DeleteAccountForm({ t, common }: { t: Settings; common: Common }) {
  const [state, action, pending] = useActionState<DeleteState, FormData>(deleteMyAccount, {});
  const d = t.deleteAccount;
  const failed = state.error === "currentWrong" ? t.passwordWrong : state.error ? d.deleteFailed : undefined;
  return (
    <form noValidate action={action} className="flex flex-col gap-4">
      <div className={warningClass}>
        {d.what.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      <PasswordField t={t} name="password" label={d.password} autoComplete="current-password" />
      <DialogFooter failed={failed} pending={pending} save={d.title} cancel={common.cancel} danger />
    </form>
  );
}

// A password field with an eye to show what was typed (fewer typos when it has to be typed twice).
export function PasswordField({ t, name, label, autoComplete, onChange }: { t: Settings; name: string; label: string; autoComplete: string; onChange?: (value: string) => void }) {
  const [shown, setShown] = useState(false);
  const id = useId();
  return (
    <div className={labelClass}>
      <label htmlFor={id}>{label}</label>
      <span className="relative flex">
        <input
          id={id}
          name={name}
          type={shown ? "text" : "password"}
          autoComplete={autoComplete}
          onChange={onChange && ((event) => onChange(event.target.value))}
          className={`${inputClass} w-full pr-12`}
        />
        <button
          type="button"
          onClick={() => setShown((value) => !value)}
          aria-label={shown ? t.hidePassword : t.showPassword}
          aria-pressed={shown}
          className={`${roundButtonClass} absolute top-0.5 right-0.5 text-muted hover:text-ink`}
        >
          <EyeIcon />
        </button>
      </span>
    </div>
  );
}

// Four bars and a line under the new password: how strong it looks (lib/password.ts), and what would make it
// stronger. Advice only; the one rule is 8 characters.
export function StrengthMeter({ t, password, own }: { t: Settings; password: string; own: string[] }) {
  const { level, tooShort, common, hasName } = passwordStrength(password, own);
  const s = t.strength;
  const note = tooShort ? s.tooShort : common ? s.common : hasName ? s.hasName : level < 4 ? s.tip : "";
  return (
    <div className="flex flex-col gap-1.5">
      <div aria-hidden="true" className="grid grid-cols-4 gap-1">
        {LEVELS.map((name, i) => (
          <span key={name} className={`h-1.5 rounded-full ${level > i ? (level === 1 ? "bg-danger" : "bg-brand") : "bg-line"}`} />
        ))}
      </div>
      <p aria-live="polite" className="text-sm text-muted">
        {level === 0 ? (
          s.tip
        ) : (
          <>
            <b className="font-semibold text-ink">{s.levels[LEVELS[level - 1]]}</b> · {s.characters.replace("{n}", String([...password].length))}
            {note && `. ${note}`}
          </>
        )}
      </p>
    </div>
  );
}

export type Status = "idle" | "saved" | "failed";
type Choice = { value: string; label: string };

// A preference saved the moment it is picked (no Save button); its card's header says "Saved" or the error.
function usePreferenceSave() {
  const [status, setStatus] = useState<Status>("idle");
  const [, startSaving] = useTransition();
  const save = (key: Preference, value: string) =>
    startSaving(async () => {
      setStatus((await savePreference(key, value)) ? "saved" : "failed");
    });
  return { status, save };
}

// A preferences card's title, with "Saved" (or the error) on its right, announced (also Settings → Calendar's cards).
export function PreferenceHeader({ id, title, status, t, common }: { id: string; title: string; status: Status; t: Settings; common: Common }) {
  return (
    <div className="flex min-h-10 items-center justify-between gap-3">
      <h2 id={id} className={sectionTitleClass}>
        {title}
      </h2>
      <p role="status" className={status === "failed" ? errorTextClass : `${okTextClass} flex items-center gap-1.5`}>
        {status === "saved" && (
          <>
            <CheckIcon />
            {common.saved}
          </>
        )}
        {status === "failed" && t.saveFailed}
      </p>
    </div>
  );
}

// One preference's choices: radios drawn as a segmented pill, named by the legend (the text beside it is seen only, so
// screen readers don't hear the name twice).
function Choices({ name, label, options, picked, onPick, describedBy }: {
  name: Preference; label: string; options: Choice[]; picked: string; onPick: (value: string) => void; describedBy?: string;
}) {
  return (
    <fieldset aria-describedby={describedBy} className={`${segmentedClass} shrink-0`}>
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label key={option.value} className={segmentClass}>
          <input type="radio" name={name} value={option.value} defaultChecked={option.value === picked} onChange={() => onPick(option.value)} className="sr-only" />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}

// Preferences: language and appearance, the name on the left like the cards above.
export function Preferences({ t, common, locale, theme }: { t: Settings; common: Common; locale: Locale; theme: Theme }) {
  const { status, save } = usePreferenceSave();
  const row = (name: "locale" | "theme", label: string, options: Choice[], picked: string) => (
    <div className={settingRowClass}>
      <span aria-hidden="true" className={settingLabelClass}>
        {label}
      </span>
      <Choices name={name} label={label} options={options} picked={picked} onPick={(value) => save(name, value)} />
    </div>
  );
  return (
    <section aria-labelledby="preferences" className="flex flex-col gap-1">
      <PreferenceHeader id="preferences" title={t.preferences} status={status} t={t} common={common} />
      {row(
        "locale",
        t.language,
        (Object.keys(languageNames) as Locale[]).map((code) => ({ value: code, label: languageNames[code] })),
        locale,
      )}
      {row("theme", t.appearance, THEMES.map((option) => ({ value: option, label: t.themes[option] })), theme)}
    </section>
  );
}

// Accessibility: keyboard shortcuts and motion, each its name in bold with a line under it and its choices on the right,
// centred on both lines (as Settings → Notifications' rows); on a phone the choices go under the text.
export function AccessibilityPreferences({ t, common, motion, shortcuts }: {
  t: Settings; common: Common; motion: Motion; shortcuts: boolean;
}) {
  const { status, save } = usePreferenceSave();
  const a = t.accessibility;
  const row = (name: "shortcuts" | "motion", label: string, hint: string, options: Choice[], picked: string) => (
    <div className={`${settingRowClass} py-4`}>
      <span aria-hidden="true" className="min-w-0 flex-1 basis-64">
        <span className="block font-semibold">{label}</span>
        <span id={`${name}-hint`} className="block text-sm text-muted">
          {hint}
        </span>
      </span>
      <Choices name={name} label={label} options={options} picked={picked} onPick={(value) => save(name, value)} describedBy={`${name}-hint`} />
    </div>
  );
  return (
    <section aria-labelledby="accessibility" className="flex flex-col gap-1">
      <PreferenceHeader id="accessibility" title={a.title} status={status} t={t} common={common} />
      {row(
        "shortcuts",
        a.shortcuts,
        a.shortcutsHint,
        (["on", "off"] as const).map((value) => ({ value, label: a.shortcutChoices[value] })),
        shortcuts ? "on" : "off",
      )}
      {row("motion", a.motion, a.motionHint, MOTIONS.map((value) => ({ value, label: a.motions[value] })), motion)}
    </section>
  );
}
