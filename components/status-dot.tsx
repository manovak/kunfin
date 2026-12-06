import type { Messages } from "@/lib/i18n/en";
import type { sidebarStatus } from "@/lib/uses";

type Status = ReturnType<typeof sidebarStatus>;
const DOT: Record<Status, string> = { rented: "bg-brand", home: "bg-home", empty: "bg-empty" };
const STATUSES: Status[] = ["rented", "home", "empty"];

// A property's dot in a list: blue for a rental, green for a home, grey when empty (lib/uses.ts, sidebarStatus).
export function StatusDot({ status, small = false }: { status: Status; small?: boolean }) {
  return <span aria-hidden="true" className={`shrink-0 rounded-full ${small ? "size-2" : "size-2.5"} ${DOT[status]}`} />;
}

// What the dots mean, under a list of properties.
export function StatusLegend({ t, className = "" }: { t: Messages["nav"]["legend"]; className?: string }) {
  return (
    <ul aria-label={t.label} className={`flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted ${className}`}>
      {STATUSES.map((status) => (
        <li key={status} className="flex items-center gap-1.5">
          <StatusDot status={status} small />
          {t[status]}
        </li>
      ))}
    </ul>
  );
}
