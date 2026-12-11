import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { NavLink } from "@/app/(app)/nav-link";
import { TabBar } from "@/app/(app)/tab-bar";
import { AboutLine } from "@/components/about-line";
import { ChevronLeftIcon, HomeIcon, MessageIcon, SparkIcon } from "@/components/icons";
import { companyPath, requestPath } from "@/lib/organization";
import { sectionTitleClass, sideActiveClass, sideIdleClass, sideLinkClass, skipLinkClass } from "@/lib/ui";
import { getHelpContext } from "./help/context";
import { FeedbackButton } from "./help/feedback-dialog";
import { HelpSearch } from "./help/help-search";
import { HelpTopics } from "./help/help-topics";

// The same browser tab title as the rest of the app.
export { generateMetadata } from "@/app/(app)/layout";

// Help takes the sidebar's place on a computer, as Settings does (docs/ui.md, Help): "‹ Back to" the page it was opened
// from, "Help & feedback", its search ("/" jumps to it), Help home, What's new and Send feedback (an email to kunfin's maker, from the mail app), then the topics, each folding with its
// how-tos, and the version line. A phone keeps the tab bar; each page has its own way back there. Help is a company's
// page (/c/<slug>/help/…), like the Dashboard.
export default async function HelpLayout({ children }: { children: ReactNode }) {
  const { member, t, organization, base, topics, entries, back, feedback } = await getHelpContext();
  if (organization.missing) notFound();
  if (!organization.named && organization.slug) redirect(companyPath(organization, await requestPath()));
  return (
    <div className="flex flex-1">
      {/* First on the page, seen only when tabbed to: past the menus to the page itself (WCAG 2.2, 2.4.1). */}
      <a href="#main" className={skipLinkClass}>
        {t.common.skipToContent}
      </a>
      <nav aria-label={t.help.menu} className="hidden w-60 min-w-0 shrink-0 flex-col gap-5 py-6 pl-4 md:sticky md:flex md:below-bar">
        <Link href={back.href} className="flex min-h-10 min-w-0 items-center gap-1.5 px-3.5 text-sm text-muted hover:text-ink">
          <ChevronLeftIcon />
          <span className="truncate">{back.label}</span>
        </Link>
        <p className={`${sectionTitleClass} px-3.5`}>{t.common.help}</p>
        <HelpSearch entries={entries} base={base} t={t.help} shortcut />
        {/* -mx-2/px-2 and -mb-2/pb-2 keep room in the scroll area for the current link's shadow, as in the sidebar. */}
        <div className="-mx-2 -mb-2 flex min-h-0 flex-col gap-4 overflow-y-auto px-2 pb-2">
          <div className="flex flex-col gap-1">
            <NavLink href={`${base}/help`} exact className={sideLinkClass} activeClassName={sideActiveClass} inactiveClassName={sideIdleClass}>
              <HomeIcon />
              {t.help.home}
            </NavLink>
            <NavLink href={`${base}/help/whats-new`} className={sideLinkClass} activeClassName={sideActiveClass} inactiveClassName={sideIdleClass}>
              <SparkIcon />
              {t.help.whatsNew}
            </NavLink>
            {feedback && (
              <FeedbackButton
                label={
                  <>
                    <MessageIcon />
                    {t.feedback.title}
                  </>
                }
                buttonClassName={`${sideLinkClass} ${sideIdleClass} w-full text-left`}
                kind="problem"
                t={t.feedback}
                page={feedback.page}
                sentWith={feedback.sentWith}
              />
            )}
          </div>
          <HelpTopics base={base} topics={topics.map((topic) => ({ id: topic.id, title: topic.title, articles: topic.articles.map(({ id, title }) => ({ id, title })) }))} />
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
