import Link from "next/link";
import { CompanyTile } from "@/components/company-tile";
import { ChevronDownIcon } from "@/components/icons";
import { companyMenuButtonClass, menuItemClass } from "@/lib/ui";

export type CompanyChoice = { id: string; name: string; logo: string | null; color: string; count: number; href: string };

// The company a page is about, as a drop-down without a label (Settings → Properties): its tile and name as the
// sidebar's top left shows them (36 px), with a chevron. The list (the browser's popover, company-menu in globals.css: under the button, closed by a click outside or
// Esc) has the companies to pick from, alphabetically, each a link with its tile and count; the current one grey. The
// list is keyed by the current company, so it closes once another is picked. One per page (its id).
export function CompanyMenu({ label, current, companies }: { label: string; current: string; companies: CompanyChoice[] }) {
  const here = companies.find((c) => c.id === current) ?? companies[0];
  return (
    <>
      <button type="button" popoverTarget="company-menu" className={companyMenuButtonClass}>
        <CompanyTile name={here.name} logo={here.logo} color={here.color} className="size-9 rounded-xl text-xs" />
        <span className="min-w-0 truncate">
          <span className="sr-only">{label}: </span>
          {here.name}
        </span>
        <span aria-hidden="true" className="flex text-muted *:size-4">
          <ChevronDownIcon />
        </span>
      </button>
      <div key={here.id} id="company-menu" popover="auto" className="company-menu rounded-2xl border border-line bg-surface p-1 text-ink shadow-card">
        <nav aria-label={label} className="flex flex-col">
          {companies.map((company) => (
            <Link
              key={company.id}
              href={company.href}
              aria-current={company.id === here.id ? "page" : undefined}
              className={`${menuItemClass} gap-2.5 py-1 pl-1 ${company.id === here.id ? "bg-surface-2" : ""}`}
            >
              <CompanyTile name={company.name} logo={company.logo} color={company.color} className="size-9 rounded-xl text-xs" />
              <span className="min-w-0 flex-1 truncate">{company.name}</span>
              <span className="text-sm text-muted tabular-nums">{company.count}</span>
            </Link>
          ))}
        </nav>
      </div>
    </>
  );
}
