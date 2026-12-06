import assert from "node:assert/strict";
import test from "node:test";
import { allowCodeAttempt, codeMatches, codeProof, countWrongCode, databaseTarget, proofIsValid, resetCodeAttempts, setupCode } from "./setup-code.ts";

const CODE = "a long setup code";

test("setupCode: set and at least 12 characters, or none", () => {
  assert.equal(setupCode(CODE), CODE);
  assert.equal(setupCode("  " + CODE + " "), CODE);
  assert.equal(setupCode("too short"), null);
  assert.equal(setupCode(undefined), null);
});

test("codeMatches: only the code itself (spaces around it don't matter)", () => {
  assert.equal(codeMatches(CODE, CODE), true);
  assert.equal(codeMatches(` ${CODE} `, CODE), true);
  assert.equal(codeMatches("a long setup cod", CODE), false);
  assert.equal(codeMatches(CODE, null), false);
});

test("proof: made by this code, for an hour, and not by any other code", () => {
  const now = Date.now();
  const proof = codeProof(now, CODE);
  assert.equal(proofIsValid(proof, now + 1000, CODE), true);
  assert.equal(proofIsValid(proof, now + 3_600_001, CODE), false); // over an hour
  assert.equal(proofIsValid(proof, now, "another long code"), false);
  assert.equal(proofIsValid(`${now}.forged`, now, CODE), false);
  assert.equal(proofIsValid(codeProof(now + 60_000, CODE), now, CODE), false); // from the future
  assert.equal(proofIsValid(undefined, now, CODE), false);
});

test("wrong codes: 5 within 15 minutes, then wait", () => {
  resetCodeAttempts();
  const now = Date.now();
  for (let i = 0; i < 5; i++) {
    assert.equal(allowCodeAttempt(now), true);
    countWrongCode(now);
  }
  assert.equal(allowCodeAttempt(now), false);
  assert.equal(allowCodeAttempt(now + 15 * 60 * 1000 + 1), true);
  resetCodeAttempts();
});

test("databaseTarget: server, database and user, never the password", () => {
  const target = databaseTarget("mysql://u123_kunfin:s3cret%40pass@127.0.0.1:3306/u123_kunfin");
  assert.deepEqual(target, { server: "127.0.0.1, port 3306", database: "u123_kunfin", user: "u123_kunfin" });
  assert.ok(!JSON.stringify(target).includes("s3cret"));
  assert.equal(databaseTarget("not a url"), null);
  assert.equal(databaseTarget(""), null);
});
