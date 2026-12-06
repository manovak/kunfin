"use client";

import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { addFromCatalog } from "@/app/(settings)/settings/actions";
import { AddCompanyDialog } from "@/app/(settings)/settings/company-form";
import { CheckIcon, ChevronDownIcon, PlusIcon, SearchIcon } from "@/components/icons";
import { matchCompanies, matchParts, nameMatches, withAdded, type CompanyChoice, type CompanyPick } from "@/lib/companies";
import { isCatalogKind, suggestions, type CatalogKind, type PickRow } from "@/lib/supplier-directory";
import { errorTextClass, inputClass } from "@/lib/ui";

// A row of the list: "Not set", one of your companies, or a supplier from the country's list (picking it adds it).
type Row = { type: "none" } | { type: "company"; company: CompanyChoice } | { type: "list"; entry: PickRow };
const LIST_FROM = 3; // letters typed before the country's list is searched

// A company to pick (Paid to, the insurer, Done by, a utility's company), in place of a drop-down: type to filter
// (upper and lower case and accents alike, the match in bold), the companies already used on this property first. A
// bill's picker also offers the property's country's list (Settings → Suppliers → Directory): before typing a few
// suggestions for the bill's kind (its form's Kind, else companies.kind) in the property's region; from 3 letters the
// list's matches under yours; "Search …'s list…" shows the whole list. Picking one from the list adds it to your
// suppliers first. At the bottom, for owners, "+ Add new company" opens Settings' company form in a dialog over this
// one, with the name typed so far; the company added, or the one that already had that name ("Select it"), is then
// picked, and the form around keeps everything typed. The list opens under the field and over the dialog's edges (a
// popover: company-list in globals.css). Arrow keys move through it, Enter picks, Esc closes it. name: the hidden
// field with the company's id ("" for none); emptyLabel: none picked ("Not set"), the list's first choice.
export function CompanyPicker({ id, name, label, emptyLabel, picked, hint, error, companies }: {
  id: string;
  name: string;
  label: string;
  emptyLabel: string;
  picked?: string;
  hint?: string;
  error?: string;
  companies: CompanyPick;
}) {
  const t = companies.t.picker;
  const [added, setAdded] = useState<{ id: string; name: string }[]>([]);
  const choices = withAdded(companies.choices, added);
  const [pickedId, setPickedId] = useState(picked ?? "");
  const [query, setQuery] = useState<string | null>(null); // what is typed; null: the picked company's name shows
  const [open, setOpen] = useState(false);
  const [browse, setBrowse] = useState(false); // "Search …'s list…": the whole list
  const [kind, setKind] = useState<CatalogKind | null>(companies.kind);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(0);
  const [newName, setNewName] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const listId = `${id}-list`;
  const optionId = (row: number) => `${id}-option-${row}`;
  const typed = query?.trim() ?? "";
  const shown = query ? matchCompanies(choices, query) : choices;
  const catalog = companies.list;
  // The list's suppliers to show, without one just added from it (the page's list leaves it out once refreshed).
  const fresh = (rows: PickRow[]) => rows.filter((r) => !added.some((a) => a.name === r.name));
  const listRows = !catalog
    ? []
    : fresh(browse || typed.length >= LIST_FROM ? catalog.rows.filter((r) => nameMatches(r.name, typed)) : typed ? [] : suggestions(catalog, kind));
  // The rows the arrow keys move through: before typing "Not set", the suggestions, then your companies; when typing
  // your companies, then the list's; only the list's while browsing it.
  const own: Row[] = shown.map((company) => ({ type: "company", company }));
  const fromList: Row[] = listRows.map((entry) => ({ type: "list", entry }));
  const rows: Row[] = browse ? fromList : query ? [...own, ...fromList] : [{ type: "none" }, ...fromList, ...own];
  const idOf = (row: Row) => (row.type === "company" ? row.company.id : row.type === "none" ? "" : null);
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`, failed && `${id}-failed`].filter(Boolean).join(" ");

  useEffect(() => {
    const popover = list.current;
    if (!popover) return;
    if (open && !popover.matches(":popover-open")) popover.showPopover();
    if (!open && popover.matches(":popover-open")) popover.hidePopover();
  }, [open]);
  useEffect(() => {
    if (open) document.getElementById(optionId(active))?.scrollIntoView({ block: "nearest" });
  });

  // The bill's kind from its form (a utility's or fixed cost's Kind), read as the list opens or the search changes.
  const readKind = () => {
    const field = input.current?.form?.elements.namedItem("kind");
    const value = field instanceof RadioNodeList || field instanceof HTMLInputElement || field instanceof HTMLSelectElement ? field.value : null;
    setKind(isCatalogKind(value) ? value : companies.kind);
  };
  const show = () => {
    if (open) return;
    readKind();
    setActive(Math.max(0, rows.findIndex((row) => idOf(row) === pickedId)));
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    setQuery(null);
    setBrowse(false);
  };
  const pick = (companyId: string) => {
    setPickedId(companyId);
    setFailed(false);
    close();
  };
  // Added (or picked instead) in the dialog over this one, or from the list: picked here, and listed until the page's
  // list has it.
  const take = (company: { id: string; name: string }) => {
    setAdded((list) => [...list, company]);
    pick(company.id);
  };
  const choose = async (row: Row) => {
    if (row.type !== "list") return pick(idOf(row) ?? "");
    close();
    const { company } = await addFromCatalog(row.entry.catalogKey);
    if (company) take(company);
    else setFailed(true);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) return show();
      setActive((row) => Math.min(Math.max(row + (event.key === "ArrowDown" ? 1 : -1), 0), rows.length - 1));
    } else if (event.key === "Enter" && open) {
      event.preventDefault(); // pick, don't save the form
      if (active < rows.length) void choose(rows[active]);
    } else if (event.key === "Escape" && open) {
      event.preventDefault(); // close the list, not the dialog
      event.stopPropagation();
      close();
    }
  };
  // Focus leaving the field and its list (to another field, or into the add dialog) closes the list.
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) close();
  };

  // Headings: your companies used on this property, then the others, when there are both ("Your suppliers" instead
  // beside the list's); the list's ("Suggested" before typing).
  const groups = shown.some((c) => c.used) && shown.some((c) => !c.used);
  const heading = (row: Row, i: number): string | null => {
    const before = rows[i - 1];
    if (row.type === "list") return before?.type === "list" ? null : typed || browse ? t.fromList.replace("{country}", catalog?.country ?? "") : t.suggested;
    if (row.type !== "company") return null;
    if (groups && (before?.type !== "company" || (before.company.used && !row.company.used))) return row.company.used ? t.used : t.others;
    return !groups && before?.type !== "company" && listRows.length > 0 ? t.yours : null;
  };
  // A name, the words typed in bold.
  const named = (text: string) =>
    typed
      ? matchParts(text, typed).map((part, i) =>
          part.match ? (
            <strong key={i} className="font-bold">
              {part.text}
            </strong>
          ) : (
            part.text
          ),
        )
      : text;

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- focus leaving the field and its list closes the list
    <div className="flex flex-col gap-1.5" onBlur={onBlur}>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className={`relative ${open ? "company-anchor" : ""}`}>
        <input
          ref={input}
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && active < rows.length ? optionId(active) : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          autoComplete="off"
          value={query ?? choices.find((c) => c.id === pickedId)?.name ?? ""}
          placeholder={emptyLabel}
          onChange={(event) => {
            readKind();
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onClick={show}
          onKeyDown={onKeyDown}
          className={`${inputClass} w-full pr-10`}
        />
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted">
          <ChevronDownIcon />
        </span>
      </div>
      <input type="hidden" name={name} value={pickedId} />
      {hint && (
        <span id={`${id}-hint`} className="text-xs font-normal text-muted">
          {hint}
        </span>
      )}
      {error && (
        <span id={`${id}-error`} className={errorTextClass}>
          {error}
        </span>
      )}
      {failed && (
        <span id={`${id}-failed`} role="alert" className={errorTextClass}>
          {t.addFailed}
        </span>
      )}
      {/* Mounted while closed (a popover hides itself), so the add dialog stays open when the list closes. */}
      <div ref={list} popover="manual" className="company-list rounded-2xl border border-line bg-surface p-1 text-ink shadow-card">
        <div id={listId} role="listbox" aria-label={label} className="flex max-h-64 flex-col overflow-y-auto">
          {rows.map((row, i) => {
            const selected = idOf(row) === pickedId;
            const title = heading(row, i);
            return [
              title && (
                <div key={`heading-${i}`} role="presentation" className="shrink-0 px-3 pt-2 pb-1 text-xs font-semibold text-muted">
                  {title}
                </div>
              ),
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus -- a combobox option: the field keeps focus, the arrow keys and Enter pick it (aria-activedescendant)
              <div
                key={row.type === "list" ? row.entry.catalogKey : (idOf(row) ?? "")}
                id={optionId(i)}
                role="option"
                aria-selected={selected}
                // Keep the focus in the field (its blur would close the list before the click).
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => void choose(row)}
                onMouseMove={() => setActive(i)}
                className={`flex min-h-10 shrink-0 cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 ${i === active ? "bg-surface-2" : ""} ${row.type === "none" ? "text-muted" : ""}`}
              >
                {row.type === "list" ? (
                  <span className="flex min-w-0 flex-col">
                    <span className="break-words">{named(row.entry.name)}</span>
                    <span className="text-xs text-muted">{row.entry.note}</span>
                  </span>
                ) : (
                  <span className="min-w-0 break-words">{row.type === "company" ? named(row.company.name) : emptyLabel}</span>
                )}
                {selected && (
                  <span className="shrink-0 text-brand">
                    <CheckIcon />
                  </span>
                )}
              </div>,
            ];
          })}
        </div>
        {query && rows.length === 0 && <p className="px-3 py-2 text-sm text-muted">{t.noMatch}</p>}
        {catalog && !browse && (
          <div className="mt-1 border-t border-rule pt-1">
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setBrowse(true);
                setActive(0);
              }}
              className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left font-semibold text-brand hover:bg-surface-2"
            >
              <SearchIcon />
              {t.searchList.replace("{country}", catalog.country)}
            </button>
          </div>
        )}
        {companies.canAdd && (
          // The dialog's form starts with the name typed so far. Focus goes back to the field first, so it returns there
          // when the dialog closes (saved, picked or cancelled).
          <div
            className="mt-1 border-t border-rule pt-1"
            onMouseDownCapture={(event) => event.preventDefault()}
            onClickCapture={() => {
              setNewName(query ?? "");
              input.current?.focus();
              close();
            }}
          >
            <AddCompanyDialog
              label={
                <>
                  <PlusIcon />
                  {t.add}
                </>
              }
              buttonClassName="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left font-semibold text-brand hover:bg-surface-2"
              t={companies.t}
              category={companies.category}
              name={newName}
              onSaved={take}
              onExisting={take}
            />
          </div>
        )}
      </div>
    </div>
  );
}
