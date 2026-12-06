"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { CompanyTile } from "@/components/company-tile";
import { CheckIcon } from "@/components/icons";
import type { Messages } from "@/lib/i18n/en";
import { FEED_KINDS, type FeedKind } from "@/lib/calendar-feed";
import { buttonClass, checkboxClass, inputClass, secondaryButtonClass, segmentClass, segmentedClass, settingRowClass, switchClass } from "@/lib/ui";
import { PreferenceHeader, type Status } from "../account/settings-forms";
import { saveCalendarKinds, saveCalendarProperties } from "./actions";

type Settings = Messages["settings"];
type Common = Messages["common"];
type T = Settings["calendar"];
const APPS = ["iphone", "google", "outlook"] as const;

// The link (https://, which every calendar app takes) and Copy link (says Copied for a moment, announced).
export function LinkActions({ url, t }: { url: string; t: T }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="calendar-url" className="text-sm font-medium">
        {t.linkLabel}
      </label>
      <div className="flex flex-wrap gap-2">
        <input id="calendar-url" readOnly value={url} onFocus={(e) => e.currentTarget.select()} className={`${inputClass} min-w-0 flex-1 basis-64 font-mono text-sm`} />
        <button type="button" onClick={copy} className={`${buttonClass} inline-flex items-center gap-2`}>
          {copied && <CheckIcon />}
          {copied ? t.copied : t.copy}
        </button>
      </div>
      <p role="status" className="sr-only">
        {copied ? t.copied : ""}
      </p>
    </div>
  );
}

