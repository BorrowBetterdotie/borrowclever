// A paused loan (status: "paused") keeps its published rate in the tables but
// must never be recommended or offered as an open product.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadData, loanFacts, isPaused, label } from "./rate-facts.mjs";
import { loanItems } from "./product-schema.mjs";

test("the cheapest energy loan skips a paused one", () => {
  const d = loadData();
  const green = loanFacts(d).green;
  const products = d.products.map((p) => (p.slug === green.slug ? { ...p, status: "paused" } : p));
  const next = loanFacts({ ...d, products }).green;
  assert.notEqual(next?.slug, green.slug);
  assert.ok(!next || !isPaused(next));
});

test("paused loans are left out of product markup", () => {
  const d = loadData();
  const open = d.products.find((p) => p.category === "loan" && !isPaused(p) && p.costOfCredit && !/average/.test(p.slug));
  const products = d.products.map((p) => (p === open ? { ...p, status: "paused" } : p));
  assert.ok(loanItems(d).some((i) => i.name === label(open)));
  assert.ok(!loanItems({ ...d, products }).some((i) => i.name === label(open)));
});

test("products.json and data/loans.json agree on which loans are paused", () => {
  const d = loadData();
  const count = (list) => list.filter(isPaused).map((p) => p.lender.toLowerCase()).sort();
  assert.deepEqual(count(d.products.filter((p) => p.category === "loan")), count(d.loansData.loans));
});
