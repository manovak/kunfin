import assert from "node:assert/strict";
import test from "node:test";
import { boldParts, EMPTY_HOW_TOS, HELP_LOCALES, HELP_TOPICS, helpIndex, howTo, inOrder, linkParts, minutesOf, parseTopic, readHelp, readWhatsNew } from "./help.ts";
import { searchHelp } from "./help-search.ts";

test("parseTopic: the title, then each how-to with its id, summary, steps, points, paragraphs and note", () => {
  const topic = parseTopic(
    [
      "# Properties",
      "",
      "## Add a property {#add-property}",
      "",
      "So its leases are in one place.",
      "",
      "1. Open **Settings**.",
      "2. Press **Add property**",
      "   and pick a card.",
      "",
      "- A point.",
      "",
      "Then a paragraph",
      "on two lines.",
      "",
      "> Good to know",
      "> on two lines.",
      "",
      "## Second {#second}",
      "Its summary.",
    ].join("\n"),
  );
  assert.equal(topic.title, "Properties");
  assert.deepEqual(
    topic.articles.map(({ id, title, summary, blocks }) => ({ id, title, summary, blocks })),
    [
      {
        id: "add-property",
        title: "Add a property",
        summary: "So its leases are in one place.",
        blocks: [
          { kind: "steps", items: ["Open **Settings**.", "Press **Add property** and pick a card."] },
          { kind: "ul", items: ["A point."] },
          { kind: "p", text: "Then a paragraph on two lines." },
          { kind: "note", text: "Good to know on two lines." },
        ],
      },
      { id: "second", title: "Second", summary: "Its summary.", blocks: [] },
    ],
  );
  assert.equal(minutesOf(topic.articles[1]), 1); // never less than a minute
});

test("boldParts and linkParts: bold every second part; a link only to a path of the app", () => {
  assert.deepEqual(boldParts("Press **Save** now"), ["Press ", "Save", " now"]);
  assert.deepEqual(linkParts("See [Add a lease](/help/leases/add-lease)."), ["See ", { text: "Add a lease", href: "/help/leases/add-lease" }, "."]);
  assert.deepEqual(linkParts("[x](https://example.com)"), ["[x](https://example.com)"]);
});

test("the real how-tos: every topic in every language, the same how-tos in the same order, each with a summary and steps", () => {
  const ids = (locale: string) => readHelp(locale).map((t) => [t.id, t.articles.map((a) => a.id)]);
  for (const locale of HELP_LOCALES) {
    const topics = readHelp(locale);
    assert.deepEqual(topics.map((t) => t.id), [...HELP_TOPICS]);
    for (const topic of topics) {
      assert.ok(topic.title, `${locale}/${topic.id}: a title`);
      assert.ok(topic.articles.length > 0, `${locale}/${topic.id}: how-tos`);
      for (const article of topic.articles) {
        assert.match(article.id, /^[a-z0-9-]+$/, `${locale}/${topic.id}: "${article.title}" has an id`);
        assert.ok(article.summary, `${locale}/${topic.id}/${article.id}: a summary`);
        assert.ok(article.blocks.some((b) => b.kind === "steps" || b.kind === "ul"), `${locale}/${topic.id}/${article.id}: steps or points`);
      }
    }
    assert.deepEqual(ids(locale), ids("en"), `${locale} has the same how-tos as English`);
    const all = new Set(inOrder(topics).map(({ topic, article }) => `/help/${topic.id}/${article.id}`));
    assert.equal(all.size, inOrder(topics).length, `${locale}: no id twice in a topic`);
    // Every link to a how-to leads to one.
    for (const { topic, article } of inOrder(topics)) {
      const lines = [article.summary, ...article.blocks.flatMap((b) => ("items" in b ? b.items : [b.text]))];
      for (const part of lines.flatMap(linkParts)) {
        if (typeof part !== "string" && part.href.startsWith("/help")) assert.ok(all.has(part.href), `${locale}/${topic.id}/${article.id}: ${part.href}`);
      }
    }
  }
});

test("searchHelp: every word somewhere, case and accents aside; the title first, then the summary, then the steps", async () => {
  const { fold } = await import("./companies.ts");
  const entry = (id: string, title: string, summary: string, text: string) => ({ topic: "t", topicTitle: "T", id, title, summary, text });
  const entries = [entry("steps", "Other", "Nothing", "Pick the deposit day"), entry("summary", "Leases", "About the deposit", ""), entry("title", "Return a deposit", "", ""), entry("hr", "Često", "", "")];
  assert.deepEqual(searchHelp(entries, "DEPOSIT", fold).map((e) => e.id), ["title", "summary", "steps"]);
  assert.deepEqual(searchHelp(entries, "return deposit", fold).map((e) => e.id), ["title"]); // every word
  assert.deepEqual(searchHelp(entries, "cesto", fold).map((e) => e.id), ["hr"]);
  assert.deepEqual(searchHelp(entries, "  ", fold), []);
  // The real how-tos: plain text, no ** or link marks.
  const index = helpIndex(readHelp("en"));
  assert.ok(index.length > 40 && index.every((e) => !e.text.includes("**") && !e.text.includes("](")));
  assert.equal(searchHelp(index, "add a lease", fold)[0].id, "add-lease");
});

// Empty at 1.0.0: releases are listed from 1.0.1 on.
test("What's new: the same releases in every language, newest first, each with a summary and points; links lead to how-tos", () => {
  const ids = (locale: string) => readWhatsNew(locale).map((r) => r.id);
  for (const locale of HELP_LOCALES) {
    const list = readWhatsNew(locale);
    assert.deepEqual(ids(locale), ids("en"));
    assert.ok(list.every((r) => r.summary && r.blocks.some((b) => b.kind === "ul")), locale);
    const all = new Set(inOrder(readHelp(locale)).map(({ topic, article }) => `/help/${topic.id}/${article.id}`));
    for (const r of list)
      for (const part of r.blocks.flatMap((b) => ("items" in b ? b.items : [b.text])).flatMap(linkParts))
        if (typeof part !== "string") assert.ok(all.has(part.href), `${locale} ${r.id}: ${part.href}`);
  }
  // A release is "<version> · <date>", the newest one first.
  for (const r of readWhatsNew("en")) assert.match(r.title, /^\d+\.\d+\.\d+ · \d{1,2}\.\d{1,2}\.\d{4}$/);
});

test("searchHelp: a word matches the start of a word, not inside one (\"ext\" finds Extras, not next or text)", async () => {
  const { fold } = await import("./companies.ts");
  const entry = (id: string, title: string, text = "") => ({ topic: "t", topicTitle: "T", id, title, summary: "", text });
  const entries = [entry("next", "Add the next lease", "the text of it"), entry("extras", "Add an extra (garage)"), entry("tab", "Open the Extras tab")];
  assert.deepEqual(searchHelp(entries, "ext", fold).map((e) => e.id), ["extras", "tab"]);
  assert.deepEqual(searchHelp(entries, "garage", fold).map((e) => e.id), ["extras"]); // after "(" too
});

test("EMPTY_HOW_TOS: every empty page's how-to exists in every language; howTo links it under the company", () => {
  for (const locale of HELP_LOCALES) {
    for (const task of Object.keys(EMPTY_HOW_TOS) as (keyof typeof EMPTY_HOW_TOS)[]) {
      assert.ok(howTo(locale, "/c/x", task, "{title}"), `${locale}: ${task}`);
    }
  }
  assert.deepEqual(howTo("en", "/c/x", "lease", "How-to: {title}"), { href: "/c/x/help/leases/add-lease", label: "How-to: Add a lease" });
});
