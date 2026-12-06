"use client";

import { useState } from "react";
import { SelectBox } from "@/components/form-parts";
import { useAppSettings } from "@/components/app-settings";
import { DateField } from "@/components/date-field";
import { resetKey } from "@/components/dialog";
import { UseIcon } from "@/components/property-type-icon";
import type { Messages } from "@/lib/i18n/en";
import { formatDate, todayIso } from "@/lib/i18n/locale";
import { errorTextClass, iconChoiceClass, iconChoiceIconClass, inputClass, rowClass, secondaryButtonClass, xButtonClass } from "@/lib/ui";
import { propertyUseOn, type Use, type UsePeriod } from "@/lib/uses";
import { nameOfUse, useHistoryText } from "@/lib/use-name";
import type { UseHistoryError } from "@/lib/validate";
import type { PropertyFormState } from "./actions";

type T = Messages["property"];
// One history row: a saved entry (its date can be corrected), the use just picked in the selector ("From which
// date?"), or an earlier one added by hand (its use picked in the row).
type Row = { key: string; use: Use; from: string; kind: "saved" | "picked" | "earlier" };

// The property's use in its Edit (What and use): the selector under Type, and the history (saved), one row per entry:
// dates can be corrected, an earlier use added and any entry removed while one stays. Picking another use in the
// selector adds a row asking from which date; the whole history is saved with the type. offered: the uses its type
// allows (usesFor: an apartment or a house any use but Our own use; every other type Long-term rental, Our own use or
// Not in use).
export function UseField({ t, propertyId, saved, state, offered, type }: {
  t: T;
  propertyId: string;
  saved: UsePeriod[];
  state: PropertyFormState;
  offered: readonly Use[];
  type: string;
}) {
  const { locale } = useAppSettings();
  const savedUse = propertyUseOn(saved, todayIso());
  const [picked, setPicked] = useState<Use>(savedUse);
  // Bumped when the picked row is removed: the radios start again from defaultChecked (the saved use), as a radio the
  // user clicked keeps its own checked state.
  const [selectorKey, setSelectorKey] = useState(0);
  const [rows, setRows] = useState<Row[]>(() =>
    saved.map((entry, i) => ({ key: `saved-${i}`, use: entry.use, from: entry.valid_from, kind: "saved" })),
  );

  const pick = (use: Use) => {
    setPicked(use);
    setRows((list) => {
      const rest = list.filter((row) => row.kind !== "picked");
      return use === savedUse ? rest : [...rest, { key: "picked", use, from: "", kind: "picked" }];
    });
  };
  const remove = (key: string) => {
    if (key === "picked") {
      setPicked(savedUse);
      setSelectorKey(selectorKey + 1);
    }
    setRows(rows.filter((row) => row.key !== key));
  };
  const setUse = (key: string, use: Use) => setRows(rows.map((row) => (row.key === key ? { ...row, use } : row)));

  const summary = useHistoryText(t, locale, saved, type);
  const errorText = (error: UseHistoryError) => (error === "sameDay" || error === "needOne" ? t.useErrors[error] : t.errors[error]);
  const conflict = state.conflict;
  const conflictText =
    conflict &&
    t.useConflict[conflict.when]
      .replace("{names}", conflict.names || (conflict.when.startsWith("booking") ? t.guestNameRemoved : ""))
      .replace("{until}", conflict.end ? t.until.replace("{date}", formatDate(locale, conflict.end)) : t.untilFurtherNotice)
      .replace("{start}", formatDate(locale, conflict.start))
      .replace("{end}", conflict.end ? formatDate(locale, conflict.end) : t.untilFurtherNotice);
  const listError = state.historyErrors?.history;

  return (
    <>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold">{t.wizard.useQuestion}</legend>
        {/* defaultChecked and defaultValue (not checked and value): React resets the form after every save, a refused
            one too, and the defaults then follow what was picked here. */}
        <div key={selectorKey} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {offered.map((use) => (
            <label key={use} className={iconChoiceClass}>
              <input type="radio" name="use" value={use} defaultChecked={picked === use} onChange={() => pick(use)} className="sr-only" />
              <UseIcon use={use} className={`size-5 ${iconChoiceIconClass}`} />
              {nameOfUse(t, use, type)}
            </label>
          ))}
        </div>
      </fieldset>
      <section aria-labelledby={`${propertyId}-history`} className="flex flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <h3 id={`${propertyId}-history`} className="text-sm font-semibold">
            {t.history}
          </h3>
          {summary && <p className="text-xs text-muted">{summary}</p>}
        </div>
        <ul className="flex flex-col gap-2">
          {rows.map((row, i) => {
            const error = state.historyErrors?.[`history.${i}`];
            return (
              // On a phone: the use and × on the first line, the date under them; from sm all three on one line.
              <li key={row.key} className={`${rowClass} flex flex-wrap items-end gap-x-3 gap-y-2`}>
                <div className="flex min-h-11 min-w-36 flex-1 items-center text-sm font-semibold">
                  {row.kind === "earlier" ? (
                    <SelectBox
                      key={resetKey(state)}
                      name="historyUse"
                      aria-label={t.fields.use}
                      defaultValue={row.use}
                      onChange={(e) => setUse(row.key, offered.find((use) => use === e.target.value) ?? row.use)}
                      className={inputClass}
                    >
                      {offered.map((use) => (
                        <option key={use} value={use}>
                          {nameOfUse(t, use, type)}
                        </option>
                      ))}
                    </SelectBox>
                  ) : (
                    <>
                      <input type="hidden" name="historyUse" value={row.use} />
                      {nameOfUse(t, row.use, type)}
                    </>
                  )}
                </div>
                <div className="order-last w-full sm:order-none sm:w-52">
                  <DateField
                    id={`${propertyId}-${row.key}`}
                    name="historyFrom"
                    label={row.kind === "picked" ? t.fromWhichDate : t.historyFrom}
                    defaultValue={row.from}
                    required
                    error={error && errorText(error)}
                  />
                </div>
                {rows.length > 1 && (
                  <button type="button" aria-label={t.removeUse} onClick={() => remove(row.key)} className={`${xButtonClass} mb-1.5`}>
                    <span aria-hidden="true">×</span>
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {listError && <p className={errorTextClass}>{errorText(listError)}</p>}
        {conflictText && (
          <p role="alert" className={errorTextClass}>
            {conflictText}
          </p>
        )}
        <button
          type="button"
          onClick={() => setRows([...rows, { key: `earlier-${Date.now()}`, use: offered.includes("primary_home") ? "primary_home" : "not_in_use", from: "", kind: "earlier" }])}
          className={`${secondaryButtonClass} self-start`}
        >
          {t.addEarlierUse}
        </button>
      </section>
    </>
  );
}
