"use client";

import { useState, useTransition } from "react";
import { EyeIcon } from "@/components/icons";
import { chipButtonClass } from "@/lib/ui";
import { revealOib } from "./actions";

// An OIB shown as its last four digits. Show asks the server for the whole number (any member may see it);
// Hide masks it again. The page itself never holds the whole number.
export function OibField({ tenantId, lastFour, labels }: { tenantId: string; lastFour: string; labels: { show: string; hide: string; showFor: string } }) {
  const [oib, setOib] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const toggle = () => {
    if (oib) return setOib(null);
    startTransition(async () => setOib(await revealOib(tenantId)));
  };
  return (
    <>
      <span className="tabular-nums tracking-wider">{oib ?? `•••••••${lastFour}`}</span>
      <button type="button" onClick={toggle} disabled={pending} aria-label={oib ? labels.hide : labels.showFor} className={`${chipButtonClass} disabled:opacity-60`}>
        {!oib && (
          <span aria-hidden="true" className="*:size-4">
            <EyeIcon />
          </span>
        )}
        {oib ? labels.hide : labels.show}
      </button>
    </>
  );
}
