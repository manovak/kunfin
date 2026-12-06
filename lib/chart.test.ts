import { test } from "node:test";
import assert from "node:assert/strict";
import { smoothPath, smoothSegments, type Point } from "./chart.ts";

test("smoothSegments: a straight line stays straight", () => {
  const points: Point[] = [[0, 0], [1, 2], [2, 4], [3, 6]];
  for (const [c1, c2, end] of smoothSegments(points)) {
    for (const [x, y] of [c1, c2, end]) assert.ok(Math.abs(y - 2 * x) < 1e-9);
  }
});

test("smoothSegments: never overshoots, so a flat stretch stays flat and nothing dips below the lowest point", () => {
  const points: Point[] = [[0, 0], [1, 10], [2, 10], [3, 0]];
  const segments = smoothSegments(points);
  for (const [c1, c2] of segments) for (const [, y] of [c1, c2]) assert.ok(y >= 0 && y <= 10);
  assert.deepEqual(segments[1].map(([, y]) => y), [10, 10, 10]);
  // A peak keeps its height: the curve is level at it.
  const peak = smoothSegments([[0, 0], [1, 5], [2, 0]]);
  assert.equal(peak[0][1][1], 5);
  assert.equal(peak[1][0][1], 5);
});

test("smoothPath: from the first point to the last, or a part of the same curve", () => {
  const points: Point[] = [[0, 0], [1, 3], [2, 1], [3, 4]];
  const whole = smoothPath(points);
  assert.ok(whole.startsWith("M0 0C"));
  assert.ok(whole.endsWith(" 3 4"));
  assert.equal(whole.match(/C/g)?.length, 3);
  // Split at a point, the two parts are the same curve as the whole.
  const first = smoothPath(points, 0, 1);
  const rest = smoothPath(points, 1, 3);
  assert.equal(first + rest.replace(/^M[^C]*/, ""), whole);
  assert.equal(smoothPath(points, 2, 2), "M2 1");
});

