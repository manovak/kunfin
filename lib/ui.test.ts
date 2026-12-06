import assert from "node:assert/strict";
import { test } from "node:test";
import { fieldSpanClass } from "./ui.ts";

// The fields per row of a 12-column grid, for spans as fieldSpanClass gives them (phone, or md: and up).
const rows = (n: number, wide: boolean) => {
  const counts: number[] = [];
  let left = 0;
  for (let i = 0; i < n; i++) {
    const span = Number((wide ? /md:col-span-(\d+)/ : /(?<!:)col-span-(\d+)/).exec(fieldSpanClass(i, n))?.[1]);
    if (span > left) {
      counts.push(0);
      left = 12;
    }
    counts[counts.length - 1] += 1;
    left -= span;
  }
  return counts;
};

test("fieldSpanClass: no field alone on a row of several (phone: an odd one out across the row)", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((n) => rows(n, true)), [[1], [2], [3], [4], [3, 2], [3, 3]]);
  assert.deepEqual([2, 3, 4, 5, 6].map((n) => rows(n, false)), [[2], [2, 1], [2, 2], [2, 2, 1], [2, 2, 2]]);
  assert.match(fieldSpanClass(4, 5), /^col-span-12 /);
});
