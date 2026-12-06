"use client";

import { useActionState, useState, type ReactNode } from "react";
import { DialogButton, DialogDone, DialogFooter } from "@/components/dialog";
import { Field, RequiredMark } from "@/components/form-parts";
import { FEEDBACK_EMAIL, FEEDBACK_KINDS, feedbackMail, parseFeedback, TEXT_MAX, TITLE_MAX, type FeedbackErrors, type FeedbackKind } from "@/lib/feedback";
import type { Messages } from "@/lib/i18n/en";
import { errorTextClass, inputClass, labelClass, okTextClass, segmentClass, segmentedClass, tagClass, warningClass } from "@/lib/ui";

type T = Messages["feedback"];
type FeedbackState = { done?: boolean; errors?: FeedbackErrors; values?: Record<string, string> };

// Send feedback (the canvas's feedback window, 14.11.2026): the warning about tenants' details first, Problem | Idea
// (kind: the one the button opened), a title and the text, then what is sent with it as tags (the page, the version,
// the language, the device, the first name: sentWith) and Cancel / Send. Send opens the person's own mail app with the
// email to kunfin's maker written (lib/feedback.ts feedbackMail): the same in every copy, nothing to set up; then it
// says so, with the address in case nothing opened, and Done. title: what the title starts as (a how-to's "Something
// missing?").
export function FeedbackButton({ label, buttonClassName, kind, t, page, sentWith, title = "" }: {
  label: ReactNode;
  buttonClassName: string;
  kind: FeedbackKind;
  title?: string;
  t: T;
  page: string | null;
  sentWith: string[];
}) {
  return (
    <DialogButton label={label} buttonClassName={buttonClassName} title={t.title} width="max-w-xl">
      <FeedbackForm t={t} kind={kind} page={page} sentWith={sentWith} title={title} />
    </DialogButton>
  );
}

// Send: the fields checked (as they are typed back after an error), then the mail app opened with the email.
const mailTo =
  (sentWith: string[]) =>
  (_state: FeedbackState, formData: FormData): FeedbackState => {
    const values = Object.fromEntries(["kind", "title", "text", "page"].map((name) => [name, String(formData.get(name) ?? "")]));
    const parsed = parseFeedback((name) => formData.get(name));
    if (!parsed.ok) return { errors: parsed.errors, values };
    window.location.href = feedbackMail(parsed.value, sentWith);
    return { done: true };
  };

function FeedbackForm({ t, kind: start, page, sentWith, title }: { t: T; kind: FeedbackKind; page: string | null; sentWith: string[]; title: string }) {
  const [state, action, pending] = useActionState(mailTo(sentWith), { values: { kind: start, title } });
  const [kind, setKind] = useState<FeedbackKind>(FEEDBACK_KINDS.find((k) => k === state.values?.kind) ?? start);
  const error = (field: "title" | "text") => state.errors?.[field] && t.errors[state.errors[field]];
  if (state.done) {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className={okTextClass}>
          {t.mailOpened}
        </p>
        <p className="text-sm text-muted">{t.mailFallback.replace("{email}", FEEDBACK_EMAIL)}</p>
        <DialogDone done={t.done} />
      </div>
    );
  }
  return (
    <form noValidate action={action} className="flex flex-col gap-4">
      <p className={warningClass}>{t.warning}</p>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">{t.kind}</legend>
        <div className={segmentedClass}>
          {FEEDBACK_KINDS.map((k) => (
            <label key={k} className={segmentClass}>
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
              {t.kinds[k]}
            </label>
          ))}
        </div>
      </fieldset>
      <Field id="feedback-title" name="title" label={t.subject} required maxLength={TITLE_MAX} defaultValue={state.values?.title ?? ""} error={error("title")} />
      <label className={labelClass}>
        <span>
          {t.text[kind]}
          <RequiredMark />
        </span>
        <textarea
          name="text"
          rows={6}
          maxLength={TEXT_MAX}
          defaultValue={state.values?.text ?? ""}
          aria-invalid={error("text") ? true : undefined}
          aria-describedby={error("text") ? "feedback-text-error" : undefined}
          className={`${inputClass} py-3`}
        />
        {error("text") && (
          <span id="feedback-text-error" className={errorTextClass}>
            {error("text")}
          </span>
        )}
      </label>
      <input type="hidden" name="page" value={page ?? ""} />
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-sm text-muted">{t.sentWith}</span>
        {sentWith.map((tag) => (
          <span key={tag} className={tagClass}>
            {tag}
          </span>
        ))}
      </div>
      <p className="text-sm text-muted">{t.languageNote}</p>
      <p className="text-sm text-muted">{t.mailNote.replace("{email}", FEEDBACK_EMAIL)}</p>
      <DialogFooter pending={pending} save={t.send} cancel={t.cancel} />
    </form>
  );
}
