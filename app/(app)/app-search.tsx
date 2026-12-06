"use client";

import { Fragment, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { noteHelpFrom } from "@/components/help-link";
import { SearchIcon } from "@/components/icons";
import { SearchField } from "@/components/search-field";
import { searchApp, type SearchItem } from "@/lib/app-search";
import { fold } from "@/lib/companies";
import type { Messages } from "@/lib/i18n/en";
import { capsLabelClass, keyHintClass, menuItemClass, optionActiveClass, searchFieldClass, searchIconClass, searchInputClass, searchWindowClass, sideIdleClass, sideLinkClass } from "@/lib/ui";
import { searchIndex } from "./search-actions";

// What opens the window: SearchOpener sends it, AppSearch listens.
const OPEN = "app-search:open";
const open = () => window.dispatchEvent(new Event(OPEN));

// A way to open the app's search (docs/ui.md, Search): "row", the sidebar's row under Dashboard, as the other rows (the
// same pill, grey, never current) with the "/" key on its right; "field", a phone's on the Dashboard, a button that looks
// like a search field.
export function SearchOpener({ t, kind }: { t: Messages["search"]; kind: "row" | "field" }) {
  if (kind === "row") {
    return (
      <button type="button" onClick={open} className={`${sideLinkClass} ${sideIdleClass} w-full cursor-pointer text-left`}>
        <SearchIcon />
        <span className="flex-1">{t.open}</span>
        <kbd className={keyHintClass} aria-hidden="true">
          /
        </kbd>
      </button>
    );
  }
  return (
    <div className={searchFieldClass}>
      <span className={searchIconClass}>
        <SearchIcon />
      </span>
      <button type="button" onClick={open} aria-label={t.label} className={`${searchInputClass} cursor-pointer text-left text-muted`}>
        {t.open}
      </button>
    </div>
  );
}

// The app's search window, once in the (app) layout: a click on a SearchOpener, "/" (not while typing in a field) or
// Ctrl+K / ⌘K opens it over the page. What it finds comes from the server each time it opens (search-actions.ts); as
// you type, the matches drop down by group (lib/app-search.ts): Properties (and their tabs), Contractors, Settings,
// How-tos. ↑ ↓ pick one, Enter or a click opens it, Esc or a click outside closes. A combobox for screen readers.
export function AppSearch({ t }: { t: Messages["search"] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const listId = useId();
  const [items, setItems] = useState<SearchItem[] | null>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const found = searchApp(items ?? [], query, fold);
  const hits = found.flatMap((group) => group.items);

  useEffect(() => {
    const show = () => {
      if (dialog.current?.open) return;
      dialog.current?.showModal();
      void searchIndex().then(setItems);
    };
    const keys = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.closest("input, textarea, select, [contenteditable=true]");
      // "/" unless keyboard shortcuts are off (Settings → My account → Accessibility); Ctrl/Cmd+K always.
      const slash = event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !typing && document.documentElement.dataset.shortcuts !== "off";
      const k = event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey) && !event.altKey;
      if (!slash && !k) return;
      event.preventDefault();
      show();
    };
    window.addEventListener(OPEN, show);
    document.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener(OPEN, show);
      document.removeEventListener("keydown", keys);
    };
  }, []);

  const close = () => dialog.current?.close();
  const go = (item: SearchItem) => {
    if (item.href.includes("/help/")) noteHelpFrom();
    close();
    router.push(item.href);
  };
  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && hits.length > 0) {
      event.preventDefault();
      setActive((at) => (at + (event.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length);
    } else if (event.key === "Enter" && hits[active]) {
      event.preventDefault();
      go(hits[active]);
    }
  };

  let at = -1; // each option's place in hits, across the groups
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- the click on the backdrop; Esc closes it from the keyboard (a native dialog)
    <dialog
      ref={dialog}
      aria-label={t.open}
      onClose={() => {
        setQuery("");
        setActive(0);
      }}
      // A click on the dim backdrop lands on the dialog itself: close.
      onClick={(event) => event.target === dialog.current && close()}
      className={searchWindowClass}
    >
      <div className="flex flex-col gap-2 p-3">
        <SearchField
          label={t.open}
          aria-label={t.label}
          // eslint-disable-next-line jsx-a11y/no-autofocus -- the search window is opened to be typed in
          autoFocus
          role="combobox"
          aria-expanded={hits.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={hits[active] ? `${listId}-${active}` : undefined}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
        <div id={listId} role="listbox" aria-label={t.open} className="flex max-h-96 flex-col gap-0.5 overflow-y-auto *:shrink-0">
          {query.trim() === "" ? (
            <p className="px-3 py-2 text-sm text-muted">{t.hint}</p>
          ) : items === null ? (
            <p className="px-3 py-2 text-sm text-muted">{t.loading}</p>
          ) : found.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted">{t.noMatch.replace("{query}", query.trim())}</p>
          ) : (
            found.map(({ group, items: rows }) => (
              <Fragment key={group}>
                <p role="presentation" className={`${capsLabelClass} px-3 pt-2 pb-1`}>
                  {t.groups[group]}
                </p>
                {rows.map((item) => {
                  at += 1;
                  const mine = at;
                  return (
                    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus -- a combobox option: the field keeps focus, the arrow keys and Enter pick it (aria-activedescendant)
                    <div
                      key={item.href + item.title}
                      id={`${listId}-${mine}`}
                      role="option"
                      aria-selected={mine === active}
                      onClick={() => go(item)}
                      onMouseEnter={() => setActive(mine)}
                      className={`${menuItemClass} cursor-pointer gap-3 ${mine === active ? optionActiveClass : ""}`}
                    >
                      <span className="min-w-0 truncate">{item.title}</span>
                      {item.detail && <span className="ml-auto shrink-0 text-sm font-normal text-muted">{item.detail}</span>}
                    </div>
                  );
                })}
              </Fragment>
            ))
          )}
        </div>
      </div>
    </dialog>
  );
}
