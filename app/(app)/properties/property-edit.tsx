"use client";

import type { ComponentProps, ReactNode } from "react";
import { useAppSettings } from "@/components/app-settings";
import { DialogButton, DialogDone } from "@/components/dialog";
import { EmptyState } from "@/components/empty-state";
import { PlusIcon } from "@/components/icons";
import { editRows } from "@/lib/edit-rows";
import { extraName, type LinkChoice } from "@/lib/extras";
import type { Messages } from "@/lib/i18n/en";
import { todayIso } from "@/lib/i18n/locale";
import { propertyFormValues, type Property } from "@/lib/property-values";
import { buttonClass, rowClass, smallButtonClass } from "@/lib/ui";
import { nameOfUse } from "@/lib/use-name";
import { propertyUseOn, type UsePeriod } from "@/lib/uses";
import { PROPERTY_TYPES } from "@/lib/validate";
import type { MainChoice } from "@/lib/wizard";
import { deleteProperty } from "./actions";
import { AddPropertyButton } from "./add-property";
import { ExtraWaysOut, LinkExtraButton } from "./extra-actions";
import { PhotoEdit, SectionEdit, type Edited } from "./section-edit";

type T = Messages["property"];

// A main property's extras now (docs/property-types-extras.md §4), each with its use history, its muted line
// (lib/extras.ts extraLine) and whether nothing is recorded with it (its Edit's Delete); add: the main property as
// "+ Add extra" opens the wizard for it (owners, not archived); ended: those sold or no longer rented (lib/extras.ts
// endedLines); link: Link one you have's list (owners, not archived; lib/extras.ts linkChoices). An item's more: its
// Edit's running costs and documents (extra-costs.tsx), for owners.
export type ExtraItem = { property: Property; uses: UsePeriod[]; line: string; deletable: boolean; more?: ReactNode };
export type ExtrasOf = { items: ExtraItem[]; add?: MainChoice; ended?: [string, string][]; link?: LinkChoice[] };

// A property's Edit (Settings → Properties; the Finish setting up card; an extra's Edit): an overview, one grey row per
// section of its type (lib/edit-rows.ts) and one for its photo, each with its answer and a Change (Add for one not
// given) that opens that section over it, saved on its own. Nothing to save here, so its footer is Done; footerStart
// and remove are the property's other ways out (Settings → Properties: Move and Archive, and Delete for one added by
// mistake). extras: a main property's (an Extras row opening them). main: an extra's main property's street (a Belongs
// to row; its Name instead of What and Where, and no photo, as it has no page of its own). more: what follows the rows
// (an extra's running costs and documents).
export function PropertyEdit({ label, ariaLabel, buttonClassName, t, footerStart, remove, extras, main, more, ...edited }: Edited & {
  label: ReactNode;
  ariaLabel?: string;
  buttonClassName: string;
  t: T;
  footerStart?: ReactNode;
  remove?: ComponentProps<typeof DialogButton>["remove"];
  extras?: ExtrasOf;
  main?: string;
  more?: ReactNode;
}) {
  const { property, uses } = edited;
  const type = PROPERTY_TYPES.find((option) => option === property.type);
  const use = nameOfUse(t, propertyUseOn(uses, todayIso()), type);
  return (
    <DialogButton
      label={label}
      ariaLabel={ariaLabel}
      buttonClassName={buttonClassName}
      title={t.editOf.replace("{street}", main === undefined ? property.street : extraName(property, t.types))}
      // An extra's use follows its main property's: only its type.
      subtitle={type ? (main === undefined ? `${t.types[type]} · ${use}` : t.types[type]) : use}
      width="max-w-2xl"
      footerStart={footerStart}
      remove={remove}
    >
      <Overview t={t} extras={extras} main={main} {...edited} />
      {more}
      <DialogDone done={t.done} />
    </DialogButton>
  );
}

