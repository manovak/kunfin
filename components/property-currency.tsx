"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useAppSettings } from "@/components/app-settings";
import { currencySymbol } from "@/lib/currency";

const CurrencyContext = createContext<string | null>(null);

// Set once in a property's layout: the property's currency (lib/currency.ts), so the browser-side forms, dialogs and
// the result line show its amounts in it without every page passing it down.
export function PropertyCurrency({ currency, children }: { currency: string; children: ReactNode }) {
  return <CurrencyContext value={currency}>{children}</CurrencyContext>;
}

export function usePropertyCurrency(): string {
  const currency = useContext(CurrencyContext);
  if (!currency) throw new Error("usePropertyCurrency needs PropertyCurrency around it (properties/[id]/layout.tsx)");
  return currency;
}

// The symbol for an amount field's label: "Monthly rent (kr)".
export function useCurrencySymbol(): string {
  return currencySymbol(useAppSettings().locale, usePropertyCurrency());
}
