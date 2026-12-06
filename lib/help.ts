import { readFileSync } from "node:fs";
import path from "node:path";
import type { HelpEntry } from "./help-search.ts";

// Help (docs/ui.md, Help): short how-tos, one task each, in topics. Each topic is a file per language,
// wiki/<locale>/<topic>.md: its title (#), then its how-tos, each "## Title {#id}" (the id the same in every language),
// a one-line summary, then numbered steps ("1. …"), points ("- …"), paragraphs and a note ("> …", Good to know).
// **bold** and [links](/help/<topic>/<id>) inside a line; anything else is plain text, so nothing in a file can become
// markup. HELP_TOPICS is their order; lib/help.test.ts checks every language has every how-to.

export const HELP_TOPICS = ["getting-started", "properties", "leases", "homes", "money", "reminders", "short-term", "documents", "people", "settings"] as const;
export type HelpTopicId = (typeof HELP_TOPICS)[number];
export const HELP_LOCALES = ["en", "hr"] as const;

export type HelpBlock = { kind: "p"; text: string } | { kind: "steps"; items: string[] } | { kind: "ul"; items: string[] } | { kind: "note"; text: string };
export type HelpArticle = { id: string; title: string; summary: string; blocks: HelpBlock[]; words: number };
export type HelpTopic = { id: HelpTopicId; title: string; articles: HelpArticle[] };

export function parseTopic(markdown: string): { title: string; articles: HelpArticle[] } {
  const topic = { title: "", articles: [] as HelpArticle[] };
  let article: HelpArticle | null = null;
  const at: { open: HelpBlock | null } = { open: null }; // the block the next line may continue
  const push = (block: HelpBlock) => {
    if (!article) return;
    // The first paragraph is the summary.
    if (block.kind === "p" && !article.summary && article.blocks.length === 0) article.summary = block.text;
    else article.blocks.push(block);
  };
  let paragraph: string[] = [];
  const endParagraph = () => {
    if (paragraph.length > 0) push({ kind: "p", text: paragraph.join(" ") });
    paragraph = [];
  };
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    const step = /^\d+\.\s+(.*)$/.exec(line);
    if (!line) {
      endParagraph();
      at.open = null;
    } else if (line.startsWith("# ")) {
      topic.title = line.slice(2);
    } else if (line.startsWith("## ")) {
      endParagraph();
      at.open = null;
      const heading = /^##\s+(.*?)\s*\{#([a-z0-9-]+)\}$/.exec(line);
      article = { id: heading?.[2] ?? "", title: heading?.[1] ?? line.slice(3), summary: "", blocks: [], words: 0 };
      topic.articles.push(article);
    } else if (step || line.startsWith("- ")) {
      endParagraph();
      const kind = step ? "steps" : "ul";
      const text = step ? step[1] : line.slice(2);
      if (at.open?.kind === kind) at.open.items.push(text);
      else push((at.open = { kind, items: [text] }));
    } else if (line.startsWith("> ")) {
      endParagraph();
      if (at.open?.kind === "note") at.open.text += ` ${line.slice(2)}`;
      else push((at.open = { kind: "note", text: line.slice(2) }));
    } else if (at.open && (at.open.kind === "steps" || at.open.kind === "ul") && raw.startsWith(" ")) {
      at.open.items[at.open.items.length - 1] += ` ${line}`; // an indented line continues the item above
    } else {
      at.open = null;
      paragraph.push(line);
    }
    if (article && line && !line.startsWith("#")) article.words += line.split(/\s+/).length;
  }
  endParagraph();
  return topic;
}

// About how long a how-to takes: read at a calm pace while doing it.
export const minutesOf = (article: HelpArticle) => Math.max(1, Math.round(article.words / 90));

// Read once per language; next.config.ts traces wiki/ into every route (outputFileTracingIncludes).
const read = new Map<string, HelpTopic[]>();
export function readHelp(locale: string): HelpTopic[] {
  const lang = HELP_LOCALES.find((l) => l === locale) ?? "en";
  let topics = read.get(lang);
  if (!topics) {
    topics = HELP_TOPICS.map((id) => ({ id, ...parseTopic(readFileSync(path.join(process.cwd(), "wiki", lang, `${id}.md`), "utf8")) }));
    read.set(lang, topics);
  }
  return topics;
}

