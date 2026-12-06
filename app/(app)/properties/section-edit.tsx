"use client";

import { startTransition, useActionState, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useAppSettings } from "@/components/app-settings";
import { DialogButton, DialogFooter, useCloseWhenDone } from "@/components/dialog";
import { Field } from "@/components/form-parts";
import { countryCurrency, countryOf, type Country } from "@/lib/countries";
import type { Messages } from "@/lib/i18n/en";
import { todayIso } from "@/lib/i18n/locale";
import { landRegisterFields } from "@/lib/land-register";
import { photoPlace } from "@/lib/photo";
import { sameKindTypes, type Section } from "@/lib/property-sections";
import { propertyFormValues, type Property } from "@/lib/property-values";
import { buttonRowClass, confirmDialogClass, dangerButtonClass, errorTextClass, secondaryButtonClass } from "@/lib/ui";
import { groupOf, propertyUseOn, usesFor, type UsePeriod } from "@/lib/uses";
import { PAYMENTS, PROPERTY_TYPES, type Payment, type PropertyField, type PropertyType } from "@/lib/validate";
import { savePropertyPhoto, savePropertySection, type PropertyFormState } from "./actions";
import { PhotoField } from "./photo-field";
import { UseField } from "./use-field";
import { AcquiredFields, AddressFields, DetailsFields, kindQuestion, OwnershipPick, RegisterFields, TypePick, type StepProps } from "./property-fields";

type T = Messages["property"];
// The property as saved, its use history, and whether its currency is fixed (it has amounts: a lease, a cost, a bill;
// the database refuses a change too; only Where needs it). main: an extra's main property's street (How you got it
// says its rent is among its running costs).
export type Edited = { property: Property; uses: UsePeriod[]; currencyFixed?: boolean; main?: string };
type Button = { label: ReactNode; ariaLabel?: string; buttonClassName: string; title: string };

// What a section saves but doesn't show (the fields of a kind or a payment not shown, Croatia's cadastre for another
// country): sent as saved after the fields shown, so a field shown wins (FormData.get takes the first) and nothing
// that is hidden is emptied, as the long form kept them. The land_register keys need none: the server changes only
// the keys a form sends (parseSection).
const DETAILS = ["floor", "buildingFloors", "livingArea", "rooms", "yearBuilt", "plotArea", "spaceNumber", "berthLength", "berthWidth"];
const PURCHASE_AND_LOAN = ["purchaseYear", "purchasePrice", "paymentNote", "ownFunds", "loanAmount", "loanPayment", "loanStart", "loanEnd"];
const CADASTRE = landRegisterFields("HR").map((f) => f.name);

// One section of a property's Edit (lib/property-sections.ts) in a dialog over it: the wizard's fields for it, then
// Cancel and Save, saved on its own (savePropertySection). Its button: the overview row's Change, or Housing's arrow
// (How you got it). title: the section's name.
export function SectionEdit({ section, label, ariaLabel, buttonClassName, title, t, ...edited }: Button & Edited & { section: Section; t: T }) {
  return (
    <DialogButton label={label} ariaLabel={ariaLabel} buttonClassName={buttonClassName} title={title} width="max-w-2xl">
      <SectionForm section={section} t={t} {...edited} />
    </DialogButton>
  );
}

// The photo's Change: PhotoField (its upload and Position photo, as before), then Cancel and Save (savePropertyPhoto).
export function PhotoEdit({ label, ariaLabel, buttonClassName, title, t, property }: Button & { t: T; property: Property }) {
  return (
    <DialogButton label={label} ariaLabel={ariaLabel} buttonClassName={buttonClassName} title={title} width="max-w-2xl">
      <PhotoForm t={t} property={property} />
    </DialogButton>
  );
}

