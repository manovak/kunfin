import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeftIcon } from "@/components/icons";
import { inOrder, minutesOf } from "@/lib/help";
import { plural } from "@/lib/i18n/locale";
import { capsLabelClass, compactLinkClass, pageTitleClass, pagerLinkClass, secondaryButtonClass, tagClass, textLinkClass } from "@/lib/ui";
import { HelpBlocks, HelpLine } from "../../article-body";
import { getHelpContext } from "../../context";
import { FeedbackButton } from "../../feedback-dialog";
import { HelpSearch } from "../../help-search";

// A how-to (the canvas's "A · How-to article", 29.11.2026): Help › its topic, its title and summary, about how long it
// takes, then its steps, points and note (article-body.tsx); "Something missing or wrong here?" with Send feedback
// (its title filled in); Previous and Next across all how-tos; and on a wide screen the topic's other how-tos (Related).
export async function generateMetadata({ params }: PageProps<"/help/[topic]/[article]">): Promise<Metadata> {
  const { topic: topicId, article: articleId } = await params;
  const found = inOrder((await getHelpContext()).topics).find(({ topic, article }) => topic.id === topicId && article.id === articleId);
  return found ? { title: found.article.title } : {};
}

export default async function HelpArticlePage({ params }: PageProps<"/help/[topic]/[article]">) {
  const { topic: topicId, article: articleId } = await params;
  const { t, member, base, topics, entries, feedback } = await getHelpContext();
  const all = inOrder(topics);
  const at = all.findIndex(({ topic, article }) => topic.id === topicId && article.id === articleId);
  if (at === -1) notFound();
  const { topic, article } = all[at];
  const previous = all[at - 1];
  const next = all[at + 1];
  const related = topic.articles.filter((a) => a.id !== article.id).slice(0, 4);
  const href = (x: { topic: { id: string }; article: { id: string } }) => `${base}/help/${x.topic.id}/${x.article.id}`;
  return (
    <div className="grid max-w-6xl items-start gap-x-10 gap-y-6 xl:grid-cols-4">
      <article className="flex max-w-3xl min-w-0 flex-col gap-5 xl:col-span-3">
        <Link href={`${base}/help/${topic.id}`} className="flex min-h-10 items-center gap-1.5 text-sm text-muted hover:text-ink md:hidden">
          <ChevronLeftIcon />
          {topic.title}
        </Link>
        {/* A phone has no menu: its search is here. */}
        <div className="md:hidden">
          <HelpSearch entries={entries} base={base} t={t.help} />
        </div>
        <p className="hidden text-sm text-muted md:block">
          <Link href={`${base}/help`} className={textLinkClass}>
            {t.common.help}
          </Link>
          {" › "}
          <Link href={`${base}/help/${topic.id}`} className={textLinkClass}>
            {topic.title}
          </Link>
        </p>
        <header className="flex flex-col gap-2">
          <h1 className={pageTitleClass}>{article.title}</h1>
          <p className="text-lg text-muted">
            <HelpLine text={article.summary} base={base} />
          </p>
          <span className={`${tagClass} self-start`}>{plural(member.locale, minutesOf(article), t.help.minutes)}</span>
        </header>
        <HelpBlocks blocks={article.blocks} base={base} />
        {feedback && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
            <span className="font-medium">{t.help.missing}</span>
            <FeedbackButton
              label={t.feedback.title}
              buttonClassName={secondaryButtonClass}
              kind="problem"
              t={t.feedback}
              page={`/help/${topic.id}/${article.id}`}
              sentWith={[t.help.missingTitle.replace("{title}", article.title), ...feedback.about]}
              title={t.help.missingTitle.replace("{title}", article.title)}
            />
          </div>
        )}
        <nav aria-label={`${t.help.previous} / ${t.help.next}`} className="flex flex-wrap gap-3">
          {previous && (
            <Link href={href(previous)} className={pagerLinkClass}>
              <span className="text-xs text-muted">‹ {t.help.previous}</span>
              <span className="font-semibold">{previous.article.title}</span>
            </Link>
          )}
          {next && (
            <Link href={href(next)} className={`${pagerLinkClass} text-right`}>
              <span className="text-xs text-muted">{t.help.next} ›</span>
              <span className="font-semibold">{next.article.title}</span>
            </Link>
          )}
        </nav>
      </article>
      {related.length > 0 && (
        <aside aria-labelledby="related" className="hidden min-w-0 flex-col gap-2 pt-16 xl:flex">
          <h2 id="related" className={`${capsLabelClass} px-3`}>
            {t.help.related}
          </h2>
          {related.map((a) => (
            <Link key={a.id} href={`${base}/help/${topic.id}/${a.id}`} className={compactLinkClass}>
              {a.title}
            </Link>
          ))}
        </aside>
      )}
    </div>
  );
}
