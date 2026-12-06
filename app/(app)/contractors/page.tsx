import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { ChevronLeftIcon, PlusIcon } from "@/components/icons";
import { requireMember } from "@/lib/auth";
import { emptyHowTo } from "@/lib/empty-how-to";
import { listContractors } from "@/lib/contractor-data";
import { TRADES, type Trade } from "@/lib/contractors";
import { countryOptions } from "@/lib/countries";
import { messages } from "@/lib/i18n";
import { companyPath, getOrganization } from "@/lib/organization";
import { listProperties } from "@/lib/properties";
import { canOwn } from "@/lib/roles";
import { buttonClass, pageTitleClass, textLinkClass } from "@/lib/ui";
import { ContractorDialog } from "./contractor-dialog";
import { ContractorList } from "./contractor-list";
import { phoneCountryFor, toCard } from "./contractor-view";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.contractors.title);

// Contractors (the main menu): who does the work on your properties, shared by all your companies, as cards; a search
// and the trades they have (most first) as chips. ?archived=1 shows the archived ones. Owners add and edit them.
export default async function ContractorsPage({ searchParams }: PageProps<"/contractors">) {
  const member = await requireMember();
  const t = messages(member.locale);
  const c = t.contractors;
  const archived = (await searchParams).archived === "1";
  const [all, org, properties] = await Promise.all([listContractors(), getOrganization(), listProperties()]);
  const list = all.filter((x) => (x.archived_at !== null) === archived);
  const archivedCount = all.length - all.filter((x) => x.archived_at === null).length;
  const cards = list.map((x) => toCard(x, c, member.locale, org));
  const counts = new Map<Trade, number>();
  for (const card of cards) for (const trade of card.trades) counts.set(trade, (counts.get(trade) ?? 0) + 1);
  const trades = TRADES.filter((trade) => counts.has(trade))
    .sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))
    .map((trade): [Trade, string] => [trade, c.trades[trade]]);
  const add = canOwn(member) && !archived && (
    <ContractorDialog
      t={c}
      label={
        <>
          <PlusIcon />
          {c.add}
        </>
      }
      buttonClassName={`${buttonClass} inline-flex items-center gap-2`}
      countries={countryOptions(member.locale)}
      phoneCountry={phoneCountryFor(null, properties.map((p) => p.country))}
    />
  );
  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className={pageTitleClass}>{archived ? `${c.title} · ${c.archived}` : c.title}</h1>
        <p className="text-muted">{c.description}</p>
      </header>
      <ContractorList t={c} cards={cards} trades={trades} add={add || undefined} />
      {cards.length === 0 && <EmptyState text={archived ? c.noneArchived : c.none} help={archived ? null : await emptyHowTo("contractor")} />}
      {archived ? (
        <Link href={companyPath(org, "/contractors")} className={`${textLinkClass} inline-flex items-center gap-1 self-start text-sm`}>
          <ChevronLeftIcon />
          {c.showCurrent}
        </Link>
      ) : (
        archivedCount > 0 && (
          <Link href={`${companyPath(org, "/contractors")}?archived=1`} className={`${textLinkClass} self-start text-sm`}>
            {c.archived} · {archivedCount}
          </Link>
        )
      )}
    </div>
  );
}
