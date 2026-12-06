import Link from "next/link";
import type { ReactNode } from "react";
import { BanknoteIcon, BellIcon, BuildingIcon, CalendarIcon, ChevronLeftIcon, ChevronRightIcon, DatabaseIcon, FileIcon, HomeIcon, InfoIcon, KeyIcon, UsersIcon } from "@/components/icons";
import { readWhatsNew, type HelpTopicId } from "@/lib/help";
import { buttonClass, calloutCardClass, cardClass, compactLinkClass, cardHeaderClass, iconTileClass, listLinkClass, pageTitleClass, secondaryButtonClass, sectionTitleClass, tagClass, textLinkClass } from "@/lib/ui";
import { HelpLine } from "./article-body";
import { getHelpContext } from "./context";
import { FeedbackButton } from "./feedback-dialog";
import { HelpSearch } from "./help-search";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.common.help);

// Each topic's icon on its card.
const ICONS: Record<HelpTopicId, ReactNode> = {
  "getting-started": <InfoIcon />,
  properties: <BuildingIcon />,
  leases: <KeyIcon />,
  homes: <HomeIcon />,
  money: <BanknoteIcon />,
  reminders: <BellIcon />,
  "short-term": <CalendarIcon />,
  documents: <FileIcon />,
  people: <UsersIcon />,
  settings: <DatabaseIcon />,
};

// Help home (the canvas's "A · Help home", 29.11.2026): "How can we help?" and the big search (help-search.tsx), then a card per topic (its icon, its first
// three how-tos and View all N), then Send feedback's card (an email to kunfin's maker, from the mail app) beside What's new (the latest release:
// its version and date, its first three points and All changes). On a phone, "‹ Back to …" on top
// (there is no menu there) and the topics as one list.
export default async function HelpHome() {
  const { t, member, base, topics, entries, back, feedback } = await getHelpContext();
  const latest = readWhatsNew(member.locale)[0];
  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <Link href={back.href} className="flex min-h-10 items-center gap-1.5 text-sm text-muted hover:text-ink md:hidden">
        <ChevronLeftIcon />
        <span className="truncate">{back.label}</span>
      </Link>
      <div className="flex flex-col gap-4">
        <h1 className={pageTitleClass}>{t.help.heading}</h1>
        <HelpSearch entries={entries} base={base} t={t.help} big />
      </div>

      <nav aria-label={t.help.topics} className={`${cardClass} gap-0 p-2 md:hidden`}>
        {topics.map((topic) => (
          <Link key={topic.id} href={`${base}/help/${topic.id}`} className={listLinkClass}>
            <span className="text-brand">{ICONS[topic.id]}</span>
            <span className="flex-1">{topic.title}</span>
            <span className="text-sm text-muted tabular-nums">{topic.articles.length}</span>
            <span className="text-faint">
              <ChevronRightIcon />
            </span>
          </Link>
        ))}
      </nav>

      <div className="hidden gap-4 md:grid md:grid-cols-2 xl:grid-cols-3">
        {topics.map((topic) => (
          <section key={topic.id} aria-labelledby={`topic-${topic.id}`} className={`${cardClass} gap-3`}>
            <div className="flex items-center gap-3">
              <span className={iconTileClass}>{ICONS[topic.id]}</span>
              <h2 id={`topic-${topic.id}`} className={sectionTitleClass}>
                {topic.title}
              </h2>
            </div>
            <ul className="-mx-3 flex flex-col">
              {topic.articles.slice(0, 3).map((article) => (
                <li key={article.id}>
                  <Link href={`${base}/help/${topic.id}/${article.id}`} className={compactLinkClass}>
                    <span className="flex-1">{article.title}</span>
                    <span className="text-faint">
                      <ChevronRightIcon />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <Link href={`${base}/help/${topic.id}`} className={`${textLinkClass} mt-auto self-start text-sm`}>
              {t.help.viewAll.replace("{n}", String(topic.articles.length))}
            </Link>
          </section>
        ))}
      </div>

      <div className="grid items-start gap-4 md:grid-cols-2">
        {feedback && (
          <section aria-labelledby="feedback-card" className={calloutCardClass}>
            <div className="flex flex-col gap-1">
              <h2 id="feedback-card" className={sectionTitleClass}>
                {t.feedback.cardTitle}
              </h2>
              <p>{t.feedback.cardText}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <FeedbackButton label={t.feedback.reportProblem} buttonClassName={buttonClass} kind="problem" t={t.feedback} page={feedback.page} sentWith={feedback.sentWith} />
              <FeedbackButton label={t.feedback.suggestIdea} buttonClassName={secondaryButtonClass} kind="idea" t={t.feedback} page={feedback.page} sentWith={feedback.sentWith} />
            </div>
          </section>
        )}
        {latest && (
          <section aria-labelledby="whats-new" className={`${cardClass} gap-3`}>
            <div className={`${cardHeaderClass} flex-wrap`}>
              <h2 id="whats-new" className={sectionTitleClass}>
                {t.help.whatsNew}
              </h2>
              <span className={tagClass}>{latest.title}</span>
            </div>
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm">
              {latest.blocks.flatMap((b) => (b.kind === "ul" ? b.items : [])).slice(0, 3).map((item) => (
                <li key={item}>
                  <HelpLine text={item} base={base} />
                </li>
              ))}
            </ul>
            <Link href={`${base}/help/whats-new`} className={`${textLinkClass} mt-auto self-start text-sm`}>
              {t.help.allChanges}
            </Link>
          </section>
        )}
      </div>
    </div>
  );
}
