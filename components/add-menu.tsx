import type { ReactNode } from "react";
import { ChevronDownIcon, PlusIcon } from "@/components/icons";
import { buttonClass } from "@/lib/ui";

// + Add with a menu of what can be added (the cost summary's: Utility, Fixed cost, One-off cost); each item is the
// button of its dialog (menuItemClass), which opens over the page. The browser's popover (add-menu in globals.css):
// under the button, closed by a click outside, Esc, or a dialog opening. One per page (its id).
export function AddMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <button type="button" popoverTarget="add-menu" className={`${buttonClass} add-menu-anchor inline-flex shrink-0 items-center gap-2 whitespace-nowrap`}>
        <PlusIcon />
        {label}
        <ChevronDownIcon />
      </button>
      <div id="add-menu" popover="auto" className="add-menu rounded-2xl border border-line bg-surface p-1 text-ink shadow-card">
        {children}
      </div>
    </>
  );
}
