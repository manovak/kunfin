"use server";

import { settingsSections } from "@/app/(settings)/settings/menu";
import { getReach, requireMember } from "@/lib/auth";
import type { SearchItem } from "@/lib/app-search";
import { listContractors } from "@/lib/contractor-data";
import { helpIndex, readHelp } from "@/lib/help";
import { messages } from "@/lib/i18n";
import { todayIso } from "@/lib/i18n/locale";
import { companyPath, getOrganization } from "@/lib/organization";
import { listExtras, listProperties, listPropertyUses } from "@/lib/properties";
import { longTermAhead, propertyUseOn, shortTermAhead, tabsFor } from "@/lib/uses";
import { isMainType } from "@/lib/wizard";
import { toCard } from "./contractors/contractor-view";
import { tenantCards } from "./tenants/tenant-view";

// What the app's search finds (app-search.tsx; fetched each time its window opens), in your language, for the company
// you are in: its properties (not archived; each opens on Overview), their other tabs as the tab row shows them ("Bills ·
// Ilica 5") and their extras (on Extras); the tenants of leases running today (on Lease & rent, their street beside
// them); the contractors (not archived); the Settings tabs you see; the how-tos.
export async function searchIndex(): Promise<SearchItem[]> {
  const member = await requireMember();
  const t = messages(member.locale);
  const organization = await getOrganization();
  const base = companyPath(organization);
  const today = todayIso();
  const [all, extras, uses, contractors, reach, tenants] = await Promise.all([
    listProperties(),
    listExtras(organization.id),
    listPropertyUses(),
    listContractors(),
    getReach(),
    tenantCards(member.locale, t.tenants),
  ]);
  const properties = all.filter((p) => !p.archived_at);

  const places = properties.flatMap((p): SearchItem[] => {
    const history = uses.get(p.id) ?? [];
    const use = propertyUseOn(history, today);
    const href = `/properties/${p.id}`;
    const at = (title: string, path = "", find = ""): SearchItem => ({ group: "places", title, detail: p.city, href: `${href}${path}`, find });
    const tabs = tabsFor(use, longTermAhead(history, today) !== null, shortTermAhead(history, today) !== null, isMainType(p.type ?? "")).flatMap(({ tabs }) => tabs);
    return [
      at(p.street, "", [p.postal_code, p.name].filter(Boolean).join(" ")),
      ...tabs.map((key) => at(`${key === "bills" && use !== "long_term" ? t.property.tabs.billsUtilities : t.property.tabs[key]} · ${p.street}`, `/${key}`)),
      ...extras
        .filter((extra) => extra.main_property_id === p.id && !extra.archived_at)
        .map((extra) => at(`${extra.name || extra.street} · ${p.street}`, "/extras")),
    ];
  });

  const living = tenants.map((c): SearchItem => ({ group: "tenants", title: c.name, detail: c.street, href: c.href, find: c.find }));

  const people = contractors
    .filter((c) => c.archived_at === null)
    .map((c): SearchItem => {
      const card = toCard(c, t.contractors, member.locale, organization);
      return { group: "contractors", title: card.name, detail: card.tradeNames[0] ?? "", href: card.href, find: card.find };
    });

  const settings = settingsSections(reach, member.isAdmin).map(
    (key): SearchItem => ({ group: "settings", title: t.settings.sections[key], detail: t.common.settings, href: `${base}/settings/${key}`, find: "" }),
  );

  const howTos = helpIndex(readHelp(member.locale)).map(
    (entry): SearchItem => ({ group: "help", title: entry.title, detail: entry.topicTitle, href: `${base}/help/${entry.topic}/${entry.id}`, find: entry.summary }),
  );

  return [...places, ...living, ...people, ...settings, ...howTos];
}
