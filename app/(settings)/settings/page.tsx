import Link from "next/link";
import { AboutLine } from "@/components/about-line";
import { HelpLink } from "@/components/help-link";
import { ChevronRightIcon, HelpIcon } from "@/components/icons";
import { getReach, requireMember } from "@/lib/auth";
import { messages } from "@/lib/i18n";
import { companyPath, getOrganization } from "@/lib/organization";
import { cardClass, listLinkClass, pageTitleClass, textLinkClass } from "@/lib/ui";
import { SettingsMenu } from "./menu";
import { OpenAccountOnComputer } from "./open-account";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.settings.title);

// Settings on a phone (the tab bar's Settings): its tabs as a list, each opening its page. A computer has the same menu
// on the left, so this page is mostly for phones.
export default async function SettingsPage() {
  const member = await requireMember();
  const t = messages(member.locale);
  return (
    // On a computer the menu is on the left and this page opens My account; the list is hidden there meanwhile.
    <div className="flex flex-col gap-5 md:hidden">
      <OpenAccountOnComputer />
      <h1 className={pageTitleClass}>{t.settings.title}</h1>
      <SettingsMenu t={t.settings} reach={await getReach()} admin={member.isAdmin} list />
      {/* Help & feedback: on a computer it is in the sidebar; a phone reaches it here, a row like Settings' own. */}
      <div className={`${cardClass} gap-0 p-2`}>
        <HelpLink href={companyPath(await getOrganization(), "/help")} className={listLinkClass}>
          <span className="text-brand">
            <HelpIcon />
          </span>
          <span className="flex-1">{t.common.help}</span>
          <span className="text-faint">
            <ChevronRightIcon />
          </span>
        </HelpLink>
      </div>
      {/* For everyone using a copy: no warranty (LICENSE), and backups are their own job; then the version, Help and the
          license (the sidebar has the same line, but a phone has no sidebar). */}
      <div className="flex flex-col">
        <p className="text-sm text-muted">
          {t.settings.asIs}{" "}
          <Link href="/settings/about" className={textLinkClass}>
            {t.settings.about.responsibilities}
          </Link>
        </p>
        <AboutLine t={t.common} help className="md:hidden" />
      </div>
    </div>
  );
}
