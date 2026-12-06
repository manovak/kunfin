import type { ReactNode } from "react";
import { YearChange } from "@/components/year-change";
import { cardClass, cardHeaderClass, sectionTitleClass, tileClass } from "@/lib/ui";

// cents: its year total (null: none), so a page can tell how many kinds of cost the year has.
export type CostTile = { key: string; label: string; amount: string; cents: number | null; change: number | null };

// The cost summary on top of Bills (& utilities) and Tenant bills (backlog, 8.11.2026; mockup cost-summary-v2): the
// title and subtitle, the card's actions top right (+ Add and the year), then centred and sized as on Result & return
// the total's label, the total and a line under it: its change against last year ("↑ 6% vs 2025"), or lastYear when
// last year was tracked only from some month ("2025: €285.10 (from Aug)"), then the average ("≈ €59.71 / month").
// Then one centred row of equal tiles, 128 to 220 px each, a second centred row only when they don't fit: each cost's
// name, amount and change (none given: nothing under the total).
export function CostSummary({ title, subtitle, actions, totalLabel, total, change, vs, lastYear, average, tiles, labels }: {
  title: string;
  subtitle: string;
  actions: ReactNode;
  totalLabel: string;
  total: string;
  change: number | null;
  vs: string;
  lastYear: string | null;
  average: string | null;
  tiles: CostTile[];
  labels: { changeUp: string; changeDown: string };
}) {
  const against = change !== null ? <YearChange percent={change} vs={vs} labels={labels} /> : lastYear;
  return (
    <section aria-labelledby="cost-summary" className={`${cardClass} @container`}>
      <div className={`${cardHeaderClass} flex-wrap`}>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id="cost-summary" className={sectionTitleClass}>
            {title}
          </h2>
          <p className="text-sm text-muted">{subtitle}</p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>
      </div>
      <div className="flex flex-col items-center gap-0.5 text-center">
        <p className="text-sm text-muted">{totalLabel}</p>
        <p className="text-3xl leading-tight font-bold tracking-tight text-brand tabular-nums @2xs:text-4xl">{total}</p>
        {(against || average) && (
          <p className="text-sm text-muted">
            {against}
            {against && average && " · "}
            {average && <span className="tabular-nums">{average}</span>}
          </p>
        )}
      </div>
      {tiles.length > 0 && (
        <ul className="flex flex-wrap justify-center gap-3">
          {tiles.map((tile) => (
            <li key={tile.key} className={`flex max-w-55 min-w-32 flex-1 basis-32 flex-col items-center gap-0.5 text-center ${tileClass}`}>
              <span className="text-xs font-medium break-words text-muted">{tile.label}</span>
              <span className="font-semibold whitespace-nowrap tabular-nums">{tile.amount}</span>
              <span className="text-xs">
                <YearChange percent={tile.change} labels={labels} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
