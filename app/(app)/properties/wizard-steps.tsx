"use client";

import { useRef } from "react";
import { StartIcon, UseIcon } from "@/components/property-type-icon";
import type { Country } from "@/lib/countries";
import type { Messages } from "@/lib/i18n/en";
import { capsLabelClass, iconChoiceClass, iconChoiceIconClass, iconTileChoiceClass, iconTileHintClass, rowClass, smallButtonClass, stepTitleClass } from "@/lib/ui";
import { nameOfUse } from "@/lib/use-name";
import { groupOf, type Use } from "@/lib/uses";
import type { Payment, PropertyType } from "@/lib/validate";
import { EXTRA_KINDS, type ExtraCount, type ExtraKind } from "@/lib/extras";
import { asksOwnership, isPart, offersBelongs, STARTS, typesFor, usesOffered, type Part, type Start, type View } from "@/lib/wizard";
import type { CheckRow } from "@/lib/wizard-check";
import { BelongsFields, BelongsPick, ExtrasStep, type Belonging, type Ownership } from "./extra-fields";
import { AcquiredFields, AddressFields, DetailsFields, kindQuestion, OwnershipPick, Pick, RegisterFields, TypePick, type StepProps } from "./property-fields";

type T = Messages["property"];

// The question at the top of a step's body, with a muted hint under it (All optional); the wizard puts focus on it as
// the step opens (data-step-title).
export function StepTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <h3 tabIndex={-1} data-step-title className={`${stepTitleClass} outline-none`}>
        {title}
      </h3>
      {hint && <p className="text-sm text-muted">{hint}</p>}
    </div>
  );
}

// 1 · What are you adding? The ten starting cards, each an icon, a name and a muted line (compact tiles on a phone).
// Picking one is the answer: a click, a tap, Enter or Space on a card goes on (go); the arrow keys only move the pick.
export function StartStep({ t, id, start, pick, go }: StepProps & { start: Start | null; pick: (start: Start) => void; go: (start: Start) => void }) {
  const w = t.wizard;
  // The browser clicks the radio an arrow key moves to (React's onChange comes from that click): not an answer.
  const arrowed = useRef(false);
  return (
    <Pick id={`${id}-start`} legend={w.what} grid="grid-cols-2" step>
      {STARTS.map((s) => (
        <label key={s} className={iconTileChoiceClass}>
          <input
            type="radio"
            name="start"
            value={s}
            checked={start === s}
            onChange={() => pick(s)}
            onClick={(event) => {
              // The second click of a double-click would land on the next step's first card: once is enough.
              if (!arrowed.current && event.detail < 2) go(s);
              arrowed.current = false;
            }}
            onKeyDown={(event) => {
              if (event.key.startsWith("Arrow")) arrowed.current = true;
              if (event.key !== "Enter") return;
              event.preventDefault(); // not the form's submit
              go(s);
            }}
            onKeyUp={() => {
              arrowed.current = false;
            }}
            className="sr-only"
          />
          <StartIcon start={s} className={`size-6 ${iconChoiceIconClass}`} />
          <span>
            {w.starts[s].name}
            <span className={iconTileHintClass}>{w.starts[s].hint}</span>
          </span>
        </label>
      ))}
    </Pick>
  );
}

// 2 · Which kind, and where? The kind when the card has two, the use when the card leaves it open, who owns it when
// the card asks (never for a rental), then the address, the country and its currency. A garage, parking spot or storage
// can instead belong to a property (belonging): then the property, how many and own or rent (+ Add extra: the
// property is set, and the kind is any of the three).
export function WhereStep(props: StepProps & {
  belonging: Belonging;
  start: Start;
  type: PropertyType | "";
  pickType: (type: PropertyType) => void;
  use: Use;
  setUse: (use: Use) => void;
  ownership: "own" | "rent";
  setOwnership: (ownership: "own" | "rent") => void;
  country: Country;
  pickCountry: (country: Country) => void;
  currency: string;
  setCurrency: (currency: string) => void;
}) {
  const { t, locale, id, error, start, type, belonging } = props;
  const w = t.wizard;
  const types = belonging.preset ? [...EXTRA_KINDS] : typesFor(start);
  const offered = type ? usesOffered(start, type) : [];
  return (
    <div className="flex flex-col gap-5">
      {types.length > 1 ? (
        <TypePick
          t={t}
          id={id}
          legend={belonging.preset ? w.extraKind : kindQuestion(t, locale, types)}
          step={Boolean(belonging.preset)}
          types={types}
          type={type}
          pickType={props.pickType}
          error={error("type")}
        />
      ) : (
        <input type="hidden" name="type" value={type} />
      )}
      {offersBelongs(start) && <BelongsPick t={t} id={id} belonging={belonging} />}
      {belonging.on ? <BelongsFields {...props} kind={EXTRA_KINDS.find((kind) => kind === type)} /> : <OnItsOwn {...props} offered={offered} />}
    </div>
  );
}

