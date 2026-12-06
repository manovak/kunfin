"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { useAppSettings } from "@/components/app-settings";
import { DateField } from "@/components/date-field";
import { DialogButton, DialogFooter } from "@/components/dialog";
import { Choices, Field } from "@/components/form-parts";
import { countryOf, type Country } from "@/lib/countries";
import { currencySymbol } from "@/lib/currency";
import { endKind, extraName, type LinkChoice } from "@/lib/extras";
import type { Messages } from "@/lib/i18n/en";
import { todayIso } from "@/lib/i18n/locale";
import { propertyFormValues, type Property } from "@/lib/property-values";
import { choiceClass, errorTextClass, noteClass, rowClass, secondaryButtonClass } from "@/lib/ui";
import { nameOfUse } from "@/lib/use-name";
import { UNLINK_USES, type FieldError } from "@/lib/validate";
import { endExtra, linkExtra, unlinkExtra, type PropertyFormState } from "./actions";
import { AddressFields } from "./property-fields";
import { useSectionAction } from "./section-edit";

type T = Messages["property"];

// A refused field in words (the actions answer with lib/validate.ts FieldError).
const errorOf = (t: T, state: PropertyFormState) => (name: string) => {
  const refused: FieldError | undefined = state.errors?.[name as keyof typeof state.errors];
  return refused && t.errors[refused];
};

// An extra's ways out at the foot of its Edit (docs/property-types-extras.md §4), beside its Delete: Unlink, and Sold
// for one the owners own or Stopped renting for one they rent (lib/extras.ts endKind). Each is a window of its own, as
// Settings' Move: what it asks, what happens, and a red button with its verb. Its day is today by default.
export function ExtraWaysOut({ t, extra, main }: { t: T; extra: Property; main: Property }) {
  const name = extraName(extra, t.types);
  const end = endKind(extra);
  return (
    <>
      <DialogButton label={t.extras.unlink} buttonClassName={secondaryButtonClass} title={t.extras.unlinkTitle.replace("{name}", name)} width="max-w-2xl">
        <UnlinkForm t={t} extra={extra} main={main} name={name} />
      </DialogButton>
      <DialogButton label={t.extras[end]} buttonClassName={secondaryButtonClass} title={t.extras.endTitle[end].replace("{name}", name)} width="max-w-md">
        <EndForm t={t} extra={extra} street={main.street} name={name} end={end} />
      </DialogButton>
    </>
  );
}

// Unlink: from the day, the extra's use (any its type offers) and its own address, filled with its main property's.
// from: where it was opened, so documents that stayed are named there (unlinkExtra).
function UnlinkForm({ t, extra, main, name }: { t: T; extra: Property; main: Property; name: string }) {
  const { locale, common } = useAppSettings();
  const from = usePathname().startsWith("/settings") ? "settings" : "overview";
  const { state, pending, submit, failed } = useSectionAction(unlinkExtra.bind(null, extra.id));
  const [country, setCountry] = useState<Country>(() => countryOf(main.country));
  const saved: Record<string, string> = propertyFormValues(main, locale);
  const error = errorOf(t, state);
  const id = `${extra.id}-unlink`;
  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <input type="hidden" name="from" value={from} />
      <DateField id={`${id}-on`} name="on" label={t.extras.on.unlink} defaultValue={todayIso()} required error={error("on")} />
      <Choices name="use" legend={t.fields.use} options={UNLINK_USES.map((use): [string, string] => [use, nameOfUse(t, use, extra.type)])} error={error("use")} />
      <AddressFields t={t} locale={locale} id={id} value={(field) => saved[field] ?? ""} error={error} type="" country={country} pickCountry={setCountry} />
      <p className={noteClass}>{t.extras.unlinkNote.replace("{name}", name).replace("{street}", main.street)}</p>
      <DialogFooter failed={failed ? t.saveFailed : undefined} pending={pending} save={t.extras.unlink} cancel={common.cancel} danger />
    </form>
  );
}

// Sold (the day and, optional, the price) or Stopped renting (the day): the extra is archived and leaves the main property.
function EndForm({ t, extra, street, name, end }: { t: T; extra: Property; street: string; name: string; end: "sold" | "stoppedRenting" }) {
  const { locale, common } = useAppSettings();
  const { state, pending, submit, failed } = useSectionAction(endExtra.bind(null, extra.id));
  const error = errorOf(t, state);
  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <DateField id={`${extra.id}-end-on`} name="on" label={t.extras.on[end]} defaultValue={todayIso()} required error={error("on")} />
      {end === "sold" && (
        <Field
          id={`${extra.id}-salePrice`}
          name="salePrice"
          label={t.extras.salePrice.replace("{symbol}", currencySymbol(locale, extra.currency))}
          hint={t.extras.optional}
          inputMode="decimal"
          error={error("salePrice")}
        />
      )}
      <p className={noteClass}>{t.extras.endNote.replace("{name}", name).replaceAll("{street}", street)}</p>
      <DialogFooter failed={failed ? t.saveFailed : undefined} pending={pending} save={t.extras[end]} cancel={common.cancel} danger />
    </form>
  );
}

// Link one you have (the main property's Extras window, beside + Add extra): the company's garages, parking spots and
// storage on their own to pick from (lib/extras.ts linkChoices), those left out muted under them with why, and the day.
export function LinkExtraButton({ t, main, choices }: { t: T; main: Property; choices: LinkChoice[] }) {
  return (
    <DialogButton label={t.extras.link} buttonClassName={`${secondaryButtonClass} shrink-0 whitespace-nowrap`} title={t.extras.link} subtitle={main.street} width="max-w-md">
      <LinkForm t={t} main={main} choices={choices} />
    </DialogButton>
  );
}

function LinkForm({ t, main, choices }: { t: T; main: Property; choices: LinkChoice[] }) {
  const { common } = useAppSettings();
  const { state, pending, submit, failed } = useSectionAction(linkExtra.bind(null, main.id));
  const error = errorOf(t, state);
  const pickError = error("extraId");
  const pickErrorId = `${main.id}-link-pick-error`;
  const offered = choices.filter((c) => c.offered);
  const left = choices.filter((c) => !c.offered);
  const line = (c: LinkChoice) => (
    <span className="flex min-w-0 flex-col">
      <span className="wrap-anywhere">{c.name}</span>
      <span className="text-sm font-normal wrap-anywhere text-muted">{c.line}</span>
    </span>
  );
  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <fieldset aria-describedby={pickError ? pickErrorId : undefined} className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">{t.extras.linkPick}</legend>
        {offered.length === 0 && <p className="text-sm text-muted">{t.extras.noneToLink}</p>}
        {offered.map((c) => (
          <label key={c.id} className={choiceClass}>
            <input type="radio" name="extraId" value={c.id} defaultChecked={offered.length === 1} className="size-4 shrink-0 accent-brand" />
            {line(c)}
          </label>
        ))}
        {left.length > 0 && (
          <ul className="flex flex-col gap-2">
            {left.map((c) => (
              <li key={c.id} className={`${rowClass} text-muted`}>
                {line(c)}
              </li>
            ))}
          </ul>
        )}
        {pickError && (
          <p id={pickErrorId} className={errorTextClass}>
            {pickError}
          </p>
        )}
      </fieldset>
      <DateField id={`${main.id}-link-on`} name="on" label={t.extras.on.link} defaultValue={todayIso()} required error={error("on")} />
      <p className={noteClass}>{t.extras.linkNote.replace("{street}", main.street)}</p>
      <DialogFooter failed={failed ? t.saveFailed : undefined} pending={pending} save={t.extras.linkSave} cancel={common.cancel} />
    </form>
  );
}
