import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import { plain, readWhatsNew } from "@/lib/help";
import { cardClass, disclosureClass, pageTitleClass, sectionTitleClass } from "@/lib/ui";
import { HelpBlocks, HelpLine } from "../article-body";
import { getHelpContext } from "../context";
import { HelpSearch } from "../help-search";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.help.whatsNew);

// What's new (Help's menu; wiki/<locale>/whats-new.md, lib/help.ts readWhatsNew): the newest release in full, a card
// with its version and date, a line and its points; then "Earlier releases", one card with a line per release (version
// · date, its summary in grey, one line until opened, and a chevron) that opens its points in place, without
// JavaScript. On a phone "‹ Help" on top.
export default async function WhatsNewPage() {
  const { t, member, base, entries } = await getHelpContext();
  const [latest, ...earlier] = readWhatsNew(member.locale);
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
      <h1 className={pageTitleClass}>{t.help.whatsNew}</h1>
      {/* Before the first release after 1.0.0 (wiki/<locale>/whats-new.md has no releases yet). */}
      {!latest && <EmptyState text={t.help.noReleases} />}
      {latest && (
        <section aria-labelledby={`release-${latest.id}`} className={`${cardClass} gap-3`}>
          <h2 id={`release-${latest.id}`} className={sectionTitleClass}>
            {latest.title}
          </h2>
          <p className="text-muted">
            <HelpLine text={latest.summary} base={base} />
          </p>
          <HelpBlocks blocks={latest.blocks} base={base} />
        </section>
      )}
      {earlier.length > 0 && (
        <section aria-labelledby="earlier" className={`${cardClass} gap-0`}>
          <h2 id="earlier" className={`${sectionTitleClass} pb-2`}>
            {t.help.earlier}
          </h2>
          {earlier.map((release) => (
            <details key={release.id} id={release.id} className="group border-t border-rule">
              <summary className={`${disclosureClass} justify-between gap-3 py-3`}>
                <span className="flex min-w-0 flex-col">
                  <span>{release.title}</span>
                  <span className="truncate text-sm font-normal text-muted group-open:whitespace-normal">{plain(release.summary)}</span>
                </span>
                <span aria-hidden="true" className="shrink-0 text-muted transition-transform group-open:rotate-90">
                  <ChevronRightIcon />
                </span>
              </summary>
              <div className="flex flex-col gap-3 pb-4">
                <HelpBlocks blocks={release.blocks} base={base} />
              </div>
            </details>
          ))}
        </section>
      )}
    </div>
  );
}
