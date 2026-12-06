"use client";

import { useId, useRef, useState, type ComponentProps, type InputHTMLAttributes, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { useAppSettings } from "@/components/app-settings";
import { ChevronDownIcon } from "@/components/icons";
import {
  buttonClass,
  buttonRowClass,
  choiceClass,
  confirmDialogClass,
  dangerButtonClass,
  dayChoiceClass,
  errorTextClass,
  iconButtonClass,
  inputClass,
  labelClass,
  secondaryButtonClass,
} from "@/lib/ui";

export type InputProps = InputHTMLAttributes<HTMLInputElement>;

// Every drop-down in the app, with the app's chevron instead of the browser's own arrow, which looks different in every
// browser and sits tight against the edge (docs/ui.md, Drop-downs). The select draws no arrow and keeps room on its
// right for the 16 px chevron, which lets clicks through. The box is as wide as the select, or stretches where its
// parent does.
export function SelectBox({ className = "", ...props }: ComponentProps<"select">) {
  return (
    <span className="relative inline-flex">
      <select {...props} className={`${className} min-w-0 flex-1 appearance-none pr-10`} />
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-muted *:size-4">
        <ChevronDownIcon />
      </span>
    </span>
  );
}

// The red * after a required field's label. Screen readers already hear "required" from the field itself.
export function RequiredMark() {
  return (
    <span aria-hidden="true" className="text-danger">
      {" *"}
    </span>
  );
}

// A labelled input with an optional hint and error, both linked for screen readers; a required one is marked *.
export function Field({ id, label, error, hint, ...input }: InputProps & { id: string; label: string; error?: string; hint?: string }) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <label className={labelClass}>
      <span>
        {label}
        {input.required && <RequiredMark />}
      </span>
      <input id={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy || undefined} className={inputClass} {...input} />
      {hint && (
        <span id={`${id}-hint`} className="text-xs font-normal text-muted">
          {hint}
        </span>
      )}
      {error && (
        <span id={`${id}-error`} className={errorTextClass}>
          {error}
        </span>
      )}
    </label>
  );
}

// A labelled dropdown whose first choice is empty (emptyLabel), e.g. "Paid to: Not set".
export function Select({ id, name, label, options, emptyLabel, picked, hint, error, required }: {
  id: string; name: string; label: string; options: [string, string][]; emptyLabel: string; picked?: string; hint?: string; error?: string; required?: boolean;
}) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <label className={labelClass}>
      <span>
        {label}
        {required && <RequiredMark />}
      </span>
      <SelectBox id={id} name={name} required={required} defaultValue={picked ?? ""} aria-invalid={error ? true : undefined} aria-describedby={describedBy || undefined} className={inputClass}>
        <option value="">{emptyLabel}</option>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </SelectBox>
      {hint && (
        <span id={`${id}-hint`} className="text-xs font-normal text-muted">
          {hint}
        </span>
      )}
      {error && (
        <span id={`${id}-error`} className={errorTextClass}>
          {error}
        </span>
      )}
    </label>
  );
}

// Radio cards for a short list of choices (type, how often); the checked one is highlighted without JavaScript.
// A label stays on one line ("Bills & insurance"); cards that don't fit move to the next row.
export function Choices({ name, legend, options, picked, error }: { name: string; legend: string; options: [string, string][]; picked?: string; error?: string }) {
  const errorId = useId(); // the error names the group for screen readers
  return (
    <fieldset aria-describedby={error ? errorId : undefined} className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <div className="flex max-w-2xl flex-wrap gap-3">
        {options.map(([value, label]) => (
          <label key={value} className={`${choiceClass} min-w-32 whitespace-nowrap`}>
            <input type="radio" name={name} value={value} defaultChecked={value === picked} className="size-4 accent-brand" />
            {label}
          </label>
        ))}
      </div>
      {error && (
        <span id={errorId} className={errorTextClass}>
          {error}
        </span>
      )}
    </fieldset>
  );
}

