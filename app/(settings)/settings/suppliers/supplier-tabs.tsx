import Link from "next/link";
import type { Messages } from "@/lib/i18n/en";
import { segmentedClass, tabLinkClass } from "@/lib/ui";

// Settings → Suppliers' two tabs under the title: Your suppliers | Directory (each country's list).
export async function SupplierTabs({ t, current }: { t: Messages["manage"]["directory"]; current: "yours" | "directory" }) {
  const tabs = [
    { key: "yours", href: "/settings/suppliers" },
    { key: "directory", href: "/settings/suppliers/directory" },
  ] as const;
  return (
    <nav className={`${segmentedClass} self-start`}>
      {tabs.map(({ key, href }) => (
        <Link key={key} href={href} aria-current={key === current ? "page" : undefined} className={tabLinkClass(key === current)}>
          {t.tabs[key]}
        </Link>
      ))}
    </nav>
  );
}
