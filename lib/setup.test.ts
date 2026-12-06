import { test } from "node:test";
import assert from "node:assert/strict";
import { setupSteps } from "./setup.ts";

// A property with everything in place; each test takes one thing away.
const done = { use: "own_use", type: "apartment", ownership: "own", hasLease: true, hasBooking: true, hasHomeAgreement: true, hasCosts: true, hasInsurance: true, hasDocuments: true, hasPhoto: true, hasPurchase: true, hasLandRegister: true, hidden: false } as const;

test("setupSteps: nothing missing, nothing to finish", () => {
  assert.deepEqual(setupSteps(done), []);
});

test("setupSteps: a long-term rental without a lease, a short-term one without a booking", () => {
  assert.deepEqual(setupSteps({ ...done, use: "long_term", hasLease: false }), ["lease"]);
  assert.deepEqual(setupSteps({ ...done, use: "long_term", hasBooking: false }), []);
  assert.deepEqual(setupSteps({ ...done, use: "short_term", hasBooking: false }), ["booking"]);
  assert.deepEqual(setupSteps({ ...done, use: "short_term", hasLease: false }), []);
});

test("setupSteps: a rented home needs its agreement; an owned one or a rental does not", () => {
  assert.deepEqual(setupSteps({ ...done, use: "primary_home", ownership: "rent", hasHomeAgreement: false, hasPurchase: false }), ["agreement"]);
  assert.deepEqual(setupSteps({ ...done, use: "primary_home", ownership: "own", hasHomeAgreement: false }), []);
  assert.deepEqual(setupSteps({ ...done, use: "long_term", ownership: "rent", hasHomeAgreement: false }), []);
});

test("setupSteps: an owned property asks for its purchase, a rented one does not", () => {
  assert.deepEqual(setupSteps({ ...done, hasPurchase: false }), ["purchase"]);
  assert.deepEqual(setupSteps({ ...done, ownership: "rent", hasPurchase: false }), []);
});

test("setupSteps: a photo and the land register, in the order lease, booking, agreement, purchase, photo, land register", () => {
  assert.deepEqual(setupSteps({ ...done, hasPhoto: false }), ["photo"]);
  assert.deepEqual(setupSteps({ ...done, hasLandRegister: false }), ["landRegister"]);
  assert.deepEqual(
    setupSteps({ ...done, use: "long_term", hasLease: false, hasPurchase: false, hasPhoto: false, hasLandRegister: false }),
    ["lease", "purchase", "photo", "landRegister"],
  );
});

test("setupSteps: hidden leaves nothing, whatever is missing", () => {
  assert.deepEqual(setupSteps({ ...done, use: "long_term", hasLease: false, hasPhoto: false, hidden: true }), []);
});

test("setupSteps: a home we rent has no land register to add", () => {
  assert.deepEqual(setupSteps({ ...done, use: "primary_home", ownership: "rent", hasLandRegister: false }), []);
  assert.deepEqual(setupSteps({ ...done, use: "long_term", ownership: "rent", hasLandRegister: false }), ["landRegister"]);
});

test("setupSteps: fixed costs, insurance and documents, after the purchase and before the photo", () => {
  assert.deepEqual(setupSteps({ ...done, hasCosts: false }), ["costs"]);
  assert.deepEqual(setupSteps({ ...done, hasInsurance: false }), ["insurance"]);
  assert.deepEqual(setupSteps({ ...done, hasDocuments: false }), ["documents"]);
  assert.deepEqual(
    setupSteps({ ...done, hasPurchase: false, hasCosts: false, hasInsurance: false, hasDocuments: false, hasPhoto: false }),
    ["purchase", "costs", "insurance", "documents", "photo"],
  );
  assert.deepEqual(setupSteps({ ...done, hasCosts: false, hidden: true }), []);
});

test("setupSteps: a boat berth is not asked for a land register (a concession, usually)", () => {
  assert.deepEqual(setupSteps({ ...done, type: "berth", hasLandRegister: false }), []);
  assert.deepEqual(setupSteps({ ...done, type: "garage", hasLandRegister: false }), ["landRegister"]);
});
