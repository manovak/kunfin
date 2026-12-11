"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

// The phone tab bar's You (app/(app)/tab-bar.tsx): a button that opens your menu as a sheet from the bottom (the
// browser's popover, you-sheet in globals.css), the current tab on Settings' and Help's pages. The sheet is keyed by the
// address, so it closes once a line in it has opened another page (the tab bar stays on screen between pages).
export function YouTab({
  label,
  className,
  activeClassName,
  inactiveClassName,
  sheetClassName,
  icon,
  children,
}: {
  label: string;
  className: string;
  activeClassName: string;
  inactiveClassName: string;
  sheetClassName: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const active = pathname.startsWith("/settings") || /\/help(\/|$)/.test(pathname);
  return (
    <>
      <button type="button" popoverTarget="you-sheet" className={`${className} ${active ? activeClassName : inactiveClassName}`}>
        {icon}
        {label}
      </button>
      <div key={pathname} id="you-sheet" popover="auto" className={sheetClassName}>
        {children}
      </div>
    </>
  );
}
