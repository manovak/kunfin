"use client";

import { useActionState, useId, useState, type ReactNode } from "react";
import { DialogButton, DialogFooter, useCloseWhenDone } from "@/components/dialog";
import { Field, Select, SelectBox } from "@/components/form-parts";
import { ChevronDownIcon, PlusIcon } from "@/components/icons";
import { PHONE_COUNTRIES, TRADES, type ContactInput, type Trade } from "@/lib/contractors";
import type { Messages } from "@/lib/i18n/en";
import {
  checkboxClass,
  errorTextClass,
  inputClass,
  labelClass,
  menuItemClass,
  multiSelectClass,
  secondaryButtonClass,
  smallButtonClass,
  smallDangerButtonClass,
  subCardClass,
  tagClass,
} from "@/lib/ui";
import { saveContractor, type ContractorFormState } from "./actions";

type T = Messages["contractors"];
// What the Edit window starts with (made on the server: the phone split back into its country and local number).
export type ContractorEdit = {
  id: string;
  name: string;
  trades: Trade[];
  website: string;
  street: string;
  postalCode: string;
  city: string;
  country: string;
  notes: string;
  contacts: ContactInput[];
};
type Remove = Parameters<typeof DialogButton>[0]["remove"];

// Add contractor (no contractor) or a contractor's Edit: its details, trades, address and notes, then its contacts
// (one open at a time, the others folded; Make main contact; + Add contact). removal: Remove (nothing uses it) or
// Archive, bottom left. countries: the address's country choices; phoneCountry: a new phone's prefix (its country).
export function ContractorDialog({ t, label, buttonClassName, contractor, countries, phoneCountry, removal }: {
  t: T;
  label: ReactNode;
  buttonClassName: string;
  contractor?: ContractorEdit;
  countries: [string, string][];
  phoneCountry: string;
  removal?: Remove;
}) {
  return (
    <DialogButton label={label} buttonClassName={buttonClassName} title={contractor ? t.editTitle : t.add} width="max-w-2xl" remove={removal}>
      <ContractorForm t={t} contractor={contractor} countries={countries} phoneCountry={phoneCountry} />
    </DialogButton>
  );
}

const blank = (phoneCountry: string, main: boolean): ContactInput => ({ id: null, name: "", role: "", phoneCountry, phone: "", email: "", main });

