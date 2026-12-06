"use client";

import { useActionState, useId, useState, type ReactNode } from "react";
import { useAppSettings } from "@/components/app-settings";
import { DateField } from "@/components/date-field";
import { useCurrencySymbol, usePropertyCurrency } from "@/components/property-currency";
import { DialogButton, DialogFooter, useCloseWhenDone } from "@/components/dialog";
import { Field } from "@/components/form-parts";
import { CalendarIcon, LockIcon } from "@/components/icons";
import type { Messages } from "@/lib/i18n/en";
import { formatAmountInput, formatDate, formatMoney, type Locale } from "@/lib/i18n/locale";
import { addDays } from "@/lib/lease-rules";
import { chipButtonClass, choiceClass, errorTextClass, inputClass, labelClass, rowClass, rowEditClass } from "@/lib/ui";
import { parseCents, type LeaseError } from "@/lib/validate";
import type { LeaseChangeState } from "./actions";

type T = Messages["lease"];
type Action = (state: LeaseChangeState, formData: FormData) => Promise<LeaseChangeState>;

type Shared = { action: Action; t: T; locale: Locale; idPrefix: string; subtitle: string; buttonClassName: string };

// The texts of a rent section (RentHistory, New rent from…, a correction): a lease's, or Housing's for a home we rent
// (messages housing.rentHistory). startingRentAbove: only where the starting rent is changed in the form above.
export type RentTexts = Pick<
  T,
  | "rent"
  | "correctRent"
  | "correctRentHint"
  | "correctRentCounted"
  | "removeRent"
  | "removeRentConfirm"
  | "saveRent"
  | "saveFailed"
  | "cancel"
  | "rentNowSince"
  | "rentFrom"
  | "rentKinds"
  | "rentStartsOn"
  | "rentChangeHint"
  | "whatChanges"
  | "movesToHistory"
  | "changesPast"
  | "perMonth"
> & { startingRentAbove?: string; fields: Pick<T["fields"], "rent" | "newRent">; errors: Partial<Record<LeaseError, string>> };
type RentShared = Omit<Shared, "t"> & { t: RentTexts };

type RentProps = {
  rentNow: { cents: number; since: string } | null;
  nextChange: string | null;
  scheduled: { cents: number; from: string }[];
  today: string;
};

// Update rent: the new amount and the day it starts (the calendar stays open), and what that changes for the rent in
// force (rentNow), unless the new rent lands before it or after the next change (nextChange): then it only joins the list.
// The changes already scheduled are listed under the rent now; a day in the past says that counted months change too.
// label: the button and the dialog's title (New rent from…).
export function UpdateRentDialog({ label, ...props }: RentShared & RentProps & { label: string }) {
  return (
    <DialogButton label={label} buttonClassName={props.buttonClassName} title={label} subtitle={props.subtitle} width="max-w-3xl">
      <RentForm {...props} />
    </DialogButton>
  );
}

function RentForm({ action, t, locale, idPrefix, rentNow, nextChange, scheduled, today }: RentShared & RentProps) {
  const currency = usePropertyCurrency();
  const symbol = useCurrencySymbol();
  const [state, formAction, pending] = useActionState(action, {});
  const [amount, setAmount] = useState("");
  const [from, setFrom] = useState<string | null>(null);
  useCloseWhenDone(state);
  const date = (d: string) => formatDate(locale, d);
  const money = (cents: number) => formatMoney(locale, cents, currency);
  const message = (key: string) => {
    const error = state.errors?.[key];
    return error && t.errors[error];
  };
  const cents = parseCents(amount);
  const changes = rentNow && typeof cents === "number" && cents > 0 && from && from > rentNow.since && (!nextChange || from < nextChange);
  return (
    <form noValidate action={formAction} className="flex flex-col gap-5">
      <div className="grid gap-5 md:grid-cols-2">
        <div className="flex flex-col gap-5">
          {rentNow && (
            <div className={`flex items-center justify-between gap-3 ${rowClass}`}>
              <span className="text-sm text-muted">{t.rentNowSince.replace("{date}", date(rentNow.since))}</span>
              <span className="font-semibold tabular-nums">{money(rentNow.cents)}</span>
            </div>
          )}
          {scheduled.map((s) => (
            <div key={s.from} className="flex items-center justify-between gap-3 rounded-2xl bg-planned-soft px-4 py-2.5 text-on-planned-soft">
              <span className="text-sm">
                {t.rentKinds.scheduled} · {t.rentFrom.replace("{date}", date(s.from))}
              </span>
              <span className="font-semibold tabular-nums">{money(s.cents)}</span>
            </div>
          ))}
          <Field
            id={`${idPrefix}-amount`}
            name="amount"
            label={`${t.fields.newRent} (${symbol})`}
            inputMode="decimal"
            required
            defaultValue={state.values?.amount ?? ""}
            onChange={(event) => setAmount(event.target.value)}
            error={message("amount")}
          />
        </div>
        <DateField
          id={`${idPrefix}-validFrom`}
          name="validFrom"
          label={t.rentStartsOn}
          required
          defaultValue={state.values?.validFrom ?? ""}
          hint={t.rentChangeHint}
          error={message("validFrom")}
          inline
          onValue={setFrom}
        />
      </div>
      {changes && (
        <div className="flex flex-col gap-2 rounded-2xl border border-line p-4">
          <p className="text-sm font-semibold">{t.whatChanges}</p>
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-muted tabular-nums">
              {date(rentNow.since)} – {date(addDays(from, -1))} · {t.movesToHistory}
            </span>
            <span className="text-muted tabular-nums">{money(rentNow.cents)}</span>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-rule pt-2 text-sm">
            <span className="tabular-nums">
              {t.rentFrom.replace("{date}", date(from))} ·{" "}
              <span className="text-muted">
                {t.perMonth.replace("{amount}", `${cents >= rentNow.cents ? "+" : "−"}${money(Math.abs(cents - rentNow.cents))}`)}
              </span>
            </span>
            <span className="font-semibold tabular-nums">{money(cents)}</span>
          </div>
        </div>
      )}
      {from && from < today && <p className="text-sm text-muted">{t.changesPast}</p>}
      {/* A rent alone can't overlap a lease or leave its use, so any failure is a failed save. */}
      <DialogFooter failed={state.failed && t.saveFailed} pending={pending} save={t.saveRent} cancel={t.cancel} />
    </form>
  );
}

