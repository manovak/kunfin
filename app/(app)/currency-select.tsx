"use client";

import { useOptimistic, useTransition } from "react";
import { SelectBox } from "@/components/form-parts";
import { pillSelectClass } from "@/lib/ui";
import { setDisplayCurrency } from "@/app/(settings)/settings/account/actions";

// "Show amounts in" on the Dashboard: picking a currency saves it as the member's own (settings/actions.ts) and the
// Dashboard comes back in it. It shows the pick at once, and goes back to the saved one if saving fails. Codes only,
// so the pill stays small.
export function CurrencySelect({ label, currencies, picked }: { label: string; currencies: string[]; picked: string }) {
  const [shown, show] = useOptimistic(picked);
  const [, startSaving] = useTransition();
  return (
    <label className={pillSelectClass}>
      {label}
      <SelectBox
        className="rounded-full"
        value={shown}
        onChange={(event) => {
          const currency = event.target.value;
          startSaving(async () => {
            show(currency);
            await setDisplayCurrency(currency);
          });
        }}
      >
        {currencies.map((code) => (
          <option key={code}>{code}</option>
        ))}
      </SelectBox>
    </label>
  );
}
