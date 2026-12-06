import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import { cardClass, listLinkClass, pageTitleClass } from "@/lib/ui";
import { getHelpContext } from "../context";
import { HelpSearch } from "../help-search";

// A topic (View all N on Help home): its title, then all its how-tos, each with its summary. On a phone "‹ Help" on top.
export async function generateMetadata({ params }: PageProps<"/help/[topic]">): Promise<Metadata> {
  const { topic: id } = await params;
  const topic = (await getHelpContext()).topics.find((x) => x.id === id);
  return topic ? { title: topic.title } : {};
}

export default async function HelpTopicPage({ params }: PageProps<"/help/[topic]">) {
  const { topic: id } = await params;
  const { t, base, topics, entries } = await getHelpContext();
  const topic = topics.find((x) => x.id === id);
  if (!topic) notFound();
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Link href={`${base}/help`} className="flex min-h-10 items-center gap-1.5 text-sm text-muted hover:text-ink md:hidden">
        <ChevronLeftIcon />
        {t.common.help}
      </Link>
      {/* A phone has no menu: its search is here. */}
      <div className="md:hidden">
        <HelpSearch entries={entries} base={base} t={t.help} />
      </div>
      <h1 className={pageTitleClass}>{topic.title}</h1>
      <ul className={`${cardClass} gap-0 p-2`}>
        {topic.articles.map((article) => (
          <li key={article.id}>
            <Link href={`${base}/help/${topic.id}/${article.id}`} className={`${listLinkClass} py-2.5`}>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span>{article.title}</span>
                <span className="text-sm font-normal text-muted">{article.summary}</span>
              </span>
              <span className="text-faint">
                <ChevronRightIcon />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
