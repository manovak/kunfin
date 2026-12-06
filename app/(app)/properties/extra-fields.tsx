"use client";

import { DateField } from "@/components/date-field";
import { Field, SelectBox } from "@/components/form-parts";
import { MinusIcon, PlusIcon } from "@/components/icons";
import { BelongsIcon, PropertyTypeIcon } from "@/components/property-type-icon";
import { currencySymbol } from "@/lib/currency";
import { EXTRA_KINDS, extraNames, MAX_EXTRAS, NO_EXTRAS, type ExtraCount, type ExtraKind } from "@/lib/extras";
import { countButtonClass, countLineClass, countRowClass, errorTextClass, iconChoiceClass, iconChoiceIconClass, inputClass, labelClass, rowSegmentClass, rowSegmentedClass } from "@/lib/ui";
import type { MainChoice } from "@/lib/wizard";
import { Pick, type StepProps } from "./property-fields";

// The Add property wizard's extras (lib/extras.ts): the Extras part of Check and add for an apartment, house or
// business space, and "Belongs to a property" on step 2 for a garage, parking spot or storage. Each kind's fields are
// named `${kind}Count`, `${kind}Ownership`, `${kind}Rent` and `${kind}Since` (parseExtras).

export type Ownership = "own" | "rent";
const OWNERSHIPS = ["own", "rent"] as const;

// One kind in a grey box: its icon and name, how many (− n +; min the least), and once above 0, inside the box, an Own |
// Rent switch on a line of its own (its hidden radios named for screen readers with the kind and the question), and for
// a rented one its rent and since. currency: the main property's, for the rent's symbol.
function ExtraKindFields(props: StepProps & {
  kind: ExtraKind;
  count: number;
  setCount: (count: number) => void;
  min: number;
  ownership: Ownership;
  setOwnership: (ownership: Ownership) => void;
  currency: string;
}) {
  const { t, locale, id, value, error, kind, count, min, ownership } = props;
  const w = t.wizard;
  return (
    <div className={countRowClass}>
      <div className={countLineClass}>
        <span className="flex items-center gap-3">
          <PropertyTypeIcon type={kind} className="size-5 shrink-0 text-muted" />
          {t.types[kind]}
        </span>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => count > min && props.setCount(count - 1)} aria-disabled={count <= min} aria-label={w.oneFewer[kind]} className={countButtonClass}>
            <MinusIcon />
          </button>
          <output aria-live="polite" className="w-6 text-center tabular-nums">
            {count}
          </output>
          <button type="button" onClick={() => count < MAX_EXTRAS && props.setCount(count + 1)} aria-disabled={count >= MAX_EXTRAS} aria-label={w.oneMore[kind]} className={countButtonClass}>
            <PlusIcon />
          </button>
        </div>
        <input type="hidden" name={`${kind}Count`} value={count} />
      </div>
      {error(`${kind}Count`) && <p className={errorTextClass}>{error(`${kind}Count`)}</p>}
      {count > 0 && (
        <fieldset className={`${rowSegmentedClass} self-start`}>
          {/* The kind names the group (the box shows it), so two kinds' switches differ. */}
          <legend className="sr-only">
            {t.types[kind]}: {count > 1 ? w.ownQuestion.other : w.ownQuestion.one}
          </legend>
          {OWNERSHIPS.map((option) => (
            <label key={option} className={rowSegmentClass}>
              <input type="radio" name={`${kind}Ownership`} value={option} checked={ownership === option} onChange={() => props.setOwnership(option)} className="sr-only" />
              {w.ownSwitch[option]}
            </label>
          ))}
        </fieldset>
      )}
      {count > 0 && ownership === "rent" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            id={`${id}-${kind}Rent`}
            name={`${kind}Rent`}
            label={(count > 1 ? w.rentMonthEach : w.rentMonth).replace("{symbol}", currencySymbol(locale, props.currency))}
            inputMode="decimal"
            defaultValue={value(`${kind}Rent`)}
            error={error(`${kind}Rent`)}
            required
          />
          <DateField id={`${id}-${kind}Since`} name={`${kind}Since`} label={w.since} defaultValue={value(`${kind}Since`)} error={error(`${kind}Since`)} required />
          <p className="text-sm text-muted sm:col-span-2">{w.rentAsCost}</p>
        </div>
      )}
    </div>
  );
}

