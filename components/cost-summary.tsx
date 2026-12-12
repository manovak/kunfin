import type { ReactNode } from "react";
import { RentHero } from "@/components/rent-hero";
import { YearChange } from "@/components/year-change";
import { cardHeaderClass, tileClass } from "@/lib/ui";

const ACROSS: Record<number, string> = { 2: "", 3: "sm:grid-cols-3", 4: "sm:grid-cols-4", 5: "sm:grid-cols-5", 6: "sm:grid-cols-6" };

export type CostTile = { key: string; label: string; amount: string; change: number | null };

// The cost header on top of Bills (& utilities) and Tenant bills (docs/ui.md, The rent header; as Housing and Lease &
// rent, 12.12.2026): the title and subtitle as its lead, the year's total with "in 2026", a line with the average
// ("≈ €59.71 / month") and its change against last year ("↑ 6% vs 2025"), or lastYear when last year was tracked only
// from some month ("2025: €285.10 (from Aug)"), then actions (+ Add). On the right the tiles' title with the year
// (yearNav), then a tile per cost with an amount that year (its name, its year total and its change) in two rows at most:
// two across up to four, then half of them (rounded up) across, so five are 3 + 2; two across on a phone.
export function CostSummary({ title, subtitle, actions, yearNav, inYear, tilesTitle, total, change, vs, lastYear, average, tiles, labels }: {
  title: string;
  subtitle: string;
  actions: ReactNode;
  yearNav: ReactNode;
  inYear: string;
  tilesTitle: string;
  total: string;
  change: number | null;
  vs: string;
  lastYear: string | null;
  average: string | null;
  tiles: CostTile[];
  labels: { changeUp: string; changeDown: string };
}) {
  const against = change !== null ? <YearChange percent={change} vs={vs} labels={labels} /> : lastYear;
  const line = (against || average) && (
    <>
      {average && <span className="tabular-nums">{average}</span>}
      {against && average && " · "}
      {against}
    </>
  );
  return (
    <RentHero
      id="cost-summary"
      lead={
        <>
          <span className="font-semibold text-ink">{title}</span> · {subtitle}
        </>
      }
      amount={total}
      perMonth={inYear}
      status={line ? { text: line, tone: "text-muted" } : null}
      actions={actions}
      months={
        <>
          <div className={cardHeaderClass}>
            <h3 className="font-semibold">{tilesTitle}</h3>
            {yearNav}
          </div>
          {tiles.length > 0 && (
            <ul className={`grid grid-cols-2 gap-2 ${ACROSS[Math.min(6, Math.max(2, Math.ceil(tiles.length / 2)))]}`}>
              {tiles.map((tile) => (
                <li key={tile.key} className={`flex min-w-0 flex-col gap-0.5 ${tileClass}`}>
                  <span className="text-xs font-medium break-words text-muted">{tile.label}</span>
                  <span className="font-semibold whitespace-nowrap tabular-nums">{tile.amount}</span>
                  {tile.change !== null && (
                    <span className="text-xs">
                      <YearChange percent={tile.change} labels={labels} />
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      }
    />
  );
}
