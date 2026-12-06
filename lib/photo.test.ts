import { test } from "node:test";
import assert from "node:assert/strict";
import { CENTRED, dragPlace, photoPlace, photoWindow, safeWindow } from "./photo.ts";

const close = (actual: Record<string, number>, expected: Record<string, number>) => {
  for (const key of Object.keys(expected)) assert.ok(Math.abs(actual[key] - expected[key]) < 1e-9, `${key}: ${actual[key]} ≠ ${expected[key]}`);
};

test("photoPlace: a saved place, or the centre, not zoomed, for none or one out of range", () => {
  assert.deepEqual(photoPlace(20, 70, 150), { x: 20, y: 70, zoom: 150 });
  assert.deepEqual(photoPlace(null, null, null), CENTRED);
  assert.deepEqual(photoPlace(120, -1, 90), CENTRED);
});

test("photoWindow: a wide frame shows the photo's full width and a band of its height, where the point sits", () => {
  // A 3:2 photo in a 3:1 frame: full width, half the height; centred that is 25%–75%, at the top 0–50%.
  close(photoWindow(3 / 2, 3, CENTRED), { left: 0, top: 0.25, width: 1, height: 0.5 });
  close(photoWindow(3 / 2, 3, { x: 50, y: 0, zoom: 100 }), { left: 0, top: 0, width: 1, height: 0.5 });
  // A 2:1 photo in a 16:9 frame (narrower than the photo): full height, 8/9 of the width; at x 100% it sits right.
  close(photoWindow(2, 16 / 9, { x: 100, y: 50, zoom: 100 }), { left: 1 - 8 / 9, top: 0, width: 8 / 9, height: 1 });
  // Zoomed to 200% about the centre: half of each again, still centred.
  close(photoWindow(3 / 2, 3, { x: 50, y: 50, zoom: 200 }), { left: 0.25, top: 0.375, width: 0.5, height: 0.25 });
});

test("safeWindow: what both the phone (3:2) and the widest screen show", () => {
  const place = { x: 50, y: 50, zoom: 100 };
  const safe = safeWindow(2, place);
  const phone = photoWindow(2, 3 / 2, place);
  const widest = photoWindow(2, (1920 - 240 - 64) / 330, place);
  close(safe, { left: phone.left, width: phone.width, top: widest.top, height: widest.height });
});

test("dragPlace: dragging the photo right shows more of its left; it stops at the edge", () => {
  // A 3:2 photo in a 7:2 frame shows its full width, so it can only move up and down.
  assert.deepEqual(dragPlace(CENTRED, 3 / 2, 7 / 2, 0.2, 0), CENTRED);
  // Dragged down by a fifth of the frame: the band (3/7 of the height) moves up by 3/35 of the photo, 15 of the 4/7
  // it can move.
  assert.equal(dragPlace(CENTRED, 3 / 2, 7 / 2, 0, 0.2).y, 35);
  assert.equal(dragPlace(CENTRED, 3 / 2, 7 / 2, 0, 5).y, 0);
  assert.equal(dragPlace(CENTRED, 3 / 2, 7 / 2, 0, -5).y, 100);
});
