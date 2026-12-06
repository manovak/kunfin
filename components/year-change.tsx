// A cost's change against last year (lib/lease-rules.ts yearChange): ↑ and the percent in red when it went up, ↓ in
// green when it went down, a grey 0% when the same; nothing without months to compare (null). vs: "vs 2025" after it
// (the cost summary's total). The arrow is for the eye only; a screen reader hears "up 12%". goodUp: a result, where up
// is green and down red (the Dashboard's rentals). chip: the percent in a soft pill of its colour (the Dashboard's money
// cards), the vs text beside it.
export function YearChange({ percent, vs, labels, goodUp = false, chip = false }: {
  percent: number | null;
  vs?: string;
  labels: { changeUp: string; changeDown: string };
  goodUp?: boolean;
  chip?: boolean;
}) {
  if (percent === null) return null;
  const better = percent > 0 === goodUp;
  const tone = chip
    ? `inline-flex h-7 items-center gap-1 rounded-full px-2.5 font-semibold ${percent === 0 ? "bg-surface-2 text-muted" : better ? "bg-good-soft text-on-good-soft" : "bg-danger-soft text-on-danger-soft"}`
    : percent === 0
      ? "text-muted"
      : better
        ? "font-semibold text-good"
        : "font-semibold text-danger";
  return (
    <span className="tabular-nums">
      <span className={`whitespace-nowrap ${tone}`}>
        {percent !== 0 && (
          <>
            <span aria-hidden="true">{percent > 0 ? "↑ " : "↓ "}</span>
            <span className="sr-only">{percent > 0 ? labels.changeUp : labels.changeDown} </span>
          </>
        )}
        {/* On a tiny base a percent says nothing ("4672%"): from 1000% up, how many times as much ("48×"). */}
        {percent >= 1000 ? `${Math.round(percent / 100 + 1)}×` : `${Math.abs(percent)}%`}
      </span>
      {vs && <span className="text-muted"> {vs}</span>}
    </span>
  );
}
