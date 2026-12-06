// Help's search (app/(help)/help/help-search.tsx), apart from lib/help.ts so the browser can run it: lib/help.ts reads
// the how-to files from disk. lib/help.ts helpIndex makes the entries.

export type HelpEntry = { topic: string; topicTitle: string; id: string; title: string; summary: string; text: string };

// The how-tos with every word of the query, best first: a word in the title counts most, then in the summary, then in
// the steps; equal ones keep their reading order. A word matches the start of a word ("ext" finds Extras, not "next"),
// punctuation aside. Empty query: none.
export function searchHelp(entries: HelpEntry[], query: string, fold: (text: string) => string): HelpEntry[] {
  const words = (text: string) => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const asked = words(query);
  if (asked.length === 0) return [];
  return entries
    .map((entry, at) => {
      // Each field as " word word ", so " ext" is found only where a word starts.
      const [title, summary, text] = [entry.title, entry.summary, entry.text].map((field) => ` ${words(field).join(" ")} `);
      let score = 0;
      for (const word of asked) {
        const start = ` ${word}`;
        const found = title.includes(start) ? 3 : summary.includes(start) ? 2 : text.includes(start) ? 1 : 0;
        if (!found) return null;
        score += found;
      }
      return { entry, score, at };
    })
    .filter((hit) => hit !== null)
    .sort((a, b) => b.score - a.score || a.at - b.at)
    .map((hit) => hit.entry);
}
