import assert from "node:assert/strict";
import test from "node:test";
import { FEEDBACK_EMAIL, feedbackMail, firstName, parseFeedback, TEXT_MAX, TITLE_MAX } from "./feedback.ts";

const form = (values: Record<string, string>) => (name: string) => values[name] ?? null;

test("parseFeedback: kind, title and text required and not too long; the page only when it is a path of the app", () => {
  assert.deepEqual(parseFeedback(form({ kind: "problem", title: " Rent stays ", text: "After Done.", page: "/properties/x/bills" })), {
    ok: true,
    value: { kind: "problem", title: "Rent stays", text: "After Done.", page: "/properties/x/bills" },
  });
  assert.deepEqual(parseFeedback(form({ kind: "question", title: "", text: " " })), { ok: false, errors: { kind: "required", title: "required", text: "required" } });
  assert.deepEqual(parseFeedback(form({ kind: "idea", title: "x".repeat(TITLE_MAX + 1), text: "y".repeat(TEXT_MAX + 1) })), { ok: false, errors: { title: "tooLong", text: "tooLong" } });
  const page = (value: string) => {
    const parsed = parseFeedback(form({ kind: "idea", title: "t", text: "x", page: value }));
    return parsed.ok ? parsed.value.page : "refused";
  };
  assert.equal(page("https://example.com/x"), null);
  assert.equal(page("//example.com"), null);
  assert.equal(page("/a b"), null);
  assert.equal(page(""), null);
  assert.equal(page("/"), "/");
});

test("firstName: the first word of the name only", () => {
  assert.equal(firstName("Ana Horvat"), "Ana");
  assert.equal(firstName("  Ivan  "), "Ivan");
  assert.equal(firstName(""), null);
  assert.equal(firstName(null), null);
});

test("feedbackMail: a mailto link with the subject, then the text, the page and what came with it, all encoded", () => {
  const url = feedbackMail({ kind: "problem", title: "Bills & tax", text: "It broke?", page: "/properties/x/bills" }, ["2.3.0", "English"], "me@example.com");
  const [to, query] = url.split("?");
  assert.equal(to, "mailto:me@example.com");
  const params = new URLSearchParams(query);
  assert.equal(params.get("subject"), "[kunfin] Problem: Bills & tax");
  assert.equal(params.get("body"), "It broke?\n\n---\n/properties/x/bills\n2.3.0\nEnglish");
});

test("feedbackMail: to FEEDBACK_EMAIL unless told otherwise", () => {
  assert.ok(feedbackMail({ kind: "idea", title: "t", text: "x", page: null }, []).startsWith(`mailto:${FEEDBACK_EMAIL}?`));
});
