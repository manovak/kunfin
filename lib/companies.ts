// Picking a company (components/company-picker.tsx): the choices with the ones already used on this property first,
// filtered as you type; and the rule that a company's name is used once, upper and lower case alike (Settings → Suppliers too).
import type { Messages } from "./i18n/en.ts";
import type { CatalogKind, PickList } from "./supplier-directory.ts";

export type CompanyCategory = "bills" | "maintenance";
export type CompanyChoice = { id: string; name: string; used: boolean };
// What the company form says (Settings → Suppliers', also over a picker) and, for a picker, its own texts.
export type CompanyFormTexts = Pick<Messages["manage"], "fields" | "categories" | "errors" | "save" | "cancel" | "saveFailed" | "exists" | "selectExisting">;
export type CompanyTexts = CompanyFormTexts & Pick<Messages["manage"], "addCompany" | "picker">;
// A picker's companies (one group, plus the one already picked), its group, whether the viewer may add one (owners)
// and its texts; made on the server (lib/costs.ts companyPick). list: the property's country's supplier list, for a
// bill's picker that may add (null otherwise); kind: what the bill is when its form has no Kind (insurance).
export type CompanyPick = {
  choices: CompanyChoice[];
  category: CompanyCategory;
  canAdd: boolean;
  t: CompanyTexts;
  list: PickList | null;
  kind: CatalogKind | null;
};

// One group's companies ("bills" for costs, insurers and utilities; "maintenance" for who did the work) plus the one
// already picked, so a company moved to the other group stays selected where it was used. Those already used on this
// property come first; each part keeps the given order (by name).
export function companyChoices(companies: { id: string; name: string; category: string; archived_at?: string | null }[], category: string, used: Set<string>, picked: string | null = null): CompanyChoice[] {
  const shown = companies.filter((c) => (c.category === category && !c.archived_at) || c.id === picked).map((c) => ({ id: c.id, name: c.name, used: used.has(c.id) }));
  return [...shown.filter((c) => c.used), ...shown.filter((c) => !c.used)];
}

// Text as compared when searching: lower case, without accents, so "cistoca" finds "Čistoća" and "d" finds "đ".
export const fold = (text: string) => text.toLocaleLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");

// Whether a name holds every word typed (accents and case aside): the pickers, and the lists in Settings.
export function nameMatches(name: string, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return words.every((word) => fold(name).includes(word));
}

// A name in parts, the ones that match a word typed marked (shown in bold in a picker); accents and case aside, as
// nameMatches. Each letter is folded on its own, so the parts keep the name's own letters.
export function matchParts(name: string, query: string): { text: string; match: boolean }[] {
  const letters = [...name];
  const folded = letters.map(fold);
  const starts = folded.reduce<number[]>((at, f, i) => [...at, at[i] + f.length], [0]);
  const marked = letters.map(() => false);
  for (const word of fold(query).split(/\s+/).filter(Boolean)) {
    const text = folded.join("");
    for (let from = text.indexOf(word); from !== -1; from = text.indexOf(word, from + 1)) {
      letters.forEach((_, i) => {
        if (starts[i] < from + word.length && starts[i + 1] > from) marked[i] = true;
      });
    }
  }
  return letters.reduce<{ text: string; match: boolean }[]>((parts, letter, i) => {
    const last = parts.at(-1);
    if (last && last.match === marked[i]) last.text += letter;
    else parts.push({ text: letter, match: marked[i] });
    return parts;
  }, []);
}

// The choices whose name holds every word typed, in their order.
export const matchCompanies = (choices: CompanyChoice[], query: string): CompanyChoice[] => choices.filter((c) => nameMatches(c.name, query));

// A website as shown: its host without www. ("https://www.hep.hr/x" → "hep.hr").
export const websiteLabel = (website: string) => new URL(website).hostname.replace(/^www\./, "");

// The company that already has this name, upper and lower case alike, spaces around it ignored; except: the company
// being renamed.
export function sameCompanyName<C extends { id: string; name: string }>(companies: C[], name: string, except?: string): C | undefined {
  const wanted = name.trim().toLocaleLowerCase();
  return companies.find((c) => c.id !== except && c.name.trim().toLocaleLowerCase() === wanted);
}

// The choices with the companies added from this picker (before the page's list has them), each once.
export function withAdded(choices: CompanyChoice[], added: { id: string; name: string }[]): CompanyChoice[] {
  const ids = new Set(choices.map((c) => c.id));
  return [...choices, ...added.filter((c) => !ids.has(c.id)).map((c) => ({ id: c.id, name: c.name, used: false }))];
}
