import { DialogButton } from "@/components/dialog";
import { messages } from "@/lib/i18n";
import { formatDate, formatMoney, type Locale } from "@/lib/i18n/locale";
import { itemNamer } from "@/lib/item-names";
import type { Item } from "@/lib/result";
import { textLinkClass } from "@/lib/ui";

const linkClass = `self-start text-sm ${textLinkClass}`;

// "How is this calculated?" under Result & return and the home card: every amount counted in the year, in groups (a
// title and its amounts; empty groups are left out), each with its date, what it was, its amount and whether it is in
// so far or expected.
export async function HowCalculated({ propertyId, currency, locale, year, groups }: {
  propertyId: string;
  currency: string;
  locale: Locale;
  year: string;
  groups: [string, (Item & { soFar: boolean })[]][];
}) {
  const { result: r } = messages(locale);
  const itemName = await itemNamer(propertyId, locale);
  const money = (cents: number) => formatMoney(locale, cents, currency);
  const shown = groups.filter(([, rows]) => rows.length > 0);

  return (
    <DialogButton label={r.how} buttonClassName={linkClass} title={r.howTitle} subtitle={r.howSubtitle.replace("{year}", year)} width="max-w-2xl">
      {shown.length === 0 ? (
        <p className="text-sm text-muted">{r.howNone.replace("{year}", year)}</p>
      ) : (
        <div className="flex flex-col gap-5">
          {shown.map(([title, rows]) => (
            <section key={title} className="flex flex-col gap-1">
              <h3 className="flex justify-between gap-3 font-semibold">
                {title}
                <span className="tabular-nums">{money(rows.reduce((sum, item) => sum + item.cents, 0))}</span>
              </h3>
              <ul className="flex flex-col text-sm">
                {rows.map((item, i) => (
                  <li key={i} className="flex items-center gap-3 border-t border-rule py-2 first:border-t-0">
                    <span className="w-24 shrink-0 text-muted tabular-nums">{formatDate(locale, item.date)}</span>
                    <span className="min-w-0 flex-1 break-words">{itemName(item)}</span>
                    <span className="shrink-0 tabular-nums">{money(item.cents)}</span>
                    <span className="w-20 shrink-0 text-right text-xs text-muted">{item.soFar ? r.soFar : r.expectedTag}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </DialogButton>
  );
}
