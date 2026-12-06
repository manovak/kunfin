import { SplitBar } from "@/app/(app)/properties/[id]/charts";
import { KINDS, type Kind } from "@/lib/result";

// A year's costs by kind (dashboard v2; docs/ui.md, Money cards): one bar split by kind and a line per kind with its
// colour, name, what it holds, amount and share, readable without hovering. Used by the Dashboard's home card and a
// property's money card (Result & return, What it costs). Kinds keep fixed colours, slice-1..4 in KINDS' order.
const TONE: Record<Kind, string> = { housing: "bg-slice-1", bills: "bg-slice-2", insurance: "bg-slice-3", extras: "bg-slice-4" };

export type KindView = { key: Kind; label: string; note: string; value: string; share: number; cents: number; tone: string };

// The kinds from their amounts: each formatted (money) with its whole-percent share of them all; extras only when there
// is something (most properties have none).
export function kindViews(cents: Record<Kind, number>, labels: { parts: Record<Kind, string>; partNotes: Record<Kind, string> }, money: (cents: number, kind: Kind) => string): KindView[] {
  const total = KINDS.reduce((sum, kind) => sum + cents[kind], 0);
  return KINDS.filter((kind) => kind !== "extras" || cents.extras > 0).map((kind) => ({
    key: kind,
    label: labels.parts[kind],
    note: labels.partNotes[kind],
    value: money(cents[kind], kind),
    share: total > 0 ? Math.round((100 * cents[kind]) / total) : 0,
    cents: cents[kind],
    tone: TONE[kind],
  }));
}

// barLabel: the bar for a screen reader ("Costs so far by kind: Housing 88%, …"). notes: what each kind holds (left
// out where the card is compact, as with two homes on the Dashboard); roomy: taller lines.
export function CostKinds({ kinds, barLabel, notes = true, roomy = true }: { kinds: KindView[]; barLabel: string; notes?: boolean; roomy?: boolean }) {
  return (
    <>
      <SplitBar
        label={barLabel}
        parts={kinds.map((k) => ({ key: k.key, cents: k.cents, color: k.tone, rows: [{ swatch: k.tone, label: k.label, value: `${k.value} · ${k.share}%` }] }))}
      />
      <ul className="flex flex-col">
        {kinds.map((k) => (
          <li key={k.key} className={`flex items-center gap-3 border-t border-rule first:border-t-0 ${roomy ? "py-2.5" : "py-1.5"}`}>
            <span aria-hidden="true" className={`size-3 shrink-0 rounded-sm ${k.tone}`} />
            <span className="min-w-0 flex-1 truncate">
              <span className="font-semibold">{k.label}</span>
              {notes && <span className="text-sm text-muted"> {k.note}</span>}
            </span>
            <span className="font-semibold tabular-nums">{k.value}</span>
            <span className="w-12 text-right text-muted tabular-nums">{k.share}%</span>
          </li>
        ))}
      </ul>
    </>
  );
}
