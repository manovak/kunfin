"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Messages } from "@/lib/i18n/en";
import { setTimeZone, type Locale } from "@/lib/i18n/locale";

type Settings = { locale: Locale; common: Messages["common"]; demo: boolean }; // demo: lib/demo.ts
const AppContext = createContext<Settings | null>(null);

// Set once in the root layout: the viewer's language and the shared texts that browser-side components need (date
// fields; the error, not-found and loading pages), so no page has to pass them down. timeZone: the app's, set before
// anything inside renders, so todayIso() in the browser agrees with the server.
export function AppSettings({ children, timeZone, ...settings }: Settings & { timeZone: string; children: ReactNode }) {
  setTimeZone(timeZone);
  return <AppContext value={settings}>{children}</AppContext>;
}

export function useAppSettings(): Settings {
  const settings = useContext(AppContext);
  if (!settings) throw new Error("useAppSettings needs AppSettings around it (app/layout.tsx)");
  return settings;
}
