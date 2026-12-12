"use client";

import { useActionState, useId, type ReactNode } from "react";
import { DialogButton, DialogFooter, useCloseWhenDone } from "@/components/dialog";
import { Field, SelectBox } from "@/components/form-parts";
import { PHONE_COUNTRIES } from "@/lib/contractors";
import type { Messages } from "@/lib/i18n/en";
import { errorTextClass, inputClass, labelClass } from "@/lib/ui";
import type { ContactFormState } from "./actions";

type T = Messages["housing"]["contacts"];
type Action = (state: ContactFormState, formData: FormData) => Promise<ContactFormState>;
// What the window opens with: a contact's own (Edit), or empty with the home's country for the phone (Add contact).
export type ContactInitial = { name: string; phoneCountry: string; phone: string; email: string; website: string };

// A landlord's contact in a window (Housing, docs/ui.md, The rent header): its name, phone (the country picked beside
// it, typed the local way: stored international and shown grouped the country's way, as a contractor's contact),
// email and web link. remove: an existing one's Remove contact, bottom left, which asks first.
export function LandlordContactDialog({ t, label, buttonClassName, title, action, initial, remove }: {
  t: T;
  label: ReactNode;
  buttonClassName: string;
  title: string;
  action: Action;
  initial: ContactInitial;
  remove?: { action: () => Promise<void>; question: string };
}) {
  return (
    <DialogButton
      label={label}
      buttonClassName={buttonClassName}
      title={title}
      width="max-w-lg"
      remove={remove && { action: remove.action, question: remove.question, label: t.remove }}
    >
      <ContactForm t={t} action={action} initial={initial} />
    </DialogButton>
  );
}

function ContactForm({ t, action, initial }: { t: T; action: Action; initial: ContactInitial }) {
  const [state, formAction, pending] = useActionState(action, {});
  useCloseWhenDone(state);
  const id = useId();
  const value = (field: keyof ContactInitial) => state.values?.[field] ?? initial[field];
  const error = (field: "name" | "phone" | "email" | "website") => {
    const code = state.errors?.[field];
    return code && t.errors[code];
  };
  return (
    <form noValidate action={formAction} className="flex flex-col gap-4">
      <Field id={`${id}-name`} name="name" label={t.name} hint={t.nameHint} required maxLength={200} defaultValue={value("name")} error={error("name")} />
      <div className={labelClass}>
        <label htmlFor={`${id}-phone`}>{t.phone}</label>
        <div className="flex gap-2">
          <SelectBox name="phoneCountry" aria-label={t.phonePrefix} defaultValue={value("phoneCountry")} className={`${inputClass} shrink-0`}>
            {Object.entries(PHONE_COUNTRIES).map(([code, calling]) => (
              <option key={code} value={code}>
                {code} +{calling}
              </option>
            ))}
          </SelectBox>
          <input
            id={`${id}-phone`}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            defaultValue={value("phone")}
            aria-invalid={error("phone") ? true : undefined}
            className={`${inputClass} min-w-0 flex-1`}
          />
        </div>
        {error("phone") && <span className={errorTextClass}>{error("phone")}</span>}
      </div>
      <Field id={`${id}-email`} name="email" label={t.email} type="email" inputMode="email" maxLength={254} defaultValue={value("email")} error={error("email")} />
      <Field id={`${id}-website`} name="website" label={t.website} inputMode="url" maxLength={200} defaultValue={value("website")} error={error("website")} />
      <DialogFooter failed={state.failed ? t.saveFailed : undefined} pending={pending} save={t.save} cancel={t.cancel} />
    </form>
  );
}
