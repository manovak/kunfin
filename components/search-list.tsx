"use client";

import { useState, type ReactNode } from "react";
import { SearchField } from "@/components/search-field";
import { nameMatches } from "@/lib/companies";

// A list with a search above it that filters as you type (accents and case aside, as Suppliers'): each row's text is
// what is searched, its node what is shown. noMatch: "Nothing matches “{query}”."
export function SearchList({ label, noMatch, rows }: { label: string; noMatch: string; rows: { text: string; node: ReactNode }[] }) {
  const [query, setQuery] = useState("");
  const shown = query.trim() ? rows.filter((r) => nameMatches(r.text, query)) : rows;
  return (
    <>
      <SearchField label={label} value={query} onChange={(event) => setQuery(event.target.value)} />
      {shown.length === 0 && <p className="text-sm text-muted">{noMatch.replace("{query}", query.trim())}</p>}
      <ul>{shown.map((r) => r.node)}</ul>
    </>
  );
}
