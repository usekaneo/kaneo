import assert from "node:assert/strict";
import { test } from "node:test";
import { isValidRange } from "./semver-range.mjs";

test("allows a complete union but rejects empty alternatives", () => {
  assert.equal(isValidRange(">=2.29.0 <3 || ^4.0.0"), true);
  for (const range of ["", "  ", ">=2.29.0 ||", "2.29.0 || || 3"]) {
    assert.equal(isValidRange(range), false, range);
  }
});

test("rejects values that are not strings", () => {
  for (const value of [null, 2, [">=2"]]) {
    assert.equal(isValidRange(value), false);
  }
});
