import assert from "node:assert/strict";
import test from "node:test";
import { searchApp, type SearchItem } from "./app-search.ts";
import { fold } from "./companies.ts";

const item = (group: SearchItem["group"], title: string, detail = "", find = ""): SearchItem => ({ group, title, detail, href: `/${title}`, find });

test("searchApp: every word at the start of a word, case and accents aside; by group, the title first", () => {
  const items = [
    item("help", "Record rent received", "Leases & tenants"),
    item("places", "Lease & rent · Ilica 5", "Zagreb"),
    item("places", "Ilica 5", "Zagreb", "10000"),
    item("contractors", "Đuro Electric", "Electrician", "Marko Horvat"),
    item("settings", "Suppliers"),
  ];
  const titles = (query: string) => searchApp(items, query, fold).flatMap((found) => found.items.map((i) => i.title));
  assert.deepEqual(
    searchApp(items, "ILICA", fold).map((found) => found.group),
    ["places"],
  );
  // Places come before how-tos, whatever the score.
  assert.deepEqual(titles("rent"), ["Lease & rent · Ilica 5", "Record rent received"]);
  // Equal scores keep their order.
  assert.deepEqual(titles("zagreb ilica"), ["Lease & rent · Ilica 5", "Ilica 5"]);
  // The title first.
  assert.deepEqual(titles("ilica 10000"), ["Ilica 5"]);
  assert.deepEqual(titles("duro"), ["Đuro Electric"]);
  assert.deepEqual(titles("horvat"), ["Đuro Electric"]);
  assert.deepEqual(titles("ent"), []); // not inside a word
  assert.deepEqual(titles("  "), []);
});

test("searchApp: the title counts more than the other words", () => {
  const items = [item("places", "Cedrova 7", "Zagreb", "Ilica"), item("places", "Ilica 5", "Zagreb")];
  assert.deepEqual(
    searchApp(items, "ilica", fold)[0].items.map((i) => i.title),
    ["Ilica 5", "Cedrova 7"],
  );
});

test("searchApp: at most `each` a group", () => {
  const items = Array.from({ length: 8 }, (_, i) => item("places", `Street ${i}`));
  assert.equal(searchApp(items, "street", fold)[0].items.length, 5);
  assert.equal(searchApp(items, "street", fold, 3)[0].items.length, 3);
});