type CloseProps = {
  depositCents: number | null;
  depositOnly: boolean;
  endedOn: string | null;
  nextStart: string | null;
  today: string;
  defaults: { endDate: string; returned: string; returnedOn: string; note: string };
};

// Close lease: the move-out date, then the deposit return now or later, with what was kept back worked out as you type
// ("Return all" fills in the whole deposit and today). depositOnly: the deposit return alone, for an ended lease
// (endedOn: its last day, shown) or a cancelled one whose deposit was paid; the return is then needed.
export function CloseLeaseDialog(props: Shared & CloseProps & { label: string }) {
  const { t } = props;
  return (
    <DialogButton label={props.label} buttonClassName={props.buttonClassName} title={props.depositOnly ? t.depositReturn : t.end} subtitle={props.subtitle} width="max-w-xl">
      <CloseForm {...props} />
    </DialogButton>
  );
}

function CloseForm({ action, t, locale, idPrefix, depositCents, depositOnly, endedOn, nextStart, today, defaults }: Shared & CloseProps) {
  const currency = usePropertyCurrency();
  const symbol = useCurrencySymbol();
  const initial = { values: { endDate: defaults.endDate, depositReturned: defaults.returned, depositReturnedOn: defaults.returnedOn, depositReturnNote: defaults.note } };
  const [state, formAction, pending] = useActionState(action, initial);
  const [when, setWhen] = useState<"now" | "later">("now");
  const [amount, setAmount] = useState(defaults.returned);
  // Return all: the amount and date fields start again (key) from these values; a save attempt hands back to the form.
  const [filled, setFilled] = useState<{ round: number; amount: string; on: string } | null>(null);
  const later = !depositOnly && when === "later";
  useCloseWhenDone(state);
  const date = (d: string) => formatDate(locale, d);
  const money = (cents: number) => formatMoney(locale, cents, currency);
  const value = (key: string) => state.values?.[key] ?? "";
  const message = (key: string) => {
    const error = state.errors?.[key];
    return error && t.errors[error];
  };
  const returned = parseCents(amount);
  const keptBack = depositCents !== null && typeof returned === "number" ? depositCents - returned : null;
  const returnAll = (deposit: number) => {
    const all = formatAmountInput(locale, deposit);
    setFilled((f) => ({ round: (f?.round ?? 0) + 1, amount: all, on: today }));
    setAmount(all);
  };
  return (
    <form noValidate action={formAction} onSubmit={() => setFilled(null)} className="flex flex-col gap-5">
      {depositOnly ? (
        endedOn && <p className="font-medium">{t.endedOn.replace("{date}", date(endedOn))}</p>
      ) : (
        <DateField
          id={`${idPrefix}-endDate`}
          name="endDate"
          label={t.moveOutDate}
          required
          defaultValue={value("endDate")}
          hint={nextStart ? t.moveOutHintNext.replace("{date}", date(nextStart)) : t.moveOutHint}
          error={message("endDate")}
        />
      )}
      {depositCents === null ? (
        <p className="text-sm text-muted">{t.depositNone}</p>
      ) : (
        <fieldset className="flex flex-col gap-3">
          <legend className="pb-1.5 font-semibold">{t.depositReturn}</legend>
          {!depositOnly && (
            <div className="grid grid-cols-2 gap-2">
              {(["now", "later"] as const).map((choice) => (
                <label key={choice} className={choiceClass}>
                  <input type="radio" name="depositWhen" value={choice} checked={when === choice} onChange={() => setWhen(choice)} className="accent-brand" />
                  {t.depositChoice[choice]}
                </label>
              ))}
            </div>
          )}
          {later && <p className="text-sm text-muted">{t.depositLaterHint}</p>}
          {/* Later: the fields are hidden and disabled, so nothing is sent or recorded yet (Needs attention keeps asking),
              but they keep what was typed for when Record it now is picked again. */}
          <fieldset disabled={later} className={later ? "hidden" : "flex flex-col gap-3"}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                key={`amount-${filled?.round ?? 0}`}
                id={`${idPrefix}-depositReturned`}
                name="depositReturned"
                label={`${t.fields.depositReturned} (${symbol})`}
                inputMode="decimal"
                defaultValue={filled?.amount ?? value("depositReturned")}
                onChange={(event) => setAmount(event.target.value)}
                error={message("depositReturned")}
              />
              <DateField
                key={`on-${filled?.round ?? 0}`}
                id={`${idPrefix}-depositReturnedOn`}
                name="depositReturnedOn"
                label={t.fields.depositReturnedOn}
                defaultValue={filled?.on ?? value("depositReturnedOn")}
                error={message("depositReturnedOn")}
              />
            </div>
            <button type="button" onClick={() => returnAll(depositCents)} className={`${chipButtonClass} self-start`}>
              {t.returnAll}
            </button>
            <dl className={`flex flex-col text-sm tabular-nums ${rowClass}`}>
              <div className="flex justify-between gap-3 py-1">
                <dt className="text-muted">{t.fields.deposit}</dt>
                <dd>{money(depositCents)}</dd>
              </div>
              <div className="flex justify-between gap-3 py-1">
                <dt className="text-muted">{t.returned}</dt>
                <dd>{typeof returned === "number" ? `− ${money(returned)}` : "—"}</dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-line py-1.5 font-semibold">
                <dt>{t.keptBack}</dt>
                <dd>{keptBack === null ? "—" : money(keptBack)}</dd>
              </div>
            </dl>
            <label className={labelClass}>
              {t.fields.depositReturnNote}
              <textarea
                name="depositReturnNote"
                rows={2}
                maxLength={500}
                defaultValue={value("depositReturnNote")}
                aria-invalid={state.errors?.depositReturnNote ? true : undefined}
                className={`${inputClass} py-2.5`}
              />
              {state.errors?.depositReturnNote && <span className={errorTextClass}>{message("depositReturnNote")}</span>}
            </label>
          </fieldset>
        </fieldset>
      )}
      {!depositOnly && (
        <p className="flex items-start gap-2 text-sm text-muted">
          <span aria-hidden="true" className="mt-px shrink-0 *:size-4">
            <LockIcon />
          </span>
          <span>{t.closeNote}</span>
        </p>
      )}
      <DialogFooter failed={state.failed && t[state.failed]} pending={pending} save={depositOnly ? t.saveEnd : t.end} cancel={t.cancel} />
    </form>
  );
}

