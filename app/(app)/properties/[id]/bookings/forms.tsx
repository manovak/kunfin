"use client";

import { useActionState, type ReactNode } from "react";
import { useAppSettings } from "@/components/app-settings";
import { DateField } from "@/components/date-field";
import { DialogButton, DialogFooter, resetKey, useCloseWhenDone } from "@/components/dialog";
import { Field } from "@/components/form-parts";
import { useCurrencySymbol } from "@/components/property-currency";
import type { Messages } from "@/lib/i18n/en";
import { formatDate } from "@/lib/i18n/locale";
import { choiceClass, errorTextClass } from "@/lib/ui";
import { BOOKING_SOURCES } from "@/lib/validate";
import type { BookingFormState } from "./actions";

type T = Messages["bookings"];
type Action = (state: BookingFormState, formData: FormData) => Promise<BookingFormState>;

// A booking in a dialog over the tab: Add, or a booking's Edit with Cancel booking (footerStart: a guest cancelled) and
// Remove (for one added by mistake), the item's one Edit (docs/ui.md). nameRemoved: its
// guest's name was removed two years after check-out, so the form says so instead of asking for it. cancelled: a
// cancelled booking has no tourist tax.
export function BookingDialog({ label, buttonClassName, t, action, initial, editing, nameRemoved = false, cancelled = false, remove, footerStart }: {
  label: ReactNode;
  buttonClassName: string;
  t: T;
  action: Action;
  initial: Record<string, string>;
  editing: boolean;
  nameRemoved?: boolean;
  cancelled?: boolean;
  remove?: (formData: FormData) => Promise<void>;
  footerStart?: ReactNode;
}) {
  return (
    <DialogButton
      label={label}
      buttonClassName={buttonClassName}
      title={editing ? t.editTitle : t.newTitle}
      width="max-w-2xl"
      remove={remove && { action: remove, question: t.removeConfirm, label: t.remove }}
      footerStart={footerStart}
    >
      <BookingForm t={t} action={action} initial={initial} nameRemoved={nameRemoved} cancelled={cancelled} />
    </DialogButton>
  );
}

function BookingForm({ t, action, initial, nameRemoved, cancelled }: { t: T; action: Action; initial: Record<string, string>; nameRemoved: boolean; cancelled: boolean }) {
  const { locale } = useAppSettings();
  const symbol = useCurrencySymbol();
  const [state, formAction, pending] = useActionState(action, { values: initial });
  useCloseWhenDone(state);
  const message = (key: string) => {
    const error = state.errors?.[key];
    if (error === "overlap" && state.clash) return t.errors.overlap.replace("{from}", formatDate(locale, state.clash.from)).replace("{to}", formatDate(locale, state.clash.to));
    return error && t.errors[error];
  };
  const value = (key: string) => state.values?.[key] ?? "";
  return (
    <form noValidate action={formAction} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <DateField id="booking-checkIn" name="checkIn" label={t.fields.checkIn} required defaultValue={value("checkIn")} error={message("checkIn")} />
        <DateField id="booking-checkOut" name="checkOut" label={t.fields.checkOut} required defaultValue={value("checkOut")} error={message("checkOut")} />
      </div>
      {nameRemoved ? (
        <p className="text-sm text-muted">{t.nameRemovedNote}</p>
      ) : (
        <Field id="booking-guestName" name="guestName" label={t.fields.guestName} required maxLength={200} defaultValue={value("guestName")} hint={t.guestHint} error={message("guestName")} />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="booking-guests" name="guests" label={t.fields.guests} inputMode="numeric" required defaultValue={value("guests")} error={message("guests")} />
      </div>
      {/* Mounted again after each answer: React resets the form, and the radios would go back to their first pick. */}
      <fieldset key={resetKey(state)} className="flex flex-col gap-2" aria-describedby={state.errors?.source ? "booking-source-error" : undefined}>
        <legend className="mb-1 text-sm font-medium">{t.fields.source}</legend>
        <div className="flex flex-wrap gap-3">
          {BOOKING_SOURCES.map((source) => (
            <label key={source} className={choiceClass}>
              <input type="radio" name="source" value={source} defaultChecked={value("source") === source} className="size-4 accent-brand" />
              {t.sources[source]}
            </label>
          ))}
        </div>
        {state.errors?.source && (
          <span id="booking-source-error" className={errorTextClass}>
            {message("source")}
          </span>
        )}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="booking-payout"
          name="payout"
          label={`${t.fields.payout} (${symbol})`}
          inputMode="decimal"
          required
          defaultValue={value("payout")}
          hint={t.payoutHint}
          error={message("payout")}
        />
        {!cancelled && (
          <Field
            id="booking-touristTax"
            name="touristTax"
            label={`${t.fields.touristTax} (${symbol})`}
            inputMode="decimal"
            defaultValue={value("touristTax")}
            hint={t.taxHint}
            error={message("touristTax")}
          />
        )}
      </div>
      <DialogFooter failed={state.failed ? t.saveFailed : undefined} pending={pending} save={t.save} cancel={t.cancel} />
    </form>
  );
}

// Cancel booking (a guest cancelled): it is kept, with what was still paid out; its nights are free again.
export function CancelBookingDialog({ t, subtitle, buttonClassName, action }: { t: T; subtitle: string; buttonClassName: string; action: Action }) {
  return (
    <DialogButton label={t.cancelBooking} buttonClassName={buttonClassName} title={t.cancelTitle} subtitle={subtitle} width="max-w-lg">
      <CancelBookingForm t={t} action={action} />
    </DialogButton>
  );
}

function CancelBookingForm({ t, action }: { t: T; action: Action }) {
  const symbol = useCurrencySymbol();
  const [state, formAction, pending] = useActionState(action, {});
  useCloseWhenDone(state);
  const error = state.errors?.payout;
  return (
    <form noValidate action={formAction} className="flex flex-col gap-5">
      <p>{t.cancelBody}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="cancel-booking-payout"
          name="payout"
          label={`${t.fields.paidAnyway} (${symbol})`}
          inputMode="decimal"
          defaultValue={state.values?.payout ?? ""}
          error={error && t.errors[error]}
        />
      </div>
      <DialogFooter failed={state.failed ? t.saveFailed : undefined} pending={pending} save={t.cancelBooking} cancel={t.keepIt} danger />
    </form>
  );
}
