import type { ReactNode } from "react";
import { rowClass, rowTagClass } from "@/lib/ui";

// An item's first line: what it is (semibold) and, for one marked with an extra of the property, the extra's name as
// a tag beside it (lib/extras.ts extraTag).
export function ItemTitle({ text, tag }: { text: ReactNode; tag?: string | null }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
      <span className="min-w-0 break-words">{text}</span>
      {tag && <span className={rowTagClass}>{tag}</span>}
    </p>
  );
}

// One item in a card's list (a fixed or one-off cost on Bills, a maintenance entry): its lines on the left (what,
// details, when, its documents), and on the right its amount on top and its one Edit at the bottom.
export function ItemRow({ lines, amount, edit }: { lines: ReactNode; amount?: ReactNode; edit?: ReactNode }) {
  return (
    <li className={`flex items-stretch justify-between gap-3 ${rowClass}`}>
      <div className="flex min-w-0 flex-col gap-1">{lines}</div>
      <div className="flex shrink-0 flex-col items-end justify-between gap-2">
        {amount}
        {/* Its own box at the bottom: the small button's self-start would pull it to the left. */}
        {edit && <div className="mt-auto flex">{edit}</div>}
      </div>
    </li>
  );
}
