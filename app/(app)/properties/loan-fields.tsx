"use client";

import { DateField } from "@/components/date-field";
import { Field } from "@/components/form-parts";
import type { Messages } from "@/lib/i18n/en";
import type { LoanField } from "@/lib/validate";

// The loan's fields, one form part for How you got it (the wizard, the property's Edit) and Edit loan on Housing: own money, the loan and its monthly
// payment, then its start and end. id: unique per dialog on the page; symbol: the currency's (the wizard's
// follows the currency picked there); value and error: the form's (error already in words).
export function LoanFields({ id, t, symbol, value, error }: {
  id: string;
  t: Messages["property"];
  symbol: string;
  value: (name: LoanField) => string;
  error: (name: LoanField) => string | undefined;
}) {
  const money = (name: "ownFunds" | "loanAmount" | "loanPayment") => (
    <Field id={`${id}-${name}`} name={name} label={`${t.fields[name]} (${symbol})`} inputMode="decimal" defaultValue={value(name)} error={error(name)} />
  );
  const date = (name: "loanStart" | "loanEnd") => <DateField id={`${id}-${name}`} name={name} label={t.fields[name]} defaultValue={value(name)} error={error(name)} />;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        {money("ownFunds")}
        {money("loanAmount")}
        {money("loanPayment")}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {date("loanStart")}
        {date("loanEnd")}
      </div>
    </>
  );
}