// Saved through onSubmit in a transition, not the form's action: React resets a form after its action, a refused one
// too, and the picks held in state (type, country, payment…) would then show and send the first radio or option.
// keptOnly: the names sent only by kept inputs (data-kept), noted at submit, so a refusal of one (no field shows it)
// still says the save failed.
export function useSectionAction(action: (state: PropertyFormState, form: FormData) => Promise<PropertyFormState>) {
  const [state, formAction, pending] = useActionState(action, {});
  const [keptOnly, setKeptOnly] = useState<string[]>([]);
  useCloseWhenDone(state);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = [...event.currentTarget.elements].flatMap((el) => (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement ? [el] : []));
    const shown = new Set(fields.filter((el) => !("kept" in el.dataset)).map((el) => el.name));
    setKeptOnly(fields.filter((el) => "kept" in el.dataset && !shown.has(el.name)).map((el) => el.name));
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  };
  const hiddenRefusal = Object.keys(state.errors ?? {}).some((name) => keptOnly.includes(name));
  return { state, pending, submit, failed: state.failed || hiddenRefusal };
}

function PhotoForm({ t, property }: { t: T; property: Property }) {
  const { common } = useAppSettings();
  const { pending, submit, failed } = useSectionAction(savePropertyPhoto.bind(null, property.id));
  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <PhotoField propertyId={property.id} hasPhoto={property.photo_path !== null} place={photoPlace(property.photo_x, property.photo_y, property.photo_zoom)} t={t.photo} />
      <DialogFooter failed={failed ? t.saveFailed : undefined} pending={pending} save={common.save} cancel={t.cancel} />
    </form>
  );
}

function SectionForm({ section, t, property, uses, currencyFixed, main }: Edited & { section: Section; t: T }) {
  const { locale, common } = useAppSettings();
  const { state, pending, submit, failed } = useSectionAction(savePropertySection.bind(null, property.id, section));
  const saved: Record<string, string> = propertyFormValues(property, locale);
  const typed: Record<string, string | undefined> = state.values ?? {};
  const value = (name: string) => typed[name] ?? saved[name] ?? "";
  // error: in words; own: a country's building field's text for "invalidFormat".
  const error = (name: string, own?: string) => {
    const refused = state.errors?.[name as PropertyField];
    return refused && (refused === "invalidFormat" && own ? own : t.errors[refused]);
  };
  const props: StepProps = { t, locale, id: `${property.id}-${section}`, value, error };
  const type = PROPERTY_TYPES.find((option) => option === property.type) ?? "apartment";
  const country = countryOf(property.country);
  const kept = (names: string[]) => names.map((name) => <input key={name} type="hidden" name={name} value={value(name)} data-kept />);
  const fields: Record<Section, ReactNode> = {
    // An extra's own name ("Parking 1"), at most 100 characters as the database allows.
    name: <Field id={`${property.id}-name`} name="name" label={t.extras.name} defaultValue={value("name")} error={error("name")} maxLength={100} required />,
    what: <WhatFields props={props} type={type} uses={uses} state={state} />,
    where: <WhereFields props={props} type={type} saved={saved} currencyFixed={currencyFixed ?? false} />,
    details: (
      <>
        <DetailsFields {...props} type={type} ownership={property.ownership === "rent" ? "rent" : "own"} country={country} />
        {kept(DETAILS)}
      </>
    ),
    acquired: (
      <>
        <AcquiredSection props={props} saved={saved} uses={uses} currency={property.currency} main={property.main_property_id && main !== undefined ? { id: property.main_property_id, street: main } : null} />
        {kept(PURCHASE_AND_LOAN)}
      </>
    ),
    landRegister: (
      <>
        <RegisterFields {...props} country={country} />
        {kept(CADASTRE)}
      </>
    ),
  };
  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      {fields[section]}
      <DialogFooter failed={failed ? t.saveFailed : undefined} pending={pending} save={common.save} cancel={t.cancel} />
    </form>
  );
}

