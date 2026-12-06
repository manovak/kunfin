"use client";

import { usePathname } from "next/navigation";
import { Fragment, useState, type ReactNode } from "react";
import { ChevronDownIcon } from "@/components/icons";
import { FOLDED_COUNTRIES_COOKIE } from "@/lib/countries";
import { sideGroupClass } from "@/lib/ui";

const YEAR = 60 * 60 * 24 * 365;

function remember(folded: string[]) {
  document.cookie = `${FOLDED_COUNTRIES_COOKIE}=${folded.join(".")}; path=/; max-age=${YEAR}; samesite=lax`;
}

// The sidebar's properties by country (docs/ui.md, Sidebar): a header per country that folds its list on a click,
// remembered in this browser (a cookie, so the server already draws it folded). The property you are on stays shown
// under its folded country. rows: each property's menu link, by its href.
export function CountryGroups({
  groups,
  folded: initial,
}: {
  groups: { country: string; name: string; rows: { href: string; row: ReactNode }[] }[];
  folded: string[];
}) {
  const [folded, setFolded] = useState(initial);
  const pathname = usePathname();

  function toggle(country: string) {
    const next = folded.includes(country) ? folded.filter((c) => c !== country) : [...folded, country];
    setFolded(next);
    remember(next);
  }

  return groups.map(({ country, name, rows }) => {
    const open = !folded.includes(country);
    const shown = open ? rows : rows.filter(({ href }) => pathname === href || pathname.startsWith(`${href}/`));
    return (
      <Fragment key={country}>
        <button type="button" aria-expanded={open} onClick={() => toggle(country)} className={sideGroupClass}>
          {name}
          <span className="ml-auto font-semibold tracking-normal tabular-nums">{rows.length}</span>
          {/* A chevron, 16 px: down while open, shown on hover or focus; right once folded. An icon, not the › character,
              which sits at the height of small letters, below the middle of the capitals. */}
          <span
            className={`flex shrink-0 transition-transform *:size-4 ${open ? "invisible group-hover:visible group-focus-visible:visible pointer-coarse:visible" : "-rotate-90"}`}
          >
            <ChevronDownIcon />
          </span>
        </button>
        {shown.map(({ href, row }) => (
          <Fragment key={href}>{row}</Fragment>
        ))}
      </Fragment>
    );
  });
}
