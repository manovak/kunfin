"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { useAppSettings } from "@/components/app-settings";
import { DialogButton, DialogFooter, useCloseWhenDone, useDialogBack } from "@/components/dialog";
import { countryCurrency, DEFAULT_COUNTRY, type Country } from "@/lib/countries";
import { EXTRA_KINDS, NO_EXTRAS, type ExtraCount, type ExtraKind } from "@/lib/extras";
import type { Messages } from "@/lib/i18n/en";
import { plural } from "@/lib/i18n/locale";
import { groupOf, type Use } from "@/lib/uses";
import type { Payment, PropertyType } from "@/lib/validate";
import { asksOwnership, defaultUse, firstErrorView, isPart, missingOn, partsFor, STEPS, typesFor, usesOffered, type MainChoice, type Part, type Start, type StepKey, type View } from "@/lib/wizard";
import { checkRows } from "@/lib/wizard-check";
import { addExtras, saveProperty, type PropertyFormState } from "./actions";
import type { Ownership } from "./extra-fields";
import type { StepProps } from "./property-fields";
import { CheckStep, PartFields, StartStep, StepTitle, WhereStep } from "./wizard-steps";

type T = Messages["property"];

// The steps shown: + Add extra (preset) starts on the second, its card set.
const stepsOf = (preset: boolean): StepKey[] => STEPS.filter((step) => !preset || step !== "what");

// "+ Add property": a dialog in steps (docs/property-types-extras.md §2). What it is (a starting card), which kind and
// where, then Check and add, where the optional parts (its details, how you got it, its extras, the land register)
// can be added now or later. One title
// throughout (Add property, or Add extra), the card picked as its subtitle from the second step on, and each step's
// question at the top of its body; steady, so a step of another height doesn't move them. The step lives here, for the
// subtitle and progress bar (back to the first each time it opens); everything else is the form's, made fresh each time.
// organizationId: the company it goes into (Settings → Properties' company); else the page's company. mains: that
// company's main properties (mainChoices), which a garage, parking spot or storage can belong to. belongsTo: "+ Add
// extra" of that property: the wizard opens on the second step, "Belongs to" set and the kind (any of the three) to pick.
// stay: extras added with "Belongs to" close the window where it was opened (Settings), as + Add extra does.
export function AddPropertyButton({ label, buttonClassName, organizationId, mains = [], belongsTo, stay = false, t }: {
  label: ReactNode;
  buttonClassName: string;
  organizationId?: string;
  mains?: MainChoice[];
  belongsTo?: MainChoice;
  stay?: boolean;
  t: T;
}) {
  const first: Start | null = belongsTo ? "garage_or_parking" : null;
  const [start, setStart] = useState<Start | null>(first);
  const [belongs, setBelongs] = useState(Boolean(belongsTo));
  const [step, setStep] = useState<StepKey>(belongsTo ? "where" : "what");
  const w = t.wizard;
  const steps = stepsOf(Boolean(belongsTo));
  return (
    <DialogButton
      label={label}
      buttonClassName={buttonClassName}
      title={belongsTo ? w.addExtra : t.add}
      // + Add extra has no card of its own (the kind is picked on its first step): the property's street instead.
      subtitle={belongsTo ? belongsTo.street : start && step !== "what" ? w.starts[start].name : undefined}
      progress={{ step: steps.indexOf(step) + 1, of: steps.length }}
      steady
      // + Add extra opens over the Edit's Extras window too: no wider than it (a window over another never is).
      width={belongsTo ? "max-w-2xl" : "max-w-3xl"}
      onOpen={() => {
        setStart(first);
        setBelongs(Boolean(belongsTo));
        setStep(belongsTo ? "where" : "what");
      }}
    >
      <Wizard t={t} organizationId={organizationId} mains={mains} preset={belongsTo} stay={stay} start={start} setStart={setStart} belongs={belongs} setBelongs={setBelongs} steps={steps} step={step} setStep={setStep} />
    </DialogButton>
  );
}

// The form as it stands, name → value (the Check step's rows and what a step still needs).
const answersOf = (form: HTMLFormElement | null): Record<string, string> =>
  form ? Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, typeof value === "string" ? value : ""])) : {};

