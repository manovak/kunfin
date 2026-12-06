import type { ReactNode } from "react";
import { Flows } from "@/components/dashboard-cards";
import { YearChange } from "@/components/year-change";
import { tagClass } from "@/lib/ui";

// The top of a property's money card (Result & return, What it costs; docs/ui.md, Money cards), as the Dashboard's home
// card: the label with the year, the figure in cobalt (red for a loss), ↑ ↓ for a rental, and the pace; on the right
// the change against last year as the chip with "vs Jan–Nov 2025" on the pace's line, or "No comparison yet".
// change undefined: nothing to compare (a year that hasn't started).
export function MoneyHero({ label, figure, loss = false, flow, pace, change, goodUp = false, vs, labels }: {
  label: string;
  figure: string;
  loss?: boolean;
  flow?: { income: string; costs: string };
  pace: ReactNode;
  change: number | null | undefined;
  goodUp?: boolean;
  vs: string;
  labels: { changeUp: string; changeDown: string; income: string; expenses: string; noComparison: string };
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-sm text-muted">{label}</p>
        <p className={`text-3xl leading-tight font-bold tabular-nums @2xs:text-4xl ${loss ? "text-danger" : "text-brand"}`}>{figure}</p>
        {flow && <Flows flow={flow} words={labels} className="text-sm" />}
        <p className="text-sm text-muted tabular-nums">{pace}</p>
      </div>
      {change !== undefined && (
        <div className="flex flex-col items-end gap-1 text-sm">
          {change !== null ? <YearChange percent={change} labels={labels} goodUp={goodUp} chip /> : <span className={tagClass}>{labels.noComparison}</span>}
          {change !== null && <span className="text-muted">{vs}</span>}
        </div>
      )}
    </div>
  );
}