function Overview({ t, extras, main, ...edited }: Edited & { t: T; extras?: ExtrasOf; main?: string }) {
  const { locale } = useAppSettings();
  const w = t.wizard;
  const { property } = edited;
  const rows = editRows(t, locale, propertyFormValues(property, locale), edited.uses, todayIso(), main !== undefined);
  const hasPhoto = property.photo_path !== null;
  const row = (label: string, value: string, empty: boolean, change: ((button: { label: string; ariaLabel: string }) => ReactNode) | null, more?: string) => (
    <li key={label} className={`${rowClass} flex items-center justify-between gap-3`}>
      <div className="flex min-w-0 flex-col">
        <span className="text-sm text-muted">{label}</span>
        <span className={`wrap-anywhere ${empty ? "text-muted" : ""}`}>{value}</span>
        {more && <span className="text-sm wrap-anywhere text-muted">{more}</span>}
      </div>
      {change && <div className="shrink-0">{change({ label: empty ? w.addMissing : w.change, ariaLabel: `${empty ? w.addMissing : w.change}: ${label}` })}</div>}
    </li>
  );
  const names = extras?.items.map((item) => extraName(item.property, t.types)).join(", ") ?? "";
  // Extras (a main property) or Belongs to (an extra; read-only: Unlink is at the Edit's foot), before the land register (§3).
  const link =
    main !== undefined
      ? row(t.extras.belongsTo, main, false, null)
      : extras &&
        row(t.extras.title, names || w.notAdded, !names, (button) => (
          <DialogButton {...button} buttonClassName={smallButtonClass} title={t.extras.title} subtitle={property.street} width="max-w-2xl">
            <ExtrasWindow t={t} extras={extras} main={property} />
            <DialogDone done={t.done} />
          </DialogButton>
        ));
  const items: ReactNode[] = rows.map((r) =>
    row(r.label, r.value, r.empty, (button) => <SectionEdit section={r.section} {...button} buttonClassName={smallButtonClass} title={r.label} t={t} main={main} {...edited} />, r.more),
  );
  const register = rows.findIndex((r) => r.section === "landRegister");
  items.splice(register === -1 ? items.length : register, 0, link); // one with no land register (rented): at the end
  return (
    <ul className="flex flex-col gap-2">
      {items}
      {main === undefined &&
        row(t.photo.label, hasPhoto ? t.photo.added : w.notAdded, !hasPhoto, (button) => (
          <PhotoEdit {...button} buttonClassName={smallButtonClass} title={t.photo.label} t={t} property={property} />
        ))}
    </ul>
  );
}

// The Extras window of a main property's Edit: "+ Add extra" and Link one you have (when the company has a garage,
// parking spot or storage it could link), then its extras, each with its own Edit, then those sold or no longer rented,
// muted.
function ExtrasWindow({ t, extras, main }: { t: T; extras: ExtrasOf; main: Property }) {
  return (
    <div className="flex flex-col gap-4">
      {extras.add && (
        <div className="flex flex-wrap gap-2">
          <AddExtraButton t={t} main={extras.add} />
          {extras.link && extras.link.length > 0 && <LinkExtraButton t={t} main={main} choices={extras.link} />}
        </div>
      )}
      {extras.items.length === 0 ? <EmptyState text={t.extras.none} /> : <ExtraRows t={t} items={extras.items} main={main} edit />}
      {extras.ended && extras.ended.length > 0 && (
        <ul className="flex flex-col gap-2">
          {extras.ended.map(([id, line]) => (
            <li key={id} className={`${rowClass} text-muted wrap-anywhere`}>
              {line}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// "+ Add extra": the Add property wizard at "Belongs to {main}" (the Overview's Extras card, the Edit's Extras window).
export function AddExtraButton({ t, main }: { t: T; main: MainChoice }) {
  return (
    <AddPropertyButton
      label={
        <>
          <PlusIcon />
          {t.wizard.addExtra}
        </>
      }
      buttonClassName={`${buttonClass} inline-flex shrink-0 items-center gap-2 whitespace-nowrap`}
      t={t}
      belongsTo={main}
    />
  );
}

// A main property's extras as rowClass rows: the name, its muted line and, for owners (edit), its Edit (ExtraEdit).
// main: the main property (the extra's Belongs to, and Unlink's address).
export function ExtraRows({ t, items, main, edit }: { t: T; items: ExtraItem[]; main: Property; edit: boolean }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item) => (
        <li key={item.property.id} className={`${rowClass} flex items-center justify-between gap-3`}>
          <div className="flex min-w-0 flex-col">
            <span className="font-medium wrap-anywhere">{extraName(item.property, t.types)}</span>
            <span className="text-sm wrap-anywhere text-muted">{item.line}</span>
          </div>
          {edit && <ExtraEdit t={t} item={item} main={main} />}
        </li>
      ))}
    </ul>
  );
}

// An extra's Edit (owners): its rows, then its running costs and documents (item.more), with Unlink, Sold or Stopped
// renting, and Delete (one with nothing recorded) at its foot. The Extras tab and the Edit's Extras window.
export function ExtraEdit({ t, item, main }: { t: T; item: ExtraItem; main: Property }) {
  const { common } = useAppSettings();
  const { property, uses, deletable, more } = item;
  const name = extraName(property, t.types);
  return (
    <PropertyEdit
      label={t.edit}
      ariaLabel={`${t.edit}: ${name}`}
      buttonClassName={`${smallButtonClass} shrink-0`}
      t={t}
      property={property}
      uses={uses}
      main={main.street}
      more={more}
      footerStart={property.archived_at ? undefined : <ExtraWaysOut t={t} extra={property} main={main} />}
      remove={deletable ? { action: deleteProperty.bind(null, property.id), question: t.extras.deleteQuestion.replace("{name}", name), label: common.delete, verb: "delete" } : undefined}
    />
  );
}
