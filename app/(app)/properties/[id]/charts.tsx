import { ChartKeys } from "@/components/chart-keys";
import { smoothPath, type Point } from "@/lib/chart";
import { chartBandClass, chartHighlightClass, chartTipClass } from "@/lib/ui";

// One line of a chart's tooltip: its colour (none for a total), its name and its amount.
export type TipRow = { swatch?: string; label: string; value: string; strong?: boolean };

// A month of the month chart: its name under it, its tooltip's title and rows, and its amount in cents (the month's
// result, or what a home cost that month).
export type ChartMonth = { name: string; title: string; cents: number; rows: TipRow[] };

// The tooltip over a month or a bar's part, shown while it is hovered or tapped (focused); it opens towards the middle
// of the chart, so the first and last ones stay inside the card.
function Tip({ title, rows, align }: { title?: string; rows: TipRow[]; align: "start" | "center" | "end" }) {
  const place = { start: "left-0", center: "left-1/2 -translate-x-1/2", end: "right-0" }[align];
  return (
    <div aria-hidden="true" className={`${chartTipClass} ${place}`}>
      {title && <p className="font-semibold">{title}</p>}
      {rows.map((row) => (
        <p key={row.label} className="flex items-center gap-2">
          <span className={`size-2.5 shrink-0 rounded-sm ${row.swatch ?? ""}`} />
          <span className="text-muted">{row.label}</span>
          <span className={`ml-auto pl-4 tabular-nums ${row.strong ? "font-semibold" : ""}`}>{row.value}</span>
        </p>
      ))}
    </div>
  );
}

// What a month or part says to a screen reader: its title and each line of its tooltip.
const said = (rows: TipRow[], title?: string) => [title, rows.map((row) => `${row.label} ${row.value}`).join(", ")].filter(Boolean).join(": ");

const align = (i: number, count: number) => (i === 0 ? "start" : i === count - 1 ? "end" : "center");

// The line is drawn in a 1200 × 100 box stretched over the chart, each month 100 wide with its point in the middle;
// strokes keep their width (non-scaling-stroke). PAD keeps the highest and lowest points, and their dots, inside.
const W = 1200;
const H = 100;
const PAD = 10;