// A month calendar: one year at a time with ‹ › arrows, months that can't be picked greyed out.
// Every year's months stay in the form (other years only hidden), so the picked month is sent whichever year is shown.
// noneLabel: an extra choice with an empty value (e.g. "Ongoing" for an optional last month).
export function MonthPicker({
  name,
  legend,
  months,
  picked,
  monthNames,
  labels,
  error,
  hintId,
  noneLabel,
}: {
  name: string;
  legend: string;
  months: string[];
  picked?: string;
  monthNames: string[];
  labels: { previousYear: string; nextYear: string };
  error?: string;
  hintId?: string;
  noneLabel?: string;
}) {
  const years = [...new Set(months.map((month) => month.slice(0, 4)))];
  const [shown, setShown] = useState(picked?.slice(0, 4) || years[0]);
  const index = years.indexOf(shown);
  const allowed = new Set(months);
  const focusRing = "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand";
  return (
    <fieldset className="flex flex-col gap-3" aria-describedby={hintId}>
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      {noneLabel && (
        <label className={`${choiceClass} ${focusRing} max-w-xs`}>
          <input type="radio" name={name} value="" defaultChecked={!picked} className="size-4 accent-brand" />
          {noneLabel}
        </label>
      )}
      <div className="flex items-center gap-3">
        <button type="button" aria-label={labels.previousYear} disabled={index <= 0} onClick={() => setShown(years[index - 1])} className={iconButtonClass}>
          ‹
        </button>
        <span aria-live="polite" className="min-w-16 text-center text-lg font-semibold">
          {shown}
        </span>
        <button type="button" aria-label={labels.nextYear} disabled={index >= years.length - 1} onClick={() => setShown(years[index + 1])} className={iconButtonClass}>
          ›
        </button>
      </div>
      {years.map((year) => (
        <div key={year} className={year === shown ? "grid max-w-xl grid-cols-3 gap-2 sm:grid-cols-4" : "hidden"}>
          {monthNames.map((label, i) => {
            const value = `${year}-${String(i + 1).padStart(2, "0")}-01`;
            const enabled = allowed.has(value);
            return (
              <label key={value} className={`${choiceClass} ${focusRing} justify-center ${enabled ? "" : "cursor-not-allowed opacity-40"}`}>
                <input type="radio" name={name} value={value} defaultChecked={value === picked} disabled={!enabled} className="sr-only" />
                {label}
              </label>
            );
          })}
        </div>
      ))}
      {error && <span className={errorTextClass}>{error}</span>}
    </fieldset>
  );
}

// A day of the month to pick (the rent's due day): 1 to 30 as numbered squares, then lastLabel ("Last day of the
// month"), sent as 31, which is any month's last day. None picked sends nothing (the hint says what that means).
export function DayPicker({ name, legend, picked, hint, lastLabel, error }: { name: string; legend: string; picked?: string; hint: string; lastLabel: string; error?: string }) {
  const hintId = useId();
  const focusRing = "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand";
  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={hintId}>
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <div className="grid max-w-xl grid-cols-7 gap-1.5 sm:grid-cols-10">
        {Array.from({ length: 30 }, (_, i) => String(i + 1)).map((day) => (
          <label key={day} className={dayChoiceClass}>
            <input type="radio" name={name} value={day} defaultChecked={day === picked} className="sr-only" />
            {day}
          </label>
        ))}
      </div>
      <label className={`${choiceClass} ${focusRing} max-w-xs`}>
        <input type="radio" name={name} value="31" defaultChecked={picked === "31"} className="size-4 accent-brand" />
        {lastLabel}
      </label>
      <span id={hintId} className="text-xs font-normal text-muted">
        {hint}
      </span>
      {error && <span className={errorTextClass}>{error}</span>}
    </fieldset>
  );
}

// A form's submit that shows it is working: faded and not pressable while the form's server action runs, so a second tap
// doesn't send it twice (Restore, Sign out of a device). Put it inside the form it submits.
export function SubmitButton({ className, ariaLabel, children }: { className: string; ariaLabel?: string; children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-label={ariaLabel} aria-busy={pending || undefined} className={className}>
      {children}
    </button>
  );
}

// A button that asks first, in a small dialog on the page: the question, Cancel and the same verb as the button (Remove,
// or Delete for a property or a reminder), in red. It sits in the form whose action it runs; the dialog stays inside
// that form, so its answer submits it, and the button fades while that runs. answer: the answer's own words, for a
// change that isn't Remove, Delete or Archive (Cancel invite, Make administrator); tone "main" for one that takes nothing
// away. dismiss: the Cancel button's words, when "Cancel" would read as the answer (Keep invite).
export function ConfirmButton({ question, className, verb = "remove", answer, tone = "danger", dismiss, form, onConfirm, children }: {
  question: string;
  className: string;
  verb?: "remove" | "delete" | "archive";
  answer?: string;
  tone?: "danger" | "main";
  dismiss?: string;
  form?: string; // the id of the form it submits, when it sits outside it (a dialog's remove, in its footer)
  onConfirm?: () => void; // instead of submitting: what the red button does (a document marked to go on Save)
  children: ReactNode;
}) {
  const { common } = useAppSettings();
  const { pending } = useFormStatus();
  const dialog = useRef<HTMLDialogElement>(null);
  const questionId = useId();
  const close = () => dialog.current?.close();
  return (
    <>
      <button type="button" disabled={pending} aria-busy={pending || undefined} className={className} onClick={() => dialog.current?.showModal()}>
        {children}
      </button>
      <dialog
        ref={dialog}
        role="alertdialog"
        aria-labelledby={questionId}
        className={confirmDialogClass}
      >
        <div className="flex flex-col gap-5">
          <p id={questionId} className="text-lg font-semibold">
            {question}
          </p>
          <div className={buttonRowClass}>
            <button type="button" onClick={close} className={secondaryButtonClass}>
              {dismiss ?? common.cancel}
            </button>
            <button
              type={onConfirm ? "button" : "submit"}
              form={onConfirm ? undefined : form}
              onClick={() => {
                onConfirm?.();
                close();
              }}
              className={tone === "main" ? buttonClass : dangerButtonClass}
            >
              {answer ?? common[verb]}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
