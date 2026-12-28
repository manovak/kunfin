"use client";

import { useEffect } from "react";

// Takes a refused change's ?error=…&at=… (and a count, n) out of the address once the page has shown it, so a reload
// doesn't show it again; the same for the Dashboard's ?backupCode=1 (signed in with a backup code).
export function ClearQuery() {
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete("error");
    url.searchParams.delete("at");
    url.searchParams.delete("n");
    url.searchParams.delete("backupCode");
    window.history.replaceState(null, "", url);
  }, []);
  return null;
}
