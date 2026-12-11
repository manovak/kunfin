"use client";

import Link from "next/link";
import { useState } from "react";
import { CalendarIcon, KeyIcon, MailIcon, PhoneIcon, PinIcon } from "@/components/icons";
import { SearchField } from "@/components/search-field";
import { nameMatches } from "@/lib/companies";
import type { Messages } from "@/lib/i18n/en";
import { cardClass, iconLineClass, lineIconClass, smallButtonClass } from "@/lib/ui";

// A tenant's card as the list shows it (made on the server): the address with its country, the phone grouped with its
// tel: link, the email, when the lease ends and since when they live there. find: the words the search looks in.
export type TenantCard = {
  id: string;
  href: string;
  name: string;
  place: string;
  phone: { href: string; label: string } | null;
  email: string | null;
  lease: string;
  since: string;
  find: string;
};

// The list: a search (a name or an address), then the cards, as Contractors' (docs/ui.md, Tenants).
export function TenantList({ t, cards }: { t: Messages["tenants"]; cards: TenantCard[] }) {
  const [query, setQuery] = useState("");
  const shown = cards.filter((c) => nameMatches(c.find, query));
  return (
    <div className="flex flex-col gap-5">
      <SearchField label={t.search} value={query} onChange={(event) => setQuery(event.target.value)} className="min-w-0 md:max-w-md" />
      {shown.length === 0 && <p className="text-sm text-muted">{t.noMatch.replace("{query}", query.trim())}</p>}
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

// One tenant: the name and the address (pin); a hairline; phone and email (links: tap to call or write), the lease's
// end and since when they live there, each with its icon; Open (the property's Lease & rent).
function Card({ t, card }: { t: Messages["tenants"]; card: TenantCard }) {
  return (
    <article className={`${cardClass} w-full`}>
      <div className="flex flex-col gap-1.5">
        <h2 className="font-semibold break-words">{card.name}</h2>
        <span className={`${iconLineClass} text-xs text-muted`}>
          <span className={lineIconClass}>
            <PinIcon />
          </span>
          <span className="truncate">{card.place}</span>
        </span>
      </div>
      <div className="flex flex-col gap-1.5 border-t border-rule pt-4 text-sm">
        {card.phone && (
          <span className={iconLineClass}>
            <span className={lineIconClass}>
              <PhoneIcon />
            </span>
            <a href={card.phone.href} className="tabular-nums hover:text-brand">
              {card.phone.label}
            </a>
          </span>
        )}
        {card.email && (
          <span className={iconLineClass}>
            <span className={lineIconClass}>
              <MailIcon />
            </span>
            <a href={`mailto:${card.email}`} className="truncate hover:text-brand">
              {card.email}
            </a>
          </span>
        )}
        <span className={iconLineClass}>
          {/* 16 px, as the pin, phone and mail icons. */}
          <span className={`${lineIconClass} *:size-4`}>
            <CalendarIcon />
          </span>
          {card.lease}
        </span>
        <span className={iconLineClass}>
          <span className={`${lineIconClass} *:size-4`}>
            <KeyIcon />
          </span>
          {card.since}
        </span>
      </div>
      <div className="mt-auto flex justify-end">
        <Link href={card.href} aria-label={t.openLabel.replace("{name}", card.name)} className={smallButtonClass}>
          {t.open}
        </Link>
      </div>
    </article>
  );
}
