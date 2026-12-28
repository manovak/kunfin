"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { encode } from "uqr";
import { CodeField } from "@/components/code-field";
import { DialogButton, DialogDone, DialogFooter, useCloseDialogNow, useCloseWhenDone, useDialogBack } from "@/components/dialog";
import { CheckIcon } from "@/components/icons";
import type { Messages } from "@/lib/i18n/en";
import { buttonClass, errorTextClass, inputClass, labelClass, noteClass, secondaryButtonClass, smallButtonClass, warningClass } from "@/lib/ui";
import { confirmTwoStepSignIn, newBackupCodes, startTwoStepSignIn, turnOffTwoStepSignIn, type CodesState, type OffState, type StartState } from "./actions";
import { PasswordField } from "./settings-forms";

type Settings = Messages["settings"];
type Common = Messages["common"];

// My account → Two-step sign-in (the drafts of 28.12.2026): Turn on opens one window in three steps (password; scan
// the QR code or type the key, then the app's code; the backup codes), New backup codes and Turn off ask for the
// password first. email: the account the app shows; onlyAdmin: the codes' step warns the only administrator; hidden:
// it is on, so its button goes, while its window stays open on the backup codes until Done.
export function TurnOnTwoStep({ t, common, email, onlyAdmin, hidden }: { t: Settings; common: Common; email: string; onlyAdmin: boolean; hidden: boolean }) {
  const [step, setStep] = useState(1);
  const [uri, setUri] = useState("");
  const [codes, setCodes] = useState<string[]>([]);
  const s = t.twoStepping;
  return (
    <DialogButton
      label={s.turnOn}
      buttonClassName={hidden ? "hidden" : smallButtonClass}
      title={s.title}
      subtitle={s.steps[step - 1]}
      progress={{ step, of: 3 }}
      steady
      width="max-w-lg"
      onOpen={() => setStep(1)}
    >
      {step === 1 ? (
        <PasswordStep t={t} common={common} started={(started) => (setUri(started), setStep(2))} />
      ) : step === 2 ? (
        <ScanStep t={t} uri={uri} email={email} back={() => setStep(1)} confirmed={(made) => (setCodes(made), setStep(3))} />
      ) : (
        <CodesStep t={t} codes={codes} email={email} onlyAdmin={onlyAdmin} />
      )}
    </DialogButton>
  );
}

function PasswordStep({ t, common, started }: { t: Settings; common: Common; started: (uri: string) => void }) {
  const [state, action, pending] = useActionState<StartState, FormData>(startTwoStepSignIn, {});
  const s = t.twoStepping;
  useEffect(() => {
    if (state.uri) started(state.uri);
  }, [state, started]);
  return (
    <form noValidate action={action} className="flex flex-col gap-5">
      <p>{s.lead}</p>
      <p className="text-sm text-muted">{s.apps}</p>
      <PasswordField t={t} name="password" label={t.currentPassword} autoComplete="current-password" />
      <DialogFooter failed={state.error === "currentWrong" ? t.passwordWrong : state.error && s.failed} pending={pending} save={s.next} cancel={common.cancel} />
    </form>
  );
}

function ScanStep({ t, uri, email, back, confirmed }: { t: Settings; uri: string; email: string; back: () => void; confirmed: (codes: string[]) => void }) {
  const [state, action, pending] = useActionState<CodesState, FormData>(confirmTwoStepSignIn, {});
  const s = t.twoStepping;
  const account = `kunfin (${email})`;
  const key = new URL(uri).searchParams.get("secret") ?? "";
  useEffect(() => {
    if (state.codes) confirmed(state.codes);
  }, [state, confirmed]);
  return (
    <form noValidate action={action} className="flex flex-col gap-5">
      {/* A computer scans the QR code; on a phone the app is on this screen, so it opens the code there instead. */}
      <div className="hidden items-center gap-5 md:flex">
        <QrCode text={uri} label={s.qr} />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p>{s.scan}</p>
          <p className="text-sm text-muted">{s.adds.replace("{account}", account)}</p>
        </div>
      </div>
      <div className="flex flex-col gap-5 md:hidden">
        <p>{s.openLead.replace("{account}", account)}</p>
        <a href={uri} className={`${buttonClass} w-full`}>
          {s.open}
        </a>
      </div>
      <CopyField label={s.key} phoneLabel={s.keyPhone} value={key} t={t} />
      <p className="text-sm text-muted md:hidden">{s.otherPhone}</p>
      <div className="flex flex-col gap-1.5">
        <CodeField name="code" label={s.code} invalid={state.error === "wrongCode"} focus />
        {state.error === "wrongCode" && (
          <p role="alert" className={errorTextClass}>
            {s.wrongCode}
          </p>
        )}
      </div>
      <DialogFooter failed={state.error === "failed" ? s.failed : undefined} pending={pending} save={s.turnOn} cancel={s.back} back={back} />
    </form>
  );
}

// The backup codes, once: what they are for, the codes, Copy and Download. Done (and ×) close the window and refresh
// the page, whose row then says On.
function CodesStep({ t, codes, email, onlyAdmin }: { t: Settings; codes: string[]; email: string; onlyAdmin: boolean }) {
  const close = useCloseDialogNow();
  const router = useRouter();
  const finish = () => {
    close();
    router.refresh();
  };
  useDialogBack(finish);
  return (
    <>
      <CodesView t={t} codes={codes} email={email} onlyAdmin={onlyAdmin} />
      <DialogDone done={t.twoStepping.done} onDone={finish} />
    </>
  );
}