// How to add it: iPhone | Google | Outlook as the app's segmented pill, then that app's button and steps. The iPhone's
// (and a Mac's) calendar subscribes from a webcal:// link; Google from its own page with the link (cid, webcal:// as
// it asks); Outlook has no such link (and its Windows app drops a webcal:// link's start), so it is copy and paste.
export function HowToAdd({ url, t }: { url: string; t: T }) {
  const [app, setApp] = useState<(typeof APPS)[number]>("iphone");
  const webcal = url.replace(/^https?:/, "webcal:");
  const open = { iphone: { href: webcal, label: t.addApple }, google: { href: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`, label: t.openGoogle }, outlook: null }[app];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span id="calendar-how" className="font-semibold">
          {t.howTo}
        </span>
        <div role="radiogroup" aria-labelledby="calendar-how" className={segmentedClass}>
          {APPS.map((key) => (
            <label key={key} className={segmentClass}>
              <input type="radio" name="calendar-app" value={key} checked={app === key} onChange={() => setApp(key)} className="sr-only" />
              {t.apps[key]}
            </label>
          ))}
        </div>
      </div>
      {open && (
        <a href={open.href} target={app === "google" ? "_blank" : undefined} rel="noopener noreferrer" className={`${secondaryButtonClass} inline-flex items-center justify-center self-start`}>
          {open.label}
        </a>
      )}
      <ol className="flex list-decimal flex-col gap-1 rounded-2xl bg-surface-2 py-3 pr-4 pl-9 text-sm">
        {t.steps[app].map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </div>
  );
}

// Saves at once, as My account's preferences do; Saved (or the error) beside the card's title.
function useSave() {
  const [status, setStatus] = useState<Status>("idle");
  const [, start] = useTransition();
  return { status, save: (run: () => Promise<boolean>) => start(async () => setStatus((await run()) ? "saved" : "failed")) };
}

// What it shows: a switch per kind of date.
export function KindChoices({ kinds, t, settings, common }: { kinds: string[]; t: T; settings: Settings; common: Common }) {
  const [on, setOn] = useState(new Set(kinds));
  const { status, save } = useSave();
  const flip = (kind: FeedKind, checked: boolean) => {
    const next = new Set(on);
    if (checked) next.add(kind);
    else next.delete(kind);
    setOn(next);
    save(() => saveCalendarKinds([...next]));
  };
  return (
    <section aria-labelledby="calendar-what" className="flex flex-col gap-1">
      <PreferenceHeader id="calendar-what" title={t.what} status={status} t={settings} common={common} />
      {FEED_KINDS.map((kind) => (
        <label key={kind} className={`${settingRowClass} flex-nowrap`}>
          <span className="min-w-0 flex-1 font-semibold">
            {t.kinds[kind].title}
            <span className="block text-sm font-normal text-muted">{t.kinds[kind].hint}</span>
          </span>
          <input type="checkbox" checked={on.has(kind)} onChange={(e) => flip(kind, e.currentTarget.checked)} className={switchClass} />
        </label>
      ))}
      <p className="pt-2 text-sm text-muted">{t.doneNote}</p>
    </section>
  );
}

export type CompanyChoice = { id: string; name: string; logo: string | null; color: string; properties: { id: string; street: string; use: string }[] };

// A company's tick: ticked when all its properties are, half-ticked (indeterminate) when some are.
function CompanyBox({ all, some, label, onChange }: { all: boolean; some: boolean; label: string; onChange: (checked: boolean) => void }) {
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (box.current) box.current.indeterminate = some && !all;
  }, [all, some]);
  return <input ref={box} type="checkbox" aria-label={label} checked={all} onChange={(e) => onChange(e.currentTarget.checked)} className={checkboxClass} />;
}

// Which properties: per company its tile and name with a tick for all, its properties each with a tick, then Add new
// properties. Every change saves the unticked ones.
export function PropertyChoices({ companies, skipped, addNew, t, settings, common }: {
  companies: CompanyChoice[];
  skipped: string[];
  addNew: boolean;
  t: T;
  settings: Settings;
  common: Common;
}) {
  const [off, setOff] = useState(new Set(skipped));
  const [later, setLater] = useState(addNew);
  const { status, save } = useSave();
  const all = companies.flatMap((c) => c.properties);
  const store = (next: Set<string>, nextLater: boolean) => {
    setOff(next);
    setLater(nextLater);
    save(() => saveCalendarProperties([...next], nextLater));
  };
  const tick = (ids: string[], checked: boolean) => {
    const next = new Set(off);
    for (const id of ids) {
      if (checked) next.delete(id);
      else next.add(id);
    }
    store(next, later);
  };
  const shown = all.filter((p) => !off.has(p.id)).length;
  return (
    <section aria-labelledby="calendar-which" className="flex flex-col gap-1">
      <PreferenceHeader id="calendar-which" title={t.which} status={status} t={settings} common={common} />
      {all.length > 0 && <p className="-mt-1 text-sm text-muted">{t.count.replace("{shown}", String(shown)).replace("{all}", String(all.length))}</p>}
      {all.length === 0 && <p className="text-sm text-muted">{t.none}</p>}
      {companies
        .filter((c) => c.properties.length > 0)
        .map((c) => {
          const ids = c.properties.map((p) => p.id);
          const on = ids.filter((id) => !off.has(id)).length;
          return (
            <div key={c.id} className="flex flex-col border-t border-rule py-2 first-of-type:border-t-0">
              <label className="flex min-h-10 items-center gap-3">
                <CompanyTile name={c.name} logo={c.logo} color={c.color} className="size-9 rounded-xl text-xs" />
                <span className="min-w-0 flex-1 font-semibold break-words">{c.name}</span>
                <span className="text-sm text-muted tabular-nums">{t.count.replace("{shown}", String(on)).replace("{all}", String(ids.length))}</span>
                <CompanyBox all={on === ids.length} some={on > 0} label={c.name} onChange={(checked) => tick(ids, checked)} />
              </label>
              {c.properties.map((p) => (
                <label key={p.id} className="flex min-h-10 items-center gap-3 pl-12">
                  <span className="min-w-0 flex-1 break-words">{p.street}</span>
                  <span className="text-sm text-muted">{p.use}</span>
                  <input type="checkbox" checked={!off.has(p.id)} onChange={(e) => tick([p.id], e.currentTarget.checked)} className={checkboxClass} />
                </label>
              ))}
            </div>
          );
        })}
      <label className={`${settingRowClass} flex-nowrap border-t`}>
        <span className="min-w-0 flex-1 font-semibold">
          {t.addNew}
          <span className="block text-sm font-normal text-muted">{t.addNewHint}</span>
        </span>
        <input type="checkbox" checked={later} onChange={(e) => store(off, e.currentTarget.checked)} className={switchClass} />
      </label>
      <p className="pt-2 text-sm text-muted">{t.whichNote}</p>
    </section>
  );
}
