"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Settings' list is for a phone; a computer has the same menu on the left, so /settings opens My account there. The
// width is the browser's to know (md, 48rem, as the menu's own breakpoint).
export function OpenAccountOnComputer() {
  const router = useRouter();
  useEffect(() => {
    if (window.matchMedia("(min-width: 48rem)").matches) router.replace("/settings/account");
  }, [router]);
  return null;
}
