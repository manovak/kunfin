import { rowClass } from "@/lib/ui";

export function DetailList({ rows }: { rows: [string, string | null][] }) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label} className={rowClass}>
          <dt className="text-xs font-medium text-muted">{label}</dt>
          <dd className="font-semibold break-words tabular-nums">{value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
