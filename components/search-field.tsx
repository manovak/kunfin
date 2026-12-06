import type { ComponentProps } from "react";
import { SearchIcon } from "@/components/icons";
import { searchFieldClass, searchIconClass, searchInputClass } from "@/lib/ui";

// Every search on a page (docs/ui.md, Search): a white pill with Dashboard's fine border and shadow and the magnifier
// inside on the left. label: its placeholder and its name for screen readers. className: the wrapper's (its width in a
// row); big: Help home's, 56 px with 18 px text; children: what sits over or under it (Help's "/" key and its list); the
// rest goes to the input (a combobox's attributes, a ref).
export function SearchField({
  label,
  className = "",
  big = false,
  children,
  ...input
}: Omit<ComponentProps<"input">, "type" | "className"> & { label: string; className?: string; big?: boolean }) {
  return (
    <div className={`${searchFieldClass} ${className}`}>
      <span className={searchIconClass}>
        <SearchIcon />
      </span>
      <input type="search" placeholder={label} aria-label={label} {...input} className={`${searchInputClass} ${big ? "min-h-14 text-lg" : ""}`} />
      {children}
    </div>
  );
}
