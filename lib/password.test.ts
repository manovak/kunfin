import assert from "node:assert/strict";
import test from "node:test";
import { passwordStrength } from "./password.ts";

test("passwordStrength: length counts most, then the kinds of characters mixed", () => {
  assert.equal(passwordStrength("").level, 0);
  assert.equal(passwordStrength("abc").level, 1);
  assert.equal(passwordStrength("abc").tooShort, true);
  assert.equal(passwordStrength("sunflower").level, 1); // 9 small letters
  assert.equal(passwordStrength("Sunflower7").level, 3); // 10, three kinds
  assert.equal(passwordStrength("sunflowers by the sea").level, 4); // 21, letters and spaces
  assert.equal(passwordStrength("plavo more u kukcima").level, 4); // a short sentence
  assert.equal(passwordStrength("Šumska staza 12").level, 4); // Croatian letters count as letters
  assert.equal(passwordStrength("aaaaaaaaaaaaaaaa1").level, 3); // long, but hardly any different characters
});

test("passwordStrength: common words and your own name count less", () => {
  const common = passwordStrength("MyPassword2026!");
  assert.equal(common.common, true);
  assert.equal(common.level, 1);
  const named = passwordStrength("Mario-from-Kukci-2026", ["Mario", "mario@example.com"]);
  assert.equal(named.hasName, true);
  assert.equal(named.level, 2);
  assert.equal(passwordStrength("blue house by the river", ["Mario", "mario@example.com"]).hasName, false);
});