// "Added as Parking 1, Parking 2. You can rename them later." ("it" for one) from: the extras the property has already (extraNames).
function NamedAs({ t, count, from }: { t: StepProps["t"]; count: ExtraCount; from?: ExtraCount }) {
  const names = extraNames(count, t.extraNames, from);
  return names.length > 0 ? <p className="text-sm text-muted">{t.wizard.namedAs[names.length > 1 ? "other" : "one"].replace("{names}", names.join(", "))}</p> : null;
}

// The Extras part of Check and add: Garage, Parking spot and Storage (step 1's order), each from 0.
export function ExtrasStep(props: StepProps & {
  counts: ExtraCount;
  setCount: (kind: ExtraKind, count: number) => void;
  ownerships: Record<ExtraKind, Ownership>;
  setOwnership: (kind: ExtraKind, ownership: Ownership) => void;
  currency: string;
}) {
  return (
    <div className="flex flex-col gap-5">
      {EXTRA_KINDS.map((kind) => (
        <ExtraKindFields
          key={kind}
          {...props}
          kind={kind}
          count={props.counts[kind]}
          setCount={(count) => props.setCount(kind, count)}
          min={0}
          ownership={props.ownerships[kind]}
          setOwnership={(ownership) => props.setOwnership(kind, ownership)}
        />
      ))}
      <NamedAs t={props.t} count={props.counts} />
    </div>
  );
}

// What "Belongs to a property" asks for a garage, parking spot or storage, on its own (lib/wizard.ts offersBelongs).
export type Belonging = {
  on: boolean;
  set: (on: boolean) => void;
  mains: MainChoice[]; // the company's main properties (mainChoices)
  preset?: MainChoice; // + Add extra: the property is set
  stay?: boolean; // opened from Settings: the window closes there once they are added
  mainId: string;
  setMainId: (id: string) => void;
  count: number;
  setCount: (count: number) => void;
  ownership: Ownership;
  setOwnership: (ownership: Ownership) => void;
};

// On its own, or Belongs to a property (none: the option can't be picked, and says why). + Add extra asks neither.
export function BelongsPick({ t, id, belonging }: { t: StepProps["t"]; id: string; belonging: Belonging }) {
  const w = t.wizard;
  if (belonging.preset) return <input type="hidden" name="belongs" value="main" />;
  const none = belonging.mains.length === 0;
  return (
    <Pick id={`${id}-belongs`} legend={w.belongs} grid="grid-cols-2">
      {(["alone", "main"] as const).map((option) => (
        <label key={option} className={`${iconChoiceClass} has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60`}>
          <input
            type="radio"
            name="belongs"
            value={option}
            checked={belonging.on === (option === "main")}
            disabled={option === "main" && none}
            aria-describedby={option === "main" && none ? `${id}-belongs-none` : undefined}
            onChange={() => belonging.set(option === "main")}
            className="sr-only"
          />
          <BelongsIcon belongs={option} className={`size-5 ${iconChoiceIconClass}`} />
          {w.belongsOptions[option]}
        </label>
      ))}
      {none && (
        <p id={`${id}-belongs-none`} className="col-span-2 text-xs text-muted">
          {w.noMains}
        </p>
      )}
    </Pick>
  );
}

// Belongs to a property: which one (the address and use are its), then how many of the kind picked, own or rent.
export function BelongsFields(props: StepProps & { belonging: Belonging; kind: ExtraKind | undefined }) {
  const { t, belonging: b, kind } = props;
  const w = t.wizard;
  const main = b.preset ?? b.mains.find((m) => m.id === b.mainId);
  return (
    <>
      {b.preset ? (
        <>
          <input type="hidden" name="mainId" value={b.preset.id} />
          {/* + Add extra: the window closes where it was opened (the Overview, Settings), no page change. */}
          <input type="hidden" name="stay" value="1" />
        </>
      ) : (
        <label className={labelClass}>
          {b.stay && <input type="hidden" name="stay" value="1" />}
          {w.mainLabel}
          <SelectBox name="mainId" value={b.mainId} onChange={(e) => b.setMainId(e.target.value)} className={inputClass}>
            {b.mains.map((m) => (
              <option key={m.id} value={m.id}>
                {m.street}
              </option>
            ))}
          </SelectBox>
        </label>
      )}
      {main && <p className="text-sm wrap-anywhere text-muted">{w.followsMain.replace("{street}", main.street)}</p>}
      {kind && (
        <>
          <ExtraKindFields {...props} kind={kind} count={b.count} setCount={b.setCount} min={1} ownership={b.ownership} setOwnership={b.setOwnership} currency={main?.currency ?? "EUR"} />
          <NamedAs t={t} count={{ ...NO_EXTRAS, [kind]: b.count }} from={main?.extras} />
        </>
      )}
    </>
  );
}
