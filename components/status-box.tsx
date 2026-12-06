import type { ReactNode } from "react";

// A status in a pale tint with a plain icon, a label and a value: cobalt ("good": Renews), red ("alert": Expired) or
// grey ("plain": a fact beside them that needs nothing, like Started).
const BOXES = { good: "bg-brand-soft text-on-brand-soft", alert: "bg-danger-soft text-on-danger-soft", plain: "bg-surface-2 text-ink" };
export function StatusBox({ tone, label, value, icon }: { tone: keyof typeof BOXES; label: string; value: string; icon: ReactNode }) {
  const box = BOXES[tone];
  return (
    <div className={`flex items-center gap-2.5 rounded-2xl px-3.5 py-2 ${box}`}>
      <span aria-hidden="true" className="shrink-0">
        {icon}
      </span>
      <div>
        <p className="text-xs font-medium">{label}</p>
        <p className="font-semibold tabular-nums">{value}</p>
      </div>
    </div>
  );
}
