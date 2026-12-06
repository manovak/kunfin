import type { ReactNode } from "react";
import { disclosureClass } from "@/lib/ui";

// What has ended (Bills' fixed costs, Insurance), collapsed at the foot of its list: "Ended (2)" opens it in place,
// without JavaScript. label: that line, with the count.
export function EndedList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group flex flex-col">
      <summary className={disclosureClass}>
        <span aria-hidden="true" className="text-muted transition-transform group-open:rotate-90">
          ›
        </span>
        {label}
      </summary>
      <div className="flex flex-col gap-3 pt-2">{children}</div>
    </details>
  );
}