// What and use: the type, only within its kind (none to pick when its kind has one type), and the use with its
// history (UseField), saved together.
function WhatFields({ props, type: savedType, uses, state }: { props: StepProps; type: PropertyType; uses: UsePeriod[]; state: PropertyFormState }) {
  const { t, locale, id, error } = props;
  const [type, setType] = useState(savedType);
  const types = sameKindTypes(savedType);
  return (
    <>
      {types.length > 1 ? (
        <TypePick t={t} id={id} legend={kindQuestion(t, locale, types)} types={types} type={type} pickType={setType} error={error("type")} />
      ) : (
        <>
          <input type="hidden" name="type" value={type} />
          {error("type") && <p className={errorTextClass}>{error("type")}</p>}
        </>
      )}
      <UseField t={t} propertyId={id} saved={uses} state={state} offered={usesFor(type)} type={type} />
    </>
  );
}

// Where: the address, the country and its currency (picking a country picks its currency, unless it is fixed).
function WhereFields({ props, type, saved, currencyFixed }: { props: StepProps; type: PropertyType; saved: Record<string, string>; currencyFixed: boolean }) {
  const [country, setCountry] = useState<Country>(() => countryOf(props.value("country")));
  const [currency, setCurrency] = useState(() => props.value("currency") || saved.currency);
  const pickCountry = (next: Country) => {
    setCountry(next);
    if (!currencyFixed) setCurrency(countryCurrency(next));
  };
  return <AddressFields {...props} type={type} country={country} pickCountry={pickCountry} currency={currency} setCurrency={setCurrency} currencyLocked={currencyFixed} />;
}

// How you got it: who owns it (asked for any use but a rental, which is always owned), and for one the owners own how
// it was paid, its purchase and its loan. Leaving a saved loan (another payment, or We rent it) asks first: its payments
// stop counting, so past results change; keeping it leaves the choices as they were.
// main: an extra's main property: its rent is one of its running costs (not Housing), further down its Edit, so a
// change here leaves it as it is, and a rented one's hint says so.
function AcquiredSection({ props, saved, uses, currency, main }: { props: StepProps; saved: Record<string, string>; uses: UsePeriod[]; currency: string; main: { id: string; street: string } | null }) {
  const { t, id, value, error } = props;
  const rental = groupOf(propertyUseOn(uses, todayIso())) === "rental";
  const [ownership, setOwnership] = useState<"own" | "rent">(() => (value("ownership") === "rent" ? "rent" : "own"));
  const [payment, setPayment] = useState<Payment | null>(() => PAYMENTS.find((p) => p === value("payment")) ?? null); // none picked: none saved
  const owned = rental || ownership === "own";
  const savedLoan = saved.payment === "loan" && Boolean(saved.loanPayment || saved.loanAmount);
  const confirm = useRef<HTMLDialogElement>(null);
  const [asked, setAsked] = useState<(() => void) | null>(null);
  const leaveLoan = (apply: () => void) => {
    if (!savedLoan || payment !== "loan") return apply();
    setAsked(() => apply);
    confirm.current?.showModal();
  };
  const answer = (leave: boolean) => {
    confirm.current?.close();
    if (leave) asked?.();
    setAsked(null);
  };
  return (
    <>
      {(!rental || error("ownership")) && (
        <OwnershipPick
          t={t}
          id={id}
          ownership={ownership}
          pick={(next) => (next === "rent" ? leaveLoan(() => setOwnership(next)) : setOwnership(next))}
          error={error("ownership")}
          hint={ownership === "rent" ? (main ? t.extras.rentBelow : t.ownershipRentHint) : undefined}
        />
      )}
      {owned && <AcquiredFields {...props} payment={payment} setPayment={(next) => (next === "loan" ? setPayment(next) : leaveLoan(() => setPayment(next)))} currency={currency} />}
      <dialog ref={confirm} role="alertdialog" aria-labelledby={`${id}-loan-question`} onCancel={() => setAsked(null)} className={confirmDialogClass}>
        <div className="flex flex-col gap-5">
          <p id={`${id}-loan-question`} className="text-lg font-semibold">
            {t.leaveLoanQuestion}
          </p>
          <div className={buttonRowClass}>
            <button type="button" onClick={() => answer(false)} className={secondaryButtonClass}>
              {t.keepLoan}
            </button>
            <button type="button" onClick={() => answer(true)} className={dangerButtonClass}>
              {t.leaveLoan}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}

