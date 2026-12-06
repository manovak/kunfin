"use client";

import { createContext, use, useState, type ReactNode } from "react";
import { useAppSettings } from "@/components/app-settings";
import { EmptyState } from "@/components/empty-state";
import { Select } from "@/components/form-parts";
import { forShown } from "@/lib/extras";
import { filterChipClass } from "@/lib/ui";

// Costs marked with their extra (lib/extras.ts): the chip picked over a tab's lists (null: All; "": the property).
const Picked = createContext<{ picked: string | null; chips: [string, string][] }>({ picked: null, chips: [] });

// The chip picked over these lists, for a list that filters its own rows (YearRows).
export const usePickedExtra = () => use(Picked).picked;

// A tab's filter chips (All · the property · each extra; lib/extras.ts forChips) over its lists (children), as
// Contractors': picked in the browser, the rows made on the server show or hide (ExtraOnly). No chips: no row.
export function ExtraFilter({ chips, children }: { chips: [string, string][]; children: ReactNode }) {
  const { common } = useAppSettings();
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <Picked value={{ picked, chips }}>
      {chips.length > 0 && (
        <div role="group" aria-label={common.extras.show} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 md:flex-wrap md:overflow-visible">
          <button type="button" aria-pressed={picked === null} onClick={() => setPicked(null)} className={filterChipClass(picked === null)}>
            {common.extras.all}
          </button>
          {chips.map(([id, name]) => (
            <button key={id} type="button" aria-pressed={picked === id} onClick={() => setPicked(picked === id ? null : id)} className={filterChipClass(picked === id)}>
              {name}
            </button>
          ))}
        </div>
      )}
      {children}
    </Picked>
  );
}

// A row (or card) marked with extra: shown under All and its own chip.
export function ExtraOnly({ extra, children }: { extra: string | null; children: ReactNode }) {
  return forShown(use(Picked).picked, extra) ? children : null;
}

// In a list whose rows (extras: each one's extra) the chip picked hides all of: "Nothing for Parking 1 here."
export function ExtraNone({ extras }: { extras: (string | null)[] }) {
  const { common } = useAppSettings();
  const { picked, chips } = use(Picked);
  if (picked === null || extras.some((extra) => forShown(picked, extra))) return null;
  const name = chips.find(([id]) => id === picked)?.[1] ?? "";
  return <EmptyState text={common.extras.nothing.replace("{name}", name)} />;
}

// The For select of a cost's, a document's or a reminder's dialog: the property (street, the empty choice) or one of
// its extras (options: lib/extras.ts forOptions). Only when there are extras to pick; without it the action keeps
// the row's as it is. Half the form's width from sm, at its top. refused: the action's answer when the extra isn't the
// property's. street null: the property itself isn't offered (Insurance, where it has a running policy already), so
// one of the extras must be picked (error: Required, from the action).
export type ExtraChoices = { street: string | null; options: [string, string][] };
export function ExtraSelect({ id, choices, picked, refused, error }: { id: string; choices?: ExtraChoices; picked: string; refused?: boolean; error?: string }) {
  const { common } = useAppSettings();
  if (!choices || choices.options.length === 0) return null;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Select
        id={`${id}-extraId`}
        name="extraId"
        label={common.extras.for}
        options={choices.options}
        emptyLabel={choices.street ?? common.extras.pick}
        required={choices.street === null}
        picked={picked}
        error={refused ? common.extras.notExtra : error}
      />
    </div>
  );
}