function ContractorForm({ t, contractor, countries, phoneCountry }: { t: T; contractor?: ContractorEdit; countries: [string, string][]; phoneCountry: string }) {
  const [state, action, pending] = useActionState<ContractorFormState, FormData>(saveContractor.bind(null, contractor?.id ?? null), {});
  useCloseWhenDone(state);
  const id = useId();
  const [trades, setTrades] = useState<Trade[]>(contractor?.trades ?? []);
  const [contacts, setContacts] = useState<ContactInput[]>(contractor?.contacts ?? []);
  const [open, setOpen] = useState(Math.max(0, contacts.findIndex((c) => c.main)));
  const value = (key: keyof ContractorEdit & string) => state.values?.[key] ?? String(contractor?.[key] ?? "");
  const message = (key: string) => {
    const error = state.errors?.[key];
    return error && (error === "exists" ? t.errors.exists.replace("{name}", value("name")) : t.errors[error]);
  };
  // A contact with something wrong opens, so its message shows.
  const wrong = contacts.findIndex((_, i) => Object.keys(state.errors ?? {}).some((k) => k.startsWith(`contact-${i}-`)));
  const shown = wrong >= 0 ? wrong : open;
  const change = (i: number, patch: Partial<ContactInput>) => setContacts((list) => list.map((c, n) => (n === i ? { ...c, ...patch } : c)));
  const makeMain = (i: number) => setContacts((list) => list.map((c, n) => ({ ...c, main: n === i })));
  const remove = (i: number) =>
    setContacts((list) => {
      const rest = list.filter((_, n) => n !== i);
      return rest.length && !rest.some((c) => c.main) ? rest.map((c, n) => ({ ...c, main: n === 0 })) : rest;
    });
  const add = () => {
    setContacts((list) => [...list, blank(phoneCountry, list.length === 0)]);
    setOpen(contacts.length);
  };
  const toggleTrade = (trade: Trade) => setTrades((list) => (list.includes(trade) ? list.filter((x) => x !== trade) : TRADES.filter((x) => x === trade || list.includes(x))));

  return (
    <form noValidate action={action} className="flex flex-col gap-5">
      <Field id={`${id}-name`} name="name" label={t.fields.name} required maxLength={200} defaultValue={value("name")} error={message("name")} />

      {/* Trades: the picked ones as tags in the field; it opens a drop-down of tick boxes over the form (the browser's
          popover, trades-list in globals.css), closed by a click outside or Esc. */}
      <div className={labelClass}>
        <span id={`${id}-trades`}>{t.fields.trades}</span>
        <button type="button" aria-labelledby={`${id}-trades`} popoverTarget={`${id}-trade-list`} className={`${multiSelectClass} trades-field`}>
          <span className="flex flex-wrap gap-1.5">
            {trades.length ? trades.map((trade) => <span key={trade} className={tagClass}>{t.trades[trade]}</span>) : <span className="text-muted">{t.fields.tradesNone}</span>}
          </span>
          <span className="shrink-0 text-muted">
            <ChevronDownIcon />
          </span>
        </button>
        <div id={`${id}-trade-list`} popover="auto" className="trades-list max-h-72 overflow-y-auto rounded-2xl border border-line bg-surface p-1 text-ink shadow-card">
          <div className="grid gap-1 sm:grid-cols-2">
            {TRADES.map((trade) => (
              <label key={trade} className={`${menuItemClass} cursor-pointer gap-3 font-normal`}>
                <input type="checkbox" checked={trades.includes(trade)} onChange={() => toggleTrade(trade)} className={checkboxClass} />
                {t.trades[trade]}
              </label>
            ))}
          </div>
        </div>
        {trades.map((trade) => (
          <input key={trade} type="hidden" name="trades" value={trade} />
        ))}
      </div>

      <Field id={`${id}-website`} name="website" label={t.fields.website} hint={t.fields.websiteHint} inputMode="url" maxLength={200} defaultValue={value("website")} error={message("website")} />
      <Field id={`${id}-street`} name="street" label={t.fields.street} maxLength={200} defaultValue={value("street")} error={message("street")} autoComplete="street-address" />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field id={`${id}-postal`} name="postalCode" label={t.fields.postalCode} maxLength={20} defaultValue={value("postalCode")} error={message("postalCode")} autoComplete="postal-code" />
        <Field id={`${id}-city`} name="city" label={t.fields.city} maxLength={100} defaultValue={value("city")} error={message("city")} />
        <Select id={`${id}-country`} name="country" label={t.fields.country} options={countries} emptyLabel="—" picked={value("country")} />
      </div>
      <label className={labelClass}>
        {t.fields.notes}
        <textarea name="notes" rows={2} maxLength={2000} defaultValue={value("notes")} className={`${inputClass} py-3`} />
        {message("notes") && <span className={errorTextClass}>{message("notes")}</span>}
      </label>

      <fieldset className="flex flex-col gap-3 border-t border-rule pt-4">
        <legend className="float-left mb-1 text-base font-semibold">{t.fields.contacts}</legend>
        {contacts.map((contact, i) =>
          i === shown ? (
            <div key={i} className={subCardClass}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {contact.main ? (
                  <span className={tagClass}>{t.mainContact}</span>
                ) : (
                  <button type="button" onClick={() => makeMain(i)} className={smallButtonClass}>
                    {t.makeMain}
                  </button>
                )}
                <button type="button" onClick={() => remove(i)} className={smallDangerButtonClass}>
                  {t.removeContact}
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field id={`${id}-c${i}-name`} label={t.fields.contactName} required maxLength={200} value={contact.name} onChange={(e) => change(i, { name: e.target.value })} error={message(`contact-${i}-name`)} />
                <Field id={`${id}-c${i}-role`} label={t.fields.role} maxLength={200} value={contact.role} onChange={(e) => change(i, { role: e.target.value })} error={message(`contact-${i}-role`)} />
                <div className={labelClass}>
                  <label htmlFor={`${id}-c${i}-phone`}>{t.fields.phone}</label>
                  <div className="flex gap-2">
                    <SelectBox aria-label={t.fields.phonePrefix} value={contact.phoneCountry} onChange={(e) => change(i, { phoneCountry: e.target.value })} className={`${inputClass} shrink-0`}>
                      {Object.entries(PHONE_COUNTRIES).map(([code, calling]) => (
                        <option key={code} value={code}>
                          {code} +{calling}
                        </option>
                      ))}
                    </SelectBox>
                    <input
                      id={`${id}-c${i}-phone`}
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel-national"
                      value={contact.phone}
                      onChange={(e) => change(i, { phone: e.target.value })}
                      aria-invalid={message(`contact-${i}-phone`) ? true : undefined}
                      className={`${inputClass} min-w-0 flex-1`}
                    />
                  </div>
                  {message(`contact-${i}-phone`) && <span className={errorTextClass}>{message(`contact-${i}-phone`)}</span>}
                </div>
                <Field id={`${id}-c${i}-email`} label={t.fields.email} type="email" inputMode="email" maxLength={254} value={contact.email} onChange={(e) => change(i, { email: e.target.value })} error={message(`contact-${i}-email`)} />
              </div>
            </div>
          ) : (
            <div key={i} className={`${subCardClass} flex-row flex-wrap items-center justify-between py-2.5`}>
              <button type="button" onClick={() => setOpen(i)} aria-label={t.showContact.replace("{name}", contact.name || t.newContact)} className="flex min-h-10 min-w-0 flex-1 items-center gap-2 text-left text-sm">
                <span className="font-semibold break-words">{contact.name || t.newContact}</span>
                {contact.role && <span className="text-muted">· {contact.role}</span>}
                {contact.main && <span className={tagClass}>{t.mainContact}</span>}
              </button>
              <span className="flex items-center gap-2">
                {!contact.main && (
                  <button type="button" onClick={() => makeMain(i)} className={smallButtonClass}>
                    {t.makeMain}
                  </button>
                )}
                <span aria-hidden="true" className="text-muted">
                  <ChevronDownIcon />
                </span>
              </span>
            </div>
          ),
        )}
        <button type="button" onClick={add} className={`${secondaryButtonClass} inline-flex items-center gap-2`}>
          <PlusIcon />
          {t.addContact}
        </button>
        <input type="hidden" name="contacts" value={JSON.stringify(contacts)} />
      </fieldset>

      <DialogFooter failed={state.failed ? t.saveFailed : undefined} pending={pending} save={t.save} cancel={t.cancel} />
    </form>
  );
}
