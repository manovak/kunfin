"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { HELP_FROM_COOKIE } from "@/lib/addresses";

// A link to Help that notes the page it was opened from, so Help's "‹ Back to …" goes back there and Send feedback
// says which page it is about (app/(help)/layout.tsx reads it). A cookie, as Help's layout can't read the address's
// query; only the path, never the query (it may hold an id the next page doesn't need). noteHelpFrom: the note alone, for
// another way into Help (the app's search).
export const noteHelpFrom = () => {
  document.cookie = `${HELP_FROM_COOKIE}=${encodeURIComponent(window.location.pathname)}; path=/; samesite=lax`;
};

export function HelpLink({ href, className, children }: { href: string; className: string; children: ReactNode }) {
  return (
    <Link href={href} onClick={noteHelpFrom} className={className}>
      {children}
    </Link>
  );
}
