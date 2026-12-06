"use client";

import { Fragment, useState, type ReactNode } from "react";
import { ExtraNone, usePickedExtra } from "@/components/extra-parts";
import { forShown } from "@/lib/extras";
import { capsLabelClass, secondaryButtonClass } from "@/lib/ui";

// A long list, newest first, a few rows at a time (step): "Show more (N)" under them while N are left. A small year
// label where the list moves into an older year, and above the first row when that isn't this year's. rows: each
// one's year and its <li> (made on the server); extra: the extra it is marked with, for the chips over it (ExtraFilter).
export function YearRows({ rows: all, step, more, thisYear }: { rows: { key: string; year: string; extra?: string | null; node: ReactNode }[]; step: number; more: string; thisYear: string }) {
  const picked = usePickedExtra();
  const rows = all.filter((row) => forShown(picked, row.extra));
  const [shown, setShown] = useState(step);
  const visible = rows.slice(0, shown);
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {visible.map((row, index) => (
          <Fragment key={row.key}>
            {row.year !== (index === 0 ? thisYear : visible[index - 1].year) && <li className={`${capsLabelClass} px-1 pt-2 tabular-nums`}>{row.year}</li>}
            {row.node}
          </Fragment>
        ))}
      </ul>
      <ExtraNone extras={all.map((row) => row.extra ?? null)} />
      {rows.length > shown && (
        <button type="button" onClick={() => setShown(shown + step)} className={`${secondaryButtonClass} self-center`}>
          {more.replace("{n}", String(rows.length - shown))}
        </button>
      )}
    </div>
  );
}
