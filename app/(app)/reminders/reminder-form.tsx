"use client";

import { useActionState, useId, useState, type ReactNode } from "react";
import { useAppSettings } from "@/components/app-settings";
import { DateField } from "@/components/date-field";
import { DialogButton, DialogFooter, useCloseWhenDone } from "@/components/dialog";
import { ExtraSelect } from "@/components/extra-parts";
import { Choices, Field, Select } from "@/components/form-parts";
import type { Messages } from "@/lib/i18n/en";
import { errorTextClass, inputClass, labelClass } from "@/lib/ui";
import { REPEATS } from "@/lib/validate";
import type { CostFormState } from "../properties/[id]/bills/actions";
import { addReminder, deleteReminder, updateReminder } from "./actions";

type T = Messages["reminders"];
// What an open reminder brings to its Edit dialog.
// extra_name: its extra's name, for one the property no longer has.
export type ReminderValues = { id: string; title: string; due_on: string; property_id: string | null; repeat: string; notes: string | null; extra_id?: string | null; extra_name?: string };
// A property a reminder can be for: [id, "Street, City", its extras now ([id, name]; lib/extras.ts reminderProperties)].
export type ReminderProperty = [string, string, ([string, string][] | undefined)?];

// A reminder in a dialog over the page: Add reminder, or a reminder's title opening Edit (with Remove).
// defaults: a new reminder's date and property (the day picked in the calendar, or the Overview's property).
// properties: the properties that aren't archived, each with its extras (For).
export function ReminderDialog({ label, buttonClassName, t, properties, reminder, defaults }: {
  label: ReactNode;
  buttonClassName: string;
  t: T;
  properties: ReminderProperty[];
  reminder?: ReminderValues;
  defaults?: { dueOn: string; propertyId?: string };
}) {
  return (
    <DialogButton
      label={label}
      buttonClassName={buttonClassName}
      title={reminder ? t.editTitle : t.newTitle}
      width="max-w-2xl"
      remove={reminder ? { action: deleteReminder.bind(null, reminder.id), question: t.removeConfirm, label: t.remove, verb: "delete" } : undefined}
    >
      <ReminderForm t={t} properties={properties} reminder={reminder} defaults={defaults} />
    </DialogButton>
  );
}

// What to do, when, for which property (or all of them) and, for one with extras, which part of it (For: the property
// or an extra; it follows the property picked), how it repeats, notes.
function ReminderForm({ t, properties, reminder, defaults }: { t: T; properties: ReminderProperty[]; reminder?: ReminderValues; defaults?: { dueOn: string; propertyId?: string } }) {
  const { common } = useAppSettings();
  const initial: CostFormState = {
    values: reminder
      ? { title: reminder.title, dueOn: reminder.due_on, propertyId: reminder.property_id ?? "", repeat: reminder.repeat, notes: reminder.notes ?? "", extraId: reminder.extra_id ?? "" }
      : { dueOn: defaults?.dueOn ?? "", propertyId: defaults?.propertyId ?? "", repeat: "none" },
  };
  const [state, formAction, pending] = useActionState(reminder ? updateReminder.bind(null, reminder.id) : addReminder, initial);
  useCloseWhenDone(state);
  const id = useId(); // several reminder dialogs can be on one page
  const message = (key: string) => {
    const error = state.errors?.[key];
    return error && t.errors[error];
  };
  const value = (key: string) => state.values?.[key] ?? "";
  const [propertyId, setPropertyId] = useState(value("propertyId"));
  const picked = properties.find(([id]) => id === propertyId);
  // Its extras now, and a reminder's own when it is no longer among them (archived or unlinked), so its Edit still
  // shows it by name.
  const own = reminder?.property_id === propertyId ? reminder.extra_id : null;
  const extras = picked?.[2] ?? [];
  const options: [string, string][] = own && !extras.some(([id]) => id === own) ? [...extras, [own, reminder?.extra_name ?? common.extras.extra]] : extras;
  return (
    <form noValidate action={formAction} className="flex flex-col gap-4">
      <Field id={`${id}-title`} name="title" label={t.fields.title} required maxLength={200} defaultValue={value("title")} error={message("title")} />
      <div className="grid gap-4 sm:grid-cols-2">
        <DateField id={`${id}-dueOn`} name="dueOn" label={t.fields.dueOn} required defaultValue={value("dueOn")} error={message("dueOn")} />
        <div className="flex flex-col" onChange={(event) => event.target instanceof HTMLSelectElement && setPropertyId(event.target.value)}>
          <Select
            id={`${id}-propertyId`}
            name="propertyId"
            label={t.fields.propertyId}
            options={properties.map(([id, label]): [string, string] => [id, label])}
            emptyLabel={t.allProperties}
            picked={value("propertyId")}
            error={message("propertyId")}
          />
        </div>
      </div>
      {/* Another property picked: its own choices (key), the property itself first; none: for the property itself. */}
      {picked && options.length > 0 ? (
        <ExtraSelect key={propertyId} id={id} choices={{ street: picked[1], options }} picked={propertyId === value("propertyId") ? value("extraId") : ""} refused={state.extraRefused} />
      ) : (
        <input type="hidden" name="extraId" value="" />
      )}
      <Choices name="repeat" legend={t.fields.repeat} options={REPEATS.map((r) => [r, t.repeats[r]])} picked={value("repeat")} error={message("repeat")} />
      <label className={labelClass}>
        {t.fields.notes}
        <textarea
          name="notes"
          rows={3}
          maxLength={2000}
          defaultValue={value("notes")}
          aria-invalid={state.errors?.notes ? true : undefined}
          className={`${inputClass} py-3`}
        />
        {state.errors?.notes && <span className={errorTextClass}>{message("notes")}</span>}
      </label>
      <DialogFooter failed={state.failed ? t.saveFailed : undefined} pending={pending} save={t.save} cancel={t.cancel} />
    </form>
  );
}