// The Overview cards' month chart (docs/ui.md, Charts): one smooth cobalt line through each month's amount (the
// result; a home's costs), a soft fade under it to the bottom and a faint line at zero, so a month with a loss dips
// below it. Solid up to lastSolid (this month; 11 for a past year, -1 for one that hasn't started), then dashed with a
// lighter fade for the months expected. No scale, no legend, no grid. Hovering (tapping) a month, or reaching it with
// the arrow keys (ChartKeys), shows a soft band over it, a dot on the line and its amounts; a screen reader hears them.
export function MonthLine({ months, lastSolid, label }: { months: ChartMonth[]; lastSolid: number; label: string }) {
  const values = months.map((m) => m.cents);
  const top = Math.max(0, ...values);
  const range = top - Math.min(0, ...values);
  // Zero is at the bottom unless a month is below it; a year of nothing is a flat line along the bottom.
  const y = (cents: number) => (range ? PAD + ((top - cents) / range) * (H - 2 * PAD) : H - PAD);
  const points: Point[] = values.map((cents, i) => [(W / 12) * (i + 0.5), y(cents)]);
  // The part of the line from one month to another, and the fade under it down to the bottom.
  const area = (from: number, to: number) => `${smoothPath(points, from, to)}L${points[to][0]} ${H}L${points[from][0]} ${H}Z`;
  const line = { fill: "none", strokeWidth: 2.5, strokeLinecap: "round", strokeLinejoin: "round", vectorEffect: "non-scaling-stroke", className: "stroke-brand" } as const;
  const ahead = Math.max(lastSolid, 0); // where the dashed part starts
  return (
    <ChartKeys label={label} className="flex flex-1 flex-col gap-2">
      {/* At least 112 px, and as tall as the card leaves it beside Coming up. */}
      <div className="relative min-h-28 flex-1">
        <svg aria-hidden="true" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible text-brand">
          <defs>
            <linearGradient id="month-line-fade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="currentColor" stopOpacity={0.28} />
              <stop offset="1" stopColor="currentColor" stopOpacity={0} />
            </linearGradient>
          </defs>
          {lastSolid > 0 && <path d={area(0, lastSolid)} fill="url(#month-line-fade)" />}
          {lastSolid < 11 && <path d={area(ahead, 11)} fill="url(#month-line-fade)" className="opacity-40" />}
          <line x1={0} x2={W} y1={y(0)} y2={y(0)} vectorEffect="non-scaling-stroke" className="stroke-rule" />
          {lastSolid > 0 && <path d={smoothPath(points, 0, lastSolid)} {...line} />}
          {lastSolid < 11 && <path d={smoothPath(points, ahead, 11)} strokeDasharray="6 6" {...line} />}
        </svg>
        <div className="absolute inset-0 grid grid-cols-12">
          {months.map((m, i) => (
            // Focusable: a tap shows the tooltip on a phone, and the arrow keys move between the months.
            <div key={m.name} data-chart-point role="img" aria-label={said(m.rows, m.title)} tabIndex={i === 0 ? 0 : -1} className="group relative outline-none">
              <span className={`${chartBandClass} inset-x-1 inset-y-0`} />
              {/* Up to the month's point, its height in whole percent (h-0/100 … h-100/100, generated in globals.css). */}
              <div className={`absolute inset-x-0 bottom-0 h-${Math.round(H - points[i][1])}/100`}>
                <span className="absolute top-0 left-1/2 size-3 -translate-1/2 rounded-full bg-brand opacity-0 ring-2 ring-surface group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:group-focus:opacity-100" />
                {/* The first and last three open towards the middle: a tip is wider than three months on a phone. */}
                <Tip title={m.title} rows={m.rows} align={i < 3 ? "start" : i > 8 ? "end" : "center"} />
              </div>
            </div>
          ))}
        </div>
      </div>
      {/* Every other month's name where twelve don't fit. */}
      <div aria-hidden="true" className="grid grid-cols-12 text-center text-xs text-muted">
        {months.map((m, i) => (
          <span key={m.name} className={i % 2 ? "@max-sm:invisible" : ""}>
            {m.name}
          </span>
        ))}
      </div>
    </ChartKeys>
  );
}

// A thick horizontal bar in parts, each as long as its amount with a small gap between them (rent against costs, a
// home's costs by kind, booked nights against the rest). Hovering (tapping) a part, or reaching it with the arrow keys,
// shows its tooltip. Parts of nothing
// are left out; with none at all, an empty track.
export function SplitBar({ parts, label }: { parts: { key: string; cents: number; color: string; rows: TipRow[] }[]; label: string }) {
  const shown = parts.filter((p) => p.cents > 0);
  const total = shown.reduce((sum, p) => sum + p.cents, 0);
  return (
    <ChartKeys label={label} className="flex h-5 gap-1">
      {shown.length === 0 && <div className="flex-1 rounded-md bg-surface-2" />}
      {shown.map((p, i) => (
        // Its share in whole percent (grow-1 … grow-100, generated in globals.css), at least 1 so a small part shows.
        <div
          key={p.key}
          data-chart-point
          role="img"
          aria-label={said(p.rows)}
          tabIndex={i === 0 ? 0 : -1}
          className={`group relative isolate min-w-2 basis-0 outline-none hover:z-10 focus:z-10 grow-${Math.max(1, Math.round((100 * p.cents) / total))}`}
        >
          <span aria-hidden="true" className={`${chartHighlightClass} -inset-1.5`} />
          <div className={`h-full rounded-md ${p.color}`} />
          <Tip rows={p.rows} align={align(i, shown.length)} />
        </div>
      ))}
    </ChartKeys>
  );
}