// The use, who owns it and the address, for a property on its own (not one that belongs to another).
function OnItsOwn(props: Parameters<typeof WhereStep>[0] & { offered: Use[] }) {
  const { t, id, error, start, type, use, ownership, offered } = props;
  const w = t.wizard;
  return (
    <>
      {offered.length > 1 ? (
        <Pick id={`${id}-use`} legend={w.useQuestion} grid="grid-cols-2 sm:grid-cols-3" error={typesFor(start).length > 1 ? undefined : error("type")}>
          {offered.map((option) => (
            <label key={option} className={iconChoiceClass}>
              <input type="radio" name="use" value={option} checked={use === option} onChange={() => props.setUse(option)} className="sr-only" />
              <UseIcon use={option} className={`size-5 ${iconChoiceIconClass}`} />
              {nameOfUse(t, option, type)}
            </label>
          ))}
        </Pick>
      ) : (
        <input type="hidden" name="use" value={use} />
      )}
      {asksOwnership(start) && groupOf(use) !== "rental" && <OwnershipPick t={t} id={id} ownership={ownership} pick={props.setOwnership} error={error("ownership")} />}
      <AddressFields {...props} />
    </>
  );
}

// An optional part opened from Check and add: the type's own fields (spec §2's table), how the owners got it (or that
// the rent goes on Housing, for one they rent), what comes with it (a main property's extras), or the land register.
export function PartFields(props: StepProps & {
  part: Part;
  type: PropertyType;
  rented: boolean;
  ownership: "own" | "rent";
  payment: Payment | null;
  setPayment: (payment: Payment) => void;
  country: Country;
  currency: string;
  counts: ExtraCount;
  setCount: (kind: ExtraKind, count: number) => void;
  ownerships: Record<ExtraKind, Ownership>;
  setOwnership: (kind: ExtraKind, ownership: Ownership) => void;
}) {
  const { t, part, rented } = props;
  if (part === "details") return <DetailsFields {...props} />;
  if (part === "acquired") return rented ? <p className="text-sm text-muted">{t.wizard.rentLater}</p> : <AcquiredFields {...props} />;
  if (part === "extras") return <ExtrasStep {...props} />;
  return <RegisterFields {...props} />;
}

// Check and add: a grey row per answer, its Change (Add for one not given) opening the step that asks it; the optional
// parts after What and Where, under "Optional · now or later", each opening its fields over the check.
export function CheckStep({ t, rows, change }: { t: T; rows: CheckRow[]; change: (view: View) => void }) {
  const w = t.wizard;
  const line = (row: CheckRow) => (
    <li key={row.key} className={`${rowClass} flex items-center justify-between gap-3`}>
      <div className="flex min-w-0 flex-col">
        <span className="text-sm text-muted">{row.label}</span>
        <span className={`wrap-anywhere ${row.empty ? "text-muted" : ""}`}>{row.value}</span>
      </div>
      <div className="shrink-0">
        <button type="button" data-row={row.key} onClick={() => change(row.step)} aria-label={`${row.empty ? w.addMissing : w.change}: ${row.label}`} className={smallButtonClass}>
          {row.empty ? w.addMissing : w.change}
        </button>
      </div>
    </li>
  );
  const optional = rows.filter((row) => isPart(row.step));
  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-2">{rows.filter((row) => !isPart(row.step)).map(line)}</ul>
      {optional.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className={capsLabelClass}>{w.optionalLater}</p>
          <ul className="flex flex-col gap-2">{optional.map(line)}</ul>
        </div>
      )}
    </div>
  );
}
