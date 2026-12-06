"use client";

import type { ReactNode } from "react";
import { Field, RequiredMark, SelectBox } from "@/components/form-parts";
import { OwnershipIcon, PaymentIcon, PropertyTypeIcon } from "@/components/property-type-icon";
import { countryOf, countryOptions, type Country } from "@/lib/countries";
import { currencyOptions, currencySymbol } from "@/lib/currency";
import type { Messages } from "@/lib/i18n/en";
import type { Locale } from "@/lib/i18n/locale";
import { buildingFields, landRegisterFields } from "@/lib/land-register";
import { errorTextClass, fieldGridClass, fieldSpanClass, iconChoiceClass, iconChoiceIconClass, inputClass, labelClass, stepTitleClass } from "@/lib/ui";
import { kindOf, PAYMENTS, type Payment, type PropertyType } from "@/lib/validate";
import { LoanFields } from "./loan-fields";

// A property's field groups, shared by the Add property wizard's steps (wizard-steps.tsx) and the sections of its Edit
// (section-edit.tsx), so both ask the same thing the same way.

type T = Messages["property"];
// What every field group gets from its form (a wizard step, an Edit section): value is a field's value (saved, or from a refused save),
// error a field's error in words (own: a country's building field's text for "invalidFormat").
export type StepProps = { t: T; locale: Locale; id: string; value: (name: string) => string; error: (name: string, own?: string) => string | undefined };

const legendClass = "mb-1 text-sm font-semibold";
const OWNERSHIPS = ["own", "rent"] as const;

