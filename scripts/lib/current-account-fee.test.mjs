import { test } from "node:test";
import assert from "node:assert/strict";
import { monthlyFeeFromCcpc } from "./current-account-fee.mjs";

test("quarterly fees become monthly", () => {
  assert.equal(monthlyFeeFromCcpc("€18.00 **"), 6);
  assert.equal(monthlyFeeFromCcpc("€18*"), 6);
  assert.equal(monthlyFeeFromCcpc("€12.00*"), 4);
  assert.equal(monthlyFeeFromCcpc("€24.00"), 8);
  assert.equal(monthlyFeeFromCcpc("€0.00"), 0);
});

test("a stated monthly figure is used as given", () => {
  assert.equal(monthlyFeeFromCcpc("€11.97 (€3.99 billed monthly)"), 3.99);
  assert.equal(monthlyFeeFromCcpc("€56.97 (€18.99 billed monthly)"), 18.99);
});

test("unknown formats are not guessed", () => {
  assert.equal(monthlyFeeFromCcpc("Varies"), null);
  assert.equal(monthlyFeeFromCcpc(""), null);
  assert.equal(monthlyFeeFromCcpc(undefined), null);
});
