import Link from "next/link";
import { roundButtonClass } from "@/lib/ui";

// ‹ 2026 › in a pill: links to the previous and next of `years` (pickYear's, or a card's own; href: the page, maybe with its own query; year= is added).
export function YearNav({ years, year, href, label, labels }: {
  years: string[]; year: string; href: string; label: string; labels: { previousYear: string; nextYear: string };
}) {
  const index = years.indexOf(year);
  const arrow = (to: string | undefined, name: string, glyph: string) =>
    to ? (
      <Link href={`${href}${href.includes("?") ? "&" : "?"}year=${to}`} aria-label={name} className={`${roundButtonClass} text-ink hover:bg-surface`}>
        {glyph}
      </Link>
    ) : (
      <span aria-hidden="true" className={`${roundButtonClass} text-muted opacity-40`}>
        {glyph}
      </span>
    );
  return (
    <nav aria-label={label} className="flex shrink-0 items-center gap-1 rounded-full bg-surface-2">
      {arrow(years[index - 1], labels.previousYear, "‹")}
      <span aria-current="page" className="min-w-16 text-center text-lg font-semibold">
        {year}
      </span>
      {arrow(years[index + 1], labels.nextYear, "›")}
    </nav>
  );
}
