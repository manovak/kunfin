// The app's search (app/(app)/app-search.tsx), apart from its server action so the browser can run it.
// app/(app)/search-actions.ts searchIndex makes the items.

export const SEARCH_GROUPS = ["places", "tenants", "contractors", "settings", "help"] as const;
export type SearchGroup = (typeof SEARCH_GROUPS)[number];
// One thing to find: its title, a muted detail on the right (the town, the street, the trade, the how-to's topic), where it opens,
// and more words it is found by (a street's postal code, a contractor's contacts, a how-to's summary).
export type SearchItem = { group: SearchGroup; title: string; detail: string; href: string; find: string };

// The items with every word of the query, by group (SEARCH_GROUPS' order), best first in each and at most `each` of
// them: a word in the title counts more than one in the detail or the other words; equal ones keep their order. As
// Help's search, a word matches the start of a word ("ext" finds Extras, not "next"), case, accents and punctuation
// aside. Empty query: none.
export function searchApp(items: SearchItem[], query: string, fold: (text: string) => string, each = 5): { group: SearchGroup; items: SearchItem[] }[] {
  const words = (text: string) => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const asked = words(query);
  if (asked.length === 0) return [];
  const hits = items
    .map((item, at) => {
      // Each as " word word ", so " ext" is found only where a word starts.
      const [title, rest] = [item.title, `${item.detail} ${item.find}`].map((field) => ` ${words(field).join(" ")} `);
      let score = 0;
      for (const word of asked) {
        const start = ` ${word}`;
        const found = title.includes(start) ? 2 : rest.includes(start) ? 1 : 0;
        if (!found) return null;
        score += found;
      }
      return { item, score, at };
    })
    .filter((hit) => hit !== null)
    .sort((a, b) => b.score - a.score || a.at - b.at);
  return SEARCH_GROUPS.map((group) => ({ group, items: hits.filter((hit) => hit.item.group === group).slice(0, each).map((hit) => hit.item) })).filter(
    (found) => found.items.length > 0,
  );
}
