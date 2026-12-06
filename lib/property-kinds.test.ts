import { test } from "node:test";
import assert from "node:assert/strict";
import { kindCounts } from "./property-kinds.ts";

test("kindCounts: how many properties of each kind", () => {
  assert.deepEqual(kindCounts(["apartment", "house", "forest", "garage"]), { building: 2, land: 1, space: 1 });
  assert.deepEqual(kindCounts([]), {});
  assert.deepEqual(kindCounts(["berth", "spaceship"]), { water: 1 }); // an unknown type is ignored
});