const OWNED: Record<ExtraKind, Ownership> = { parking: "own", garage: "own", storage: "own" };

// One form for every step and part: those not shown are hidden, not removed, so what was typed in them is sent with
// the last step. Picks that change what a step asks (the card, the kind, the use, ownership, payment, country, the
// counts) are state. The optional parts (details, How you got it, extras, the land register) open from Check and add in
// place of it, inside the same form (not a window of their own: a dialog is put at the end of the page, outside the
// form): their own heading, then Cancel, which puts back what they held, and Save, which goes back to the check. A field
// the server refuses opens what asks it; its Next or Save then comes back to Check and add. One that belongs to a
// property is saved by addExtras, everything else by saveProperty.
function Wizard({ t, organizationId, mains, preset, stay, start, setStart, belongs, setBelongs, steps, step, setStep }: {
  t: T;
  organizationId?: string;
  mains: MainChoice[];
  preset?: MainChoice;
  stay: boolean;
  start: Start | null;
  setStart: (start: Start) => void;
  belongs: boolean;
  setBelongs: (belongs: boolean) => void;
  steps: StepKey[];
  step: StepKey;
  setStep: (step: StepKey) => void;
}) {
  const w = t.wizard;
  const { locale, common } = useAppSettings();
  const form = useRef<HTMLFormElement>(null);
  const [newId] = useState(() => crypto.randomUUID());
  const [type, setType] = useState<PropertyType | "">("");
  const [use, setUse] = useState<Use>("own_use");
  const [ownership, setOwnership] = useState<"own" | "rent">("own");
  const [payment, setPayment] = useState<Payment | null>(null); // none picked: nothing is saved for it
  const [country, setCountry] = useState<Country>(DEFAULT_COUNTRY);
  const [currency, setCurrency] = useState<string>(countryCurrency(DEFAULT_COUNTRY));
  const [counts, setCounts] = useState<ExtraCount>(NO_EXTRAS); // what comes with a main property
  const [ownerships, setOwnerships] = useState(OWNED);
  const [mainId, setMainId] = useState(mains[0]?.id ?? ""); // one that belongs to a property: which, how many, own or rent
  const [extraCount, setExtraCount] = useState(1);
  const [extraOwnership, setExtraOwnership] = useState<Ownership>("own");
  const [missing, setMissing] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [returning, setReturning] = useState(false); // opened from Check and add: Next goes back there
  // The part open over the check; the parts' fields as last saved (their Cancel remounts them with these: round) and the
  // picks they held when it opened.
  const [part, setPart] = useState<Part | null>(null);
  const [kept, setKept] = useState<Record<string, string>>({});
  const [round, setRound] = useState(0);
  const held = useRef({ payment, counts, ownerships });

  const rented = start !== null && asksOwnership(start) && groupOf(use) !== "rental" && ownership === "rent";
  // The parts this one has (a rented home's land register isn't asked, nor a berth's: it has a concession instead).
  const parts = type ? partsFor(start, belongs).filter((p) => p !== "register" || (!rented && type !== "berth")) : [];

  // The step shown, from its top (the dialog's inside keeps its scroll otherwise). Focus goes to its question (the
  // heading at the top of its body) in an effect, once it is shown, so a screen reader reads it; to the first field with
  // an error instead when Next found an answer missing (tries) or a save came back refused (state).
  const show = (next: StepKey) => {
    setStep(next);
    form.current?.scrollIntoView({ block: "start" });
  };
  const open = (next: Part) => {
    held.current = { payment, counts, ownerships };
    setPart(next);
    form.current?.scrollIntoView({ block: "start" });
  };
  const [tries, setTries] = useState(0);
  const [state, formAction, pending] = useActionState(async (previous: PropertyFormState, data: FormData) => {
    const extra = data.get("belongs") === "main";
    const result = extra ? await addExtras(String(data.get("mainId") ?? ""), previous, data) : await saveProperty(previous, data);
    // One that belongs to a property asks everything on the second step.
    const back = firstErrorView(Object.keys(result.errors ?? {}), extra ? [] : parts);
    if (back && isPart(back)) open(back);
    else if (back) {
      setReturning(true);
      show(back);
    }
    return result;
  }, {});
  useCloseWhenDone(state); // extras saved with stay (+ Add extra, or Belongs to from Settings): the window closes
  const seen = useRef({ step, part, tries, state });
  useEffect(() => {
    const was = seen.current;
    seen.current = { step, part, tries, state };
    const refused = state !== was.state && Object.keys(state.errors ?? {}).length > 0;
    // The first field with an error on the step shown (a pick's fieldset: its first card); the other steps are hidden.
    const invalid = tries !== was.tries || refused
      ? [...(form.current?.querySelectorAll<HTMLElement>('input[aria-invalid="true"], select[aria-invalid="true"], [data-invalid] input') ?? [])].find((el) => !el.closest("[hidden]"))
      : undefined;
    if (invalid) invalid.focus();
    // A part saved or cancelled: back to the row whose Add or Change opened it.
    else if (was.part && !part) form.current?.querySelector<HTMLElement>(`[data-row="${was.part}"]`)?.focus();
    else if (was.step !== step || was.part !== part) [...(form.current?.querySelectorAll<HTMLElement>("[data-step-title]") ?? [])].find((el) => !el.closest("[hidden]"))?.focus();
  }, [step, part, tries, state]);

  const pickStart = (next: Start) => {
    setStart(next);
    const types = typesFor(next);
    setType(types.length === 1 ? types[0] : types.find((option) => option === type) ?? "");
    setUse(defaultUse(next));
    setOwnership("own");
    setBelongs(false);
    setReturning(false); // another card asks again from its second step
    setMissing([]);
  };
  const pickType = (next: PropertyType) => {
    setType(next);
    if (start && !usesOffered(start, next).includes(use)) setUse(defaultUse(start));
  };
  // A card picked on the first step is its answer (StartStep's go): on to the second; from Check and add's Change, the
  // same card goes back there, another asks again from the second.
  const go = (next: Start) => {
    if (next !== start) pickStart(next);
    show(next === start && returning ? "check" : "where");
  };
  const pickCountry = (next: Country) => {
    setCountry(next);
    setCurrency(countryCurrency(next));
  };
  const next = () => {
    const values = answersOf(form.current);
    const gaps = missingOn(step, values);
    setMissing(gaps);
    if (gaps.length > 0) return setTries(tries + 1);
    setAnswers(values);
    show(returning ? "check" : steps[steps.indexOf(step) + 1]);
  };
  const back = () => show(steps[steps.indexOf(step) - 1]);
  const change = (to: View) => {
    if (isPart(to)) return open(to);
    setReturning(true);
    show(to);
  };
  // A part's Save: what it holds now counts (a rented extra still needs its rent and since), back to the check.
  const savePart = () => {
    if (!part) return;
    const values = answersOf(form.current);
    const gaps = missingOn(part, values);
    setMissing(gaps);
    if (gaps.length > 0) return setTries(tries + 1);
    setAnswers(values);
    setKept(values);
    setPart(null);
  };
  // Its Cancel: the picks it held, and its fields mounted again with what they held (kept), back to the check.
  const cancelPart = () => {
    setPayment(held.current.payment);
    setCounts(held.current.counts);
    setOwnerships(held.current.ownerships);
    setRound(round + 1);
    setMissing([]);
    setPart(null);
  };
  useDialogBack(part ? cancelPart : null); // Esc and × with a part open: its Cancel, back to the check

  const error = (name: string, own?: string) => {
    if (missing.includes(name)) return t.errors.required;
    const refused = state.errors?.[name as keyof NonNullable<PropertyFormState["errors"]>];
    return refused && (refused === "invalidFormat" && own ? own : t.errors[refused]);
  };
  const value = (name: string) => kept[name] ?? state.values?.[name as keyof NonNullable<PropertyFormState["values"]>] ?? "";
  const props: StepProps = { t, locale, id: newId, value, error };
  const first = step === steps[0];
  const last = step === "check";
  const kind = EXTRA_KINDS.find((k) => k === type);
  // The main button names what it adds: "Add property", or "Add 2 parking spots". None on the first step: a card goes on.
  // A part open: Cancel and Save, back to the check.
  const save = part ? common.save : step === "what" ? undefined : !last ? w.next : belongs && kind ? plural(locale, extraCount, w.addExtras[kind]) : t.add;
  const partTitle = (p: Part) => (p === "details" && type ? t.detailsTitle[type] : p === "acquired" ? w.howGotIt : p === "extras" ? t.extras.title : country === "HR" ? t.cadastre : t.landRegister);
  const belonging = {
    on: belongs,
    set: setBelongs,
    mains,
    preset,
    stay,
    mainId,
    setMainId,
    count: extraCount,
    setCount: setExtraCount,
    ownership: extraOwnership,
    setOwnership: setExtraOwnership,
  };

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Enter in the form's fields, keyboard only by nature
    <form
      ref={form}
      noValidate
      // Enter in a text field goes on, as Next (or a part's Save) does; on the check itself, Enter submits and saves (a
      // form with several text fields and no submit button would not submit on its own).
      onKeyDown={(event) => {
        if ((last && !part) || event.key !== "Enter" || event.nativeEvent.isComposing) return;
        if (!(event.target instanceof HTMLInputElement) || event.target.type !== "text") return;
        event.preventDefault();
        if (part) savePart();
        else next();
      }}
      // Only the check saves. Not the form's action: React resets a form after its action, a refused one too, and the
      // picks held in state (card, kind, use, country…) would then show and send the radios' and selects' first values.
      // Calling the action in a transition never resets the form.
      onSubmit={(event) => {
        event.preventDefault();
        if (part) return savePart();
        if (!last) return next();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
      className="flex scroll-mt-5 flex-col gap-5"
    >
      <input type="hidden" name="newId" value={newId} />
      {organizationId && <input type="hidden" name="organizationId" value={organizationId} />}
      {steps.includes("what") && (
        <div hidden={step !== "what"}>
          <StartStep {...props} start={start} pick={pickStart} go={go} />
        </div>
      )}
      {start && (
        <>
          <div hidden={step !== "where"} className="flex flex-col gap-5">
            {/* What the step asks: the kind (when the card has two), and the address or the property it belongs to.
                + Add extra asks no address: its kind's question (What comes with it?) is the step's. */}
            {!preset && <StepTitle title={typesFor(start).length > 1 ? (belongs ? w.where.kindMain : w.where.kind) : belongs ? w.where.main : w.where.one} />}
            <WhereStep
              {...props}
              belonging={belonging}
              start={start}
              type={type}
              pickType={pickType}
              use={use}
              setUse={setUse}
              ownership={ownership}
              setOwnership={setOwnership}
              country={country}
              pickCountry={pickCountry}
              currency={currency}
              setCurrency={setCurrency}
            />
          </div>
          {type &&
            parts.map((p) => (
              <div key={p} hidden={!last || part !== p} className="flex flex-col gap-5">
                <StepTitle title={partTitle(p)} />
                {/* Keyed with round: a part's Cancel mounts its fields again with what they held (value: kept). */}
                <PartFields
                  key={round}
                  {...props}
                  part={p}
                  type={type}
                  rented={rented}
                  ownership={ownership}
                  payment={payment}
                  setPayment={setPayment}
                  country={country}
                  currency={currency}
                  counts={counts}
                  setCount={(k, n) => setCounts({ ...counts, [k]: n })}
                  ownerships={ownerships}
                  setOwnership={(k, o) => setOwnerships({ ...ownerships, [k]: o })}
                />
              </div>
            ))}
          {last && (
            <div hidden={part !== null} className="flex flex-col gap-5">
              <StepTitle title={w.check} />
              <CheckStep t={t} rows={checkRows(t, locale, answers, preset ? [preset] : mains)} change={change} />
            </div>
          )}
        </>
      )}
      <DialogFooter
        failed={state.failed ? t.saveFailed : undefined}
        pending={pending}
        save={save}
        cancel={first || part ? t.cancel : w.back}
        back={part ? cancelPart : first ? undefined : back}
        next={part ? savePart : last ? undefined : next}
      />
    </form>
  );
}