// Deposit paid: the day it was paid, picked in the calendar (it opens on defaultDay). After this it is locked on the
// lease; Edit lease corrects it.
export function DepositPaidDialog(props: Shared & { defaultDay: string }) {
  const { t } = props;
  return (
    <DialogButton label={t.depositPaid} buttonClassName={props.buttonClassName} title={t.depositPaid} subtitle={props.subtitle} width="max-w-md">
      <DepositPaidForm {...props} />
    </DialogButton>
  );
}

function DepositPaidForm({ action, t, idPrefix, defaultDay }: Shared & { defaultDay: string }) {
  const [state, formAction, pending] = useActionState(action, {});
  useCloseWhenDone(state);
  const error = state.errors?.depositPaidOn;
  return (
    <form noValidate action={formAction} className="flex flex-col gap-5">
      <DateField
        id={`${idPrefix}-depositPaidOn`}
        name="depositPaidOn"
        label={t.depositPaidDate}
        required
        defaultValue={state.values?.depositPaidOn ?? defaultDay}
        hint={t.depositPaidHint}
        error={error && t.errors[error]}
        inline
      />
      <DialogFooter failed={state.failed && t[state.failed]} pending={pending} save={t.saveEnd} cancel={t.cancel} />
    </form>
  );
}

// Cancel a future lease (the tenant backed out). currentEndsOn: the current lease's end, which stays as it is.
export function CancelLeaseDialog(props: Shared & { currentEndsOn: string | null }) {
  const { t } = props;
  return (
    <DialogButton label={t.cancelLease} buttonClassName={props.buttonClassName} title={t.cancelTitle} subtitle={props.subtitle} width="max-w-lg">
      <CancelForm {...props} />
    </DialogButton>
  );
}