// A pick of one, as a fieldset: its question over the cards, an error under them (named by the fieldset; data-invalid
// tells the wizard where to put focus). id: unique on the page, for the error. required: the red * after the question,
// and a radio group that says required to screen readers (not the radios' own required, which reads as invalid before
// anything was tried). step: the question is the step's own (a wizard's first step), in
// the step title's style, where the wizard puts focus as the step opens.
export function Pick({ id, legend, grid, error, required = false, step = false, children }: { id: string; legend: string; grid: string; error?: string; required?: boolean; step?: boolean; children: ReactNode }) {
  return (
    <fieldset
      role={required ? "radiogroup" : undefined}
      aria-required={required || undefined}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${id}-error` : undefined}
      data-invalid={error ? true : undefined}
      className="flex flex-col gap-2"
    >
      <legend tabIndex={step ? -1 : undefined} data-step-title={step || undefined} className={step ? `${stepTitleClass} mb-3 outline-none` : legendClass}>
        {legend}
        {required && <RequiredMark />}
      </legend>
      <div className={`grid gap-3 ${grid}`}>{children}</div>
      {error && (
        <span id={`${id}-error`} className={errorTextClass}>
          {error}
        </span>
      )}
    </fieldset>
  );
}

// The question for two types of a kind, in the wizard and an Edit alike: "Apartment or house?".
export const kindQuestion = (t: T, locale: Locale, types: PropertyType[]) =>
  t.wizard.kindQuestion.replace("{a}", t.types[types[0]]).replace("{b}", t.types[types[1]].toLocaleLowerCase(locale));

// The type as icon cards: the wizard's kind (Apartment or house?), an Edit's type within its kind. step: its question is
// the step's (+ Add extra's What comes with it?).
export function TypePick({ t, id, legend, types, type, pickType, error, step = false }: {
  t: T;
  id: string;
  legend: string;
  types: PropertyType[];
  type: PropertyType | "";
  pickType: (type: PropertyType) => void;
  error?: string;
  step?: boolean;
}) {
  return (
    <Pick id={`${id}-type`} legend={legend} grid={types.length > 2 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-2"} error={error} required step={step}>
      {types.map((option) => (
        <label key={option} className={iconChoiceClass}>
          <input type="radio" name="type" value={option} checked={type === option} onChange={() => pickType(option)} className="sr-only" />
          <PropertyTypeIcon type={option} className={`size-5 ${iconChoiceIconClass}`} />
          {t.types[option]}
        </label>
      ))}
    </Pick>
  );
}

// Who owns it: We own it or We rent it (never asked for a rental, which is always owned). hint: a line under the cards.
export function OwnershipPick({ t, id, ownership, pick, error, hint }: {
  t: T;
  id: string;
  ownership: "own" | "rent";
  pick: (ownership: "own" | "rent") => void;
  error?: string;
  hint?: ReactNode;
}) {
  return (
    <Pick id={`${id}-ownership`} legend={t.wizard.ownQuestion.one} grid="grid-cols-2" error={error}>
      {OWNERSHIPS.map((option) => (
        <label key={option} className={iconChoiceClass}>
          <input type="radio" name="ownership" value={option} checked={ownership === option} onChange={() => pick(option)} className="sr-only" />
          <OwnershipIcon ownership={option} className={`size-5 ${iconChoiceIconClass}`} />
          {t.ownerships[option]}
        </label>
      ))}
      {hint && <p className="col-span-2 text-xs text-muted">{hint}</p>}
    </Pick>
  );
}

// The address, the country and its currency (picking a country picks its currency). currencyLocked: the property has
// amounts, so its currency can't change (an Edit; the select is disabled, so none is sent and the saved one stays).
export function AddressFields(props: StepProps & {
  type: PropertyType | "";
  country: Country;
  pickCountry: (country: Country) => void;
  currency?: string;
  setCurrency?: (currency: string) => void; // none: the address and country only (an extra's Unlink keeps its currency)
  currencyLocked?: boolean;
}) {
  const { t, locale, id, value, error, type, country, currency, setCurrency, currencyLocked } = props;
  const w = t.wizard;
  const currencyError = error("currency");
  return (
    <>
      <Field id={`${id}-street`} name="street" label={type === "berth" ? w.marina : t.fields.street} defaultValue={value("street")} error={error("street")} required />
      <div className="grid grid-cols-3 gap-4">
        <Field id={`${id}-postalCode`} name="postalCode" label={t.fields.postalCode} defaultValue={value("postalCode")} error={error("postalCode")} />
        <div className="col-span-2">
          <Field id={`${id}-city`} name="city" label={t.fields.city} defaultValue={value("city")} error={error("city")} required />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-4">
          <label className={labelClass}>
            {t.fields.country}
            <SelectBox name="country" value={country} onChange={(e) => props.pickCountry(countryOf(e.target.value))} className={inputClass}>
              {countryOptions(locale).map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </SelectBox>
          </label>
          {setCurrency && (
            <label className={labelClass}>
              {t.fields.currency}
              <SelectBox
                name="currency"
                value={currency}
                disabled={currencyLocked}
                onChange={(e) => setCurrency(e.target.value)}
                aria-invalid={currencyError ? true : undefined}
                aria-describedby={currencyError ? `${id}-currency-error` : currencyLocked ? `${id}-currency-note` : undefined}
                className={inputClass}
              >
                {currencyOptions(locale).map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </SelectBox>
            </label>
          )}
        </div>
        {setCurrency && (
          <p id={`${id}-currency-note`} className="text-sm text-muted">
            {currencyLocked ? t.errors.currencyFixed : w.countryHint}
          </p>
        )}
        {currencyError && (
          <p id={`${id}-currency-error`} className={errorTextClass}>
            {currencyError}
          </p>
        )}
      </div>
    </>
  );
}

// One text field of a step (decimal unless text; own: a country's building field's text for "invalidFormat").
function field({ id, value, error }: StepProps, name: string, label: string, options: { hint?: string; own?: string; text?: boolean } = {}) {
  return (
    <Field
      key={name}
      id={`${id}-${name}`}
      name={name}
      label={label}
      hint={options.hint}
      inputMode={options.text ? undefined : "decimal"}
      defaultValue={value(name)}
      error={error(name, options.own)}
    />
  );
}

// The type's own fields (spec §2's table), with its country's own building field (Sweden's LGH) where it applies.
export function DetailsFields(props: StepProps & { type: PropertyType; ownership: "own" | "rent"; country: Country }) {
  const { t, locale, type, country } = props;
  const w = t.wizard;
  const kind = kindOf(type);
  const own = buildingFields(country)
    .filter((f) => f.shows(type, props.ownership))
    .map((f) => field(props, f.name, f.labels[locale], { hint: f.hint[locale], own: f.invalid[locale] }));
  const details =
    kind === "land"
      ? [field(props, "plotArea", t.fields.plotArea)]
      : kind === "space"
        ? [field(props, "livingArea", w.area), field(props, "spaceNumber", w.spaceNumber, { hint: w.spaceNumberHint, text: true })]
        : kind === "water"
          ? [field(props, "spaceNumber", w.berthNumber, { text: true }), field(props, "berthLength", w.berthLength), field(props, "berthWidth", w.berthWidth)]
          : type === "business"
            ? [field(props, "livingArea", w.area), field(props, "floor", t.fields.floor, { hint: t.floorHint, text: true }), ...own]
            : [
                field(props, "livingArea", t.fields.livingArea),
                field(props, "rooms", t.fields.rooms),
                ...(type === "apartment" ? [field(props, "floor", t.fields.floor, { hint: t.floorHint, text: true })] : []),
                field(props, "buildingFloors", t.fields.buildingFloors),
                field(props, "yearBuilt", t.fields.yearBuilt),
                ...own,
              ];
  return (
    <div className={fieldGridClass}>
      {details.map((detail, i) => (
        <div key={detail.key} className={fieldSpanClass(i, details.length)}>
          {detail}
        </div>
      ))}
    </div>
  );
}

// How the owners got it: the year and price (Other: the year and a note instead, as it has no price), how it was paid
// (none picked until one is: nothing is saved for it), and for a loan its fields.
export function AcquiredFields(props: StepProps & { payment: Payment | null; setPayment: (payment: Payment) => void; currency: string }) {
  const { t, locale, id, value, error, payment } = props;
  const symbol = currencySymbol(locale, props.currency);
  return (
    <>
      <div className="grid grid-cols-2 gap-4">
        {field(props, "purchaseYear", t.fields.yearAcquired)}
        {payment === "other" ? field(props, "paymentNote", t.fields.paymentNote, { hint: t.paymentNoteHint, text: true }) : field(props, "purchasePrice", `${t.fields.purchasePrice} (${symbol})`)}
      </div>
      <Pick id={`${id}-payment`} legend={t.payment} grid="grid-cols-1 sm:grid-cols-3" error={error("payment")}>
        {PAYMENTS.map((option) => (
          <label key={option} className={iconChoiceClass}>
            <input type="radio" name="payment" value={option} checked={payment === option} onChange={() => props.setPayment(option)} className="sr-only" />
            <PaymentIcon payment={option} className={`size-5 ${iconChoiceIconClass}`} />
            {t.payments[option]}
          </label>
        ))}
      </Pick>
      {payment === "loan" && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-0.5">
            <h3 className="font-semibold">{t.loan}</h3>
            <p className="text-xs font-normal text-muted">{t.loanHint}</p>
          </div>
          <LoanFields id={id} t={t} symbol={symbol} value={value} error={(name) => error(name)} />
        </div>
      )}
    </>
  );
}

// The country's land register (Croatia's cadastre, or one reference elsewhere).
export function RegisterFields(props: StepProps & { country: Country }) {
  return <div className="grid gap-4 sm:grid-cols-2">{landRegisterFields(props.country).map((f) => field(props, f.name, f.labels[props.locale], { text: true }))}</div>;
}
