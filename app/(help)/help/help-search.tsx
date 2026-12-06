"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SearchField } from "@/components/search-field";
import { fold } from "@/lib/companies";
import { searchHelp, type HelpEntry } from "@/lib/help-search";
import type { Messages } from "@/lib/i18n/en";
import { dropdownClass, menuItemClass, optionActiveClass, searchKeyClass } from "@/lib/ui";

const SHOWN = 8;

// Help's search (docs/ui.md, Help): in its menu, and big on Help home (big). As you type, the how-tos with every word
// (lib/help.ts searchHelp: case and accents aside) drop down under it, best first, each with its topic; ↑ ↓ pick one,
// Enter or a click opens it, Esc closes the list. A combobox for screen readers. shortcut: "/" anywhere in Help (not
// while typing in a field) jumps to the big search when the page has one, else to this one.
export function HelpSearch({ entries, base, t, big = false, shortcut = false }: { entries: HelpEntry[]; base: string; t: Messages["help"]; big?: boolean; shortcut?: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const hits = searchHelp(entries, query, fold).slice(0, SHOWN);
  const showList = open && query.trim() !== "";

  useEffect(() => {
    if (!shortcut) return;
    const jump = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || target?.closest("input, textarea, select, [contenteditable=true]")) return;
      if (document.documentElement.dataset.shortcuts === "off") return; // turned off in Settings → My account
      event.preventDefault();
      const bigOne = document.querySelector<HTMLInputElement>('[data-help-search="big"]');
      (bigOne?.offsetParent ? bigOne : input.current)?.focus();
    };
    document.addEventListener("keydown", jump);
    return () => document.removeEventListener("keydown", jump);
  }, [shortcut]);

  const go = (entry: HelpEntry) => {
    setOpen(false);
    setQuery("");
    router.push(`${base}/help/${entry.topic}/${entry.id}`);
  };
  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (hits.length > 0) setActive((at) => (at + (event.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length);
    } else if (event.key === "Enter" && showList && hits[active]) {
      event.preventDefault();
      go(hits[active]);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <SearchField
      label={big ? t.searchHint : t.search}
      big={big}
      ref={input}
      role="combobox"
      aria-label={t.search}
      aria-expanded={showList}
      aria-controls={listId}
      aria-autocomplete="list"
      aria-activedescendant={showList && hits[active] ? `${listId}-${active}` : undefined}
      value={query}
      onChange={(event) => {
        setQuery(event.target.value);
        setActive(0);
        setOpen(true);
      }}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={onKeyDown}
      data-help-search={big ? "big" : "menu"}
    >
      {!query && (
        <kbd className={searchKeyClass} aria-hidden="true">
          /
        </kbd>
      )}
      {showList && (
        // A no-match line is plain text under the field, not a listbox (which may only hold options).
        hits.length === 0 ? (
          <div id={listId} className={dropdownClass}>
            <p className="px-3 py-2 text-sm text-muted">{t.noMatch.replace("{query}", query.trim())}</p>
          </div>
        ) : (
          <div id={listId} role="listbox" aria-label={t.search} className={dropdownClass}>
            {hits.map((entry, at) => (
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus -- a combobox option: the field keeps focus, the arrow keys and Enter pick it (aria-activedescendant)
              <div
                key={`${entry.topic}/${entry.id}`}
                id={`${listId}-${at}`}
                role="option"
                aria-selected={at === active}
                // Before the field loses focus (which closes the list), so the click still lands.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => go(entry)}
                onMouseEnter={() => setActive(at)}
                className={`${menuItemClass} cursor-pointer flex-col items-start justify-center py-1.5 ${at === active ? optionActiveClass : ""}`}
              >
                <span>{entry.title}</span>
                <span className="text-xs font-normal text-muted">{entry.topicTitle}</span>
              </div>
            ))}
          </div>
        )
      )}
    </SearchField>
  );
}
