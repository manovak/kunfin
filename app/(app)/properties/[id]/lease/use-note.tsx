import { LockIcon } from "@/components/icons";
import type { Messages } from "@/lib/i18n/en";
import { formatDate, type Locale } from "@/lib/i18n/locale";
import { rowClass } from "@/lib/ui";
import { longTermAhead, propertyUseOn, type UsePeriod } from "@/lib/uses";

// Whether the property takes leases now: a long-term rental today, or one ahead (its lease is signed early).
export const takesLeases = (uses: UsePeriod[], today: string) => propertyUseOn(uses, today) === "long_term" || longTermAhead(uses, today) !== null;

// On Lease & rent of a property that isn't a long-term rental today (docs/property-uses.md §1): what it is now, and
// either when a long-term rental starts or that these are the leases from when it was one. Nothing for a rental.
export function UseNote({ uses, today, locale, t, names }: {
  uses: UsePeriod[];
  today: string;
  locale: Locale;
  t: Messages["lease"];
  names: Messages["property"]["uses"];
}) {
  const use = propertyUseOn(uses, today);
  if (use === "long_term") return null;
  const ahead = longTermAhead(uses, today);
  const text = (ahead ? t.rentalAhead.replace("{date}", formatDate(locale, ahead)) : t.notRental).replace("{use}", names[use]);
  return (
    <p className={`flex items-center gap-2 text-sm ${rowClass}`}>
      <span aria-hidden="true" className="shrink-0 text-muted *:size-4">
        <LockIcon />
      </span>
      {text}
    </p>
  );
}