// The how-tos in reading order, each with its topic: for Previous and Next.
export function inOrder(topics: HelpTopic[]): { topic: HelpTopic; article: HelpArticle }[] {
  return topics.flatMap((topic) => topic.articles.map((article) => ({ topic, article })));
}

// [text](/path) inside a line: a link to one of the app's own pages (a site path, never another site). The parts in
// order: plain text, and the links.
export function linkParts(text: string): (string | { text: string; href: string })[] {
  const parts = text.split(/\[([^\]]+)\]\((\/(?![/\\])[^)\s\\]*)\)/g);
  return parts.flatMap<string | { text: string; href: string }>((part, i) => (i % 3 === 1 ? [{ text: part, href: parts[i + 1] }] : i % 3 === 2 || part === "" ? [] : [part]));
}

// **bold** inside a line: the parts in order, every second one bold.
export const boldParts = (text: string): string[] => text.split(/\*\*(.+?)\*\*/g);

// Search (Help's menu and home; lib/help-search.ts): each how-to as plain text, without ** and links, its words folded (lib/companies.ts
// fold: case and accents aside, so "cesto" finds "često").
export const plain = (text: string) => linkParts(text).map((part) => (typeof part === "string" ? part : part.text)).join("").replace(/\*\*/g, "");
export function helpIndex(topics: HelpTopic[]): HelpEntry[] {
  return inOrder(topics).map(({ topic, article }) => ({
    topic: topic.id,
    topicTitle: topic.title,
    id: article.id,
    title: article.title,
    summary: plain(article.summary),
    text: article.blocks.map((b) => ("items" in b ? b.items.map(plain).join(" ") : plain(b.text))).join(" "),
  }));
}

// The how-to for each task an empty page (EmptyState's help) or the Dashboard's Get started card points to, as topic and
// how-to; lib/help.test.ts checks each exists.
export const EMPTY_HOW_TOS = {
  property: ["properties", "add-property"],
  extra: ["properties", "add-extra"],
  extraAgreement: ["homes", "extra-agreement"],
  lease: ["leases", "add-lease"],
  home: ["homes", "home-agreement"],
  fixedCost: ["money", "fixed-cost"],
  oneOff: ["money", "one-off"],
  utility: ["money", "utility"],
  insurance: ["money", "insurance"],
  maintenance: ["money", "maintenance"],
  documents: ["documents", "add-documents"],
  booking: ["short-term", "add-booking"],
  contractor: ["people", "contractor"],
  invite: ["people", "invite"],
  backup: ["settings", "backup"],
} as const satisfies Record<string, readonly [HelpTopicId, string]>;

// That how-to as a link: in the company's Help (base), its title in `label` ("How-to: {title}").
export type HowTo = { href: string; label: string };
export function howTo(locale: string, base: string, task: keyof typeof EMPTY_HOW_TOS, label: string): HowTo | null {
  const [topic, id] = EMPTY_HOW_TOS[task];
  const article = readHelp(locale)
    .find((t) => t.id === topic)
    ?.articles.find((a) => a.id === id);
  return article ? { href: `${base}/help/${topic}/${id}`, label: label.replace("{title}", article.title) } : null;
}

// What's new (Help's menu and home): wiki/<locale>/whats-new.md in a topic's format, each release a "## <version> ·
// <date> {#id}" with its summary and points, newest first.
const releases = new Map<string, HelpArticle[]>();
export function readWhatsNew(locale: string): HelpArticle[] {
  const lang = HELP_LOCALES.find((l) => l === locale) ?? "en";
  let list = releases.get(lang);
  if (!list) {
    list = parseTopic(readFileSync(path.join(process.cwd(), "wiki", lang, "whats-new.md"), "utf8")).articles;
    releases.set(lang, list);
  }
  return list;
}