function CodesView({ t, codes, email, onlyAdmin }: { t: Settings; codes: string[]; email: string; onlyAdmin: boolean }) {
  const s = t.twoStepping;
  const text = [s.file.replace("{email}", email), "", ...codes].join("\n");
  const download = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    link.download = "kunfin-backup-codes.txt";
    link.click();
    URL.revokeObjectURL(link.href);
  };
  return (
    <div className="flex flex-col gap-5">
      <p className={noteClass}>
        <b className="font-semibold">{s.codesTitle}</b>
        {s.codesNote}
      </p>
      {onlyAdmin && (
        <p className={warningClass}>
          <b className="font-semibold">{s.onlyAdminTitle}</b>
          {s.onlyAdmin}
        </p>
      )}
      <ul className="grid grid-cols-2 gap-x-6 gap-y-2.5 rounded-2xl bg-surface-2 px-5 py-4 text-center font-mono">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="grid grid-cols-2 gap-2">
        <CopyButton text={codes.join("\n")} t={t} className={`${secondaryButtonClass} w-full`} />
        <button type="button" onClick={download} className={`${secondaryButtonClass} w-full`}>
          {s.download}
        </button>
      </div>
    </div>
  );
}

// New backup codes: the password, then the new codes in the same window.
export function NewBackupCodes({ t, common, email }: { t: Settings; common: Common; email: string }) {
  const [round, setRound] = useState(0);
  const s = t.twoStepping;
  return (
    <DialogButton label={s.newCodes} buttonClassName={smallButtonClass} title={s.newCodes} width="max-w-lg" onOpen={() => setRound((n) => n + 1)}>
      <NewCodesForm key={round} t={t} common={common} email={email} />
    </DialogButton>
  );
}

function NewCodesForm({ t, common, email }: { t: Settings; common: Common; email: string }) {
  const [state, action, pending] = useActionState<CodesState, FormData>(newBackupCodes, {});
  const s = t.twoStepping;
  if (state.codes) return <CodesStep t={t} codes={state.codes} email={email} onlyAdmin={false} />;
  return (
    <form noValidate action={action} className="flex flex-col gap-5">
      <p className={warningClass}>{s.renewWarning}</p>
      <PasswordField t={t} name="password" label={t.currentPassword} autoComplete="current-password" />
      <DialogFooter failed={state.error === "currentWrong" ? t.passwordWrong : state.error && s.failed} pending={pending} save={s.renewSubmit} cancel={common.cancel} />
    </form>
  );
}

// Turn off: the password, then sign-in asks for the password only.
export function TurnOffTwoStep({ t, common }: { t: Settings; common: Common }) {
  const s = t.twoStepping;
  return (
    <DialogButton label={s.turnOff} buttonClassName={smallButtonClass} title={s.offTitle} subtitle={s.offSubtitle} width="max-w-md">
      <TurnOffForm t={t} common={common} />
    </DialogButton>
  );
}

function TurnOffForm({ t, common }: { t: Settings; common: Common }) {
  const [state, action, pending] = useActionState<OffState, FormData>(turnOffTwoStepSignIn, {});
  const s = t.twoStepping;
  useCloseWhenDone(state);
  return (
    <form noValidate action={action} className="flex flex-col gap-5">
      <p className={warningClass}>{s.offWarning}</p>
      <PasswordField t={t} name="password" label={t.currentPassword} autoComplete="current-password" />
      <DialogFooter failed={state.error === "currentWrong" ? t.passwordWrong : state.error && s.failed} pending={pending} save={s.turnOff} cancel={common.cancel} danger />
    </form>
  );
}

// The authenticator key to copy (docs/ui.md, Codes): one read-only field and a 40 px Copy, as the calendar link.
function CopyField({ label, phoneLabel, value, t }: { label: string; phoneLabel: string; value: string; t: Settings }) {
  return (
    <div className={labelClass}>
      <label htmlFor="two-step-key">
        <span className="hidden md:inline">{label}</span>
        <span className="md:hidden">{phoneLabel}</span>
      </label>
      <div className="flex gap-2">
        <input id="two-step-key" readOnly value={value} onFocus={(e) => e.currentTarget.select()} className={`${inputClass} min-w-0 flex-1 font-mono text-sm`} />
        <CopyButton text={value} t={t} className={secondaryButtonClass} />
      </div>
    </div>
  );
}

function CopyButton({ text, t, className }: { text: string; t: Settings; className: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      },
      () => setCopied(false),
    );
  return (
    <>
      <button type="button" onClick={copy} className={`${className} inline-flex items-center gap-2`}>
        {copied && <CheckIcon />}
        {copied ? t.twoStepping.copied : t.twoStepping.copy}
      </button>
      <span role="status" className="sr-only">
        {copied ? t.twoStepping.copied : ""}
      </span>
    </>
  );
}

// The otpauth:// address as a QR code: dark squares on white in both themes (--qr-ink, --qr-paper), 168 px.
function QrCode({ text, label }: { text: string; label: string }) {
  const { data, size } = encode(text, { border: 0, ecc: "M" });
  const squares = data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join("");
  return (
    <div className="size-42 shrink-0 rounded-2xl border border-line bg-qr-paper p-2.5">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges" className="size-full fill-qr-ink">
        <path d={squares} />
      </svg>
    </div>
  );
}
