"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

// A menu link that marks the current page. It also matches its sub-pages, unless exact (and "/" is always exact), and
// the pages under also (a company's Properties tab on a property's pages).
export function NavLink({
  href,
  exact = false,
  also,
  className,
  activeClassName,
  inactiveClassName,
  children,
}: {
  href: string;
  exact?: boolean;
  also?: string;
  className: string;
  activeClassName: string;
  inactiveClassName: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const active =
    (exact || href === "/" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`)) || (also !== undefined && (pathname === also || pathname.startsWith(`${also}/`)));
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`${className} ${active ? activeClassName : inactiveClassName}`}
    >
      {children}
    </Link>
  );
}