function CancelForm({ action, t, locale, currentEndsOn }: Shared & { currentEndsOn: string | null }) {
  const [state, formAction, pending] = useActionState(action, {});
  useCloseWhenDone(state);
  return (
    <form action={formAction} className="flex flex-col gap-5">
      <p>{t.cancelBody}</p>
      {currentEndsOn && (
        <p className={`flex items-start gap-2 text-sm text-muted ${rowClass}`}>
          <span aria-hidden="true" className="mt-px shrink-0 *:size-4">
            <CalendarIcon />
          </span>
          <span>{t.cancelCurrentNote.replace("{date}", formatDate(locale, currentEndsOn))}</span>
        </p>
      )}
      <DialogFooter failed={state.failed && t[state.failed]} pending={pending} save={t.cancelLease} cancel={t.keepIt} danger />
    </form>
  );
}

// One rent in a lease's Edit: its kind and days, and its amount. first: the starting rent, corrected in the form above;
// correct: its correction, bound to it; remove: for a change that hasn't started (asks first). counted: it has counted.
// Housing's rows have no first: each one opens to correct it, and any but the starting rent to remove it.
export type RentRow = { id: string; label: string; value: string; amount: string; first: boolean; counted: boolean; correct?: Action; remove?: () => Promise<void> };

// The Rent section of a running lease's Edit, after its terms: New rent from… (newRent, from a day the lease allows)
// and the rents, newest first; each one but the first opens over the Edit to correct a typo, or to remove a change
// that hasn't started. Also the Rent section of a home's agreement on Housing.
export function RentHistory({ t, rows, newRent, subtitle }: { t: RentTexts; rows: RentRow[]; newRent: ReactNode; subtitle: string }) {
  const { common } = useAppSettings();
  return (
    <section className="flex flex-col gap-3 border-t border-rule pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">{t.rent}</h3>
        {newRent}
      </div>
      <ul className="flex flex-col gap-2">
        {rows.map((row) => (
          <li key={row.id}>
            {row.first || !row.correct ? (
              <div className={`${rowClass} flex min-h-11 items-center justify-between gap-3`}>
                <span className="text-sm text-muted">
                  {row.label}
                  {row.first && <span className="block text-xs">{t.startingRentAbove}</span>}
                </span>
                <span className="font-semibold tabular-nums">{row.value}</span>
              </div>
            ) : (
              <DialogButton
                label={
                  <>
                    <span className="text-sm text-muted">{row.label}</span>
                    <span className="flex items-center gap-3">
                      <span className="font-semibold tabular-nums">{row.value}</span>
                      <span aria-hidden="true" className={rowEditClass}>
                        {common.edit}
                      </span>
                    </span>
                  </>
                }
                ariaLabel={`${t.correctRent}: ${row.label}, ${row.value}`}
                buttonClassName={`${rowClass} press flex min-h-11 w-full items-center justify-between gap-3 text-left hover:bg-line`}
                title={t.correctRent}
                subtitle={`${subtitle} · ${row.label}`}
                width="max-w-lg"
                remove={row.remove && { action: row.remove, question: t.removeRentConfirm, label: t.removeRent }}
              >
                <CorrectRentForm t={t} row={row} action={row.correct} />
              </DialogButton>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

// A correction: the amount only; its day stays.
function CorrectRentForm({ t, row, action }: { t: RentTexts; row: RentRow; action: Action }) {
  const symbol = useCurrencySymbol();
  const [state, formAction, pending] = useActionState(action, { values: { amount: row.amount } });
  useCloseWhenDone(state);
  const id = useId();
  const error = state.errors?.amount;
  return (
    <form noValidate action={formAction} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-amount`} name="amount" label={`${t.fields.rent} (${symbol})`} inputMode="decimal" required defaultValue={state.values?.amount ?? ""} error={error && t.errors[error]} />
      </div>
      <p className="text-xs font-normal text-muted">{row.counted ? `${t.correctRentHint} ${t.correctRentCounted}` : t.correctRentHint}</p>
      <DialogFooter failed={state.failed && t.saveFailed} pending={pending} save={t.saveRent} cancel={t.cancel} />
    </form>
  );
}
