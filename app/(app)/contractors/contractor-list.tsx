"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { GlobeIcon, MailIcon, PhoneIcon, PinIcon } from "@/components/icons";
import { SearchField } from "@/components/search-field";
import { nameMatches } from "@/lib/companies";
import type { Trade } from "@/lib/contractors";
import type { Messages } from "@/lib/i18n/en";
import { cardClass, filterChipClass, iconLineClass, lineIconClass, smallButtonClass, tagClass, textLinkClass } from "@/lib/ui";

// A contractor's card as the list shows it (made on the server): its trades (keys and names), website, address on
// one line, and its main contact with the phone grouped and its tel: link. find: the words the search looks in.
export type ContractorCard = {
  id: string;
  href: string;
  name: string;
  trades: Trade[];
  tradeNames: string[];
  website: { href: string; label: string } | null;
  address: string;
  contact: { name: string; phone: { href: string; label: string } | null; email: string | null } | null;
  find: string;
};

// The list: a search (a name, a person or a town) and the trades the contractors have as filter chips, then the
// cards. add: + Add contractor (owners).
export function ContractorList({ t, cards, trades, add }: { t: Messages["contractors"]; cards: ContractorCard[]; trades: [Trade, string][]; add?: ReactNode }) {
  const [query, setQuery] = useState("");
  const [trade, setTrade] = useState<Trade | null>(null);
  const shown = cards.filter((c) => (!trade || c.trades.includes(trade)) && nameMatches(c.find, query));
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <SearchField label={t.search} value={query} onChange={(event) => setQuery(event.target.value)} className="min-w-0 flex-1 basis-56" />
          {add}
        </div>
        {trades.length > 1 && (
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 md:flex-wrap md:overflow-visible">
            <button type="button" aria-pressed={trade === null} onClick={() => setTrade(null)} className={filterChipClass(trade === null)}>
              {t.all} · {cards.length}
            </button>
            {trades.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={trade === key} onClick={() => setTrade(trade === key ? null : key)} className={filterChipClass(trade === key)}>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      {cards.length > 0 && shown.length === 0 && <p className="text-sm text-muted">{t.noMatch.replace("{query}", query.trim())}</p>}
      <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {shown.map((card) => (
          <li key={card.id} className="flex">
            <Card t={t} card={card} />
          </li>
        ))}
      </ul>
    </div>
  );
}

// One contractor: the name and its first trade (+N for the others), website and address with their icons; a hairline;
// the main contact's name, phone and email (links: tap to call or write); Open.
function Card({ t, card }: { t: Messages["contractors"]; card: ContractorCard }) {
  return (
    <article className={`${cardClass} w-full`}>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-semibold break-words">{card.name}</h2>
          {card.tradeNames.length > 0 && (
            <span className="flex shrink-0 gap-1.5">
              <span className={tagClass}>{card.tradeNames[0]}</span>
              {card.tradeNames.length > 1 && (
                <span className={tagClass} title={card.tradeNames.slice(1).join(", ")}>
                  +{card.tradeNames.length - 1}
                </span>
              )}
            </span>
          )}
        </div>
        {card.website && (
          <span className={`${iconLineClass} text-xs`}>
            <span className={lineIconClass}>
              <GlobeIcon />
            </span>
            <a href={card.website.href} target="_blank" rel="noopener noreferrer" className={`${textLinkClass} truncate`}>
              {card.website.label} ↗
            </a>
          </span>
        )}
        {card.address && (
          <span className={`${iconLineClass} text-xs text-muted`}>
            <span className={lineIconClass}>
              <PinIcon />
            </span>
            <span className="truncate">{card.address}</span>
          </span>
        )}
      </div>
      {card.contact && <ContactLines contact={card.contact} />}
      <div className="mt-auto flex justify-end">
        <Link href={card.href} aria-label={t.openLabel.replace("{name}", card.name)} className={smallButtonClass}>
          {t.open}
        </Link>
      </div>
    </article>
  );
}

// A contact's name, phone and email, each phone and email with its icon and as a link; under a hairline.
export function ContactLines({ contact, role, tag }: { contact: ContractorCard["contact"] & {}; role?: string | null; tag?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 border-t border-rule pt-4 text-sm">
      <span className="flex flex-wrap items-center gap-2">
        <span className="font-semibold break-words">{contact.name}</span>
        {tag}
      </span>
      {role && <span className="-mt-1 text-xs text-muted">{role}</span>}
      {contact.phone && (
        <span className={iconLineClass}>
          <span className={lineIconClass}>
            <PhoneIcon />
          </span>
          <a href={contact.phone.href} className="tabular-nums hover:text-brand">
            {contact.phone.label}
          </a>
        </span>
      )}
      {contact.email && (
        <span className={iconLineClass}>
          <span className={lineIconClass}>
            <MailIcon />
          </span>
          <a href={`mailto:${contact.email}`} className="truncate hover:text-brand">
            {contact.email}
          </a>
        </span>
      )}
    </div>
  );
}
