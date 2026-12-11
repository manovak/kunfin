import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { TabBar } from "@/app/(app)/tab-bar";
import { AboutLine } from "@/components/about-line";
import { ChevronLeftIcon } from "@/components/icons";
import { APP_NAME } from "@/lib/about";
import { getReach, requireMember } from "@/lib/auth";
import { messages } from "@/lib/i18n";
import { companyPath, getOrganization } from "@/lib/organization";
import { sectionTitleClass, skipLinkClass } from "@/lib/ui";
import { SettingsMenu } from "./settings/menu";

// The same browser tab title as the rest of the app.
export { generateMetadata } from "@/app/(app)/layout";

// Settings takes the sidebar's place on a computer: "‹ Back to <company>", then its own menu (YOU, then APP). A phone
// keeps the tab bar; the Settings page lists the tabs there. Settings has one address for every company (/settings/…); "‹ Back to" is the company you came from (lib/organization.ts).
export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const member = await requireMember();
  const t = messages(member.locale);
  const organization = await getOrganization();
  if (organization.missing) notFound();
  const { name } = organization;
  const base = companyPath(organization);
  return (
    <div className="flex flex-1">
      {/* First on the page, seen only when tabbed to: past the menus to the page itself (WCAG 2.2, 2.4.1). */}
      <a href="#main" className={skipLinkClass}>
        {t.common.skipToContent}
      </a>
      <nav aria-label={t.settings.title} className="hidden w-60 min-w-0 shrink-0 flex-col gap-5 py-6 pl-4 md:sticky md:flex md:below-bar">
        <Link href={base} className="flex min-h-10 min-w-0 items-center gap-1.5 px-3.5 text-sm text-muted hover:text-ink">
          <ChevronLeftIcon />
          <span className="truncate">{t.settings.back.replace("{name}", name || APP_NAME)}</span>
        </Link>
        <p className={`${sectionTitleClass} px-3.5`}>{t.settings.title}</p>
        {/* -mx-2/px-2 and -mb-2/pb-2 keep room in the scroll area for the current tab's shadow, as in the sidebar. */}
        <div className="-mx-2 -mb-2 flex min-h-0 flex-col gap-4 overflow-y-auto px-2 pb-2">
          <SettingsMenu t={t.settings} reach={await getReach()} admin={member.isAdmin} />
        </div>
        <AboutLine t={t.common} className="mt-auto px-3.5" />
      </nav>

      <main id="main" tabIndex={-1} className="min-w-0 flex-1 px-4 outline-none pt-5 pb-28 md:px-8 md:pt-7 md:pb-10">
        <div className="mx-auto max-w-page">{children}</div>
      </main>

      <TabBar t={t} base={base} member={member} />
    </div>
  );
}
