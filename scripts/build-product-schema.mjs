#!/usr/bin/env node
// scripts/build-product-schema.mjs
// Writes product markup (an ItemList of LoanOrCredit, CreditCard or
// DepositAccount, see scripts/lib/product-schema.mjs) into the three main
// comparison pages, between <!-- bc:products-ld:start/end --> markers placed
// just after the page's <!-- JSONLD_END --> block. The markers are added on
// the first run. Best-of and lender pages get the same markup from their own
// generators.
//
//   node scripts/build-product-schema.mjs          update the pages
//   node scripts/build-product-schema.mjs --check  exit 1 if any page is out of date

import { readFileSync, writeFileSync } from "node:fs";
import { loadData } from "./lib/rate-facts.mjs";
import { loanItems, cardItems, savingsItems, productList, DESCENDING } from "./lib/product-schema.mjs";

const root = new URL("../", import.meta.url);
const check = process.argv.includes("--check");
const d = loadData();

const PAGES = [
  { path: "loans.html", name: "Irish personal loans ranked by total cost of credit on €10,000 over 5 years", items: loanItems(d) },
  { path: "cards.html", name: "Irish credit cards ranked by APR, lowest first", items: cardItems(d) },
  { path: "savings.html", name: "Irish savings accounts ranked by AER, highest first", items: savingsItems(d), order: DESCENDING },
];

const START = "<!-- bc:products-ld:start -->";
const END = "<!-- bc:products-ld:end -->";
const block = (ld) => `${START}\n<script type="application/ld+json">\n${JSON.stringify(ld, null, 2)}\n</script>\n${END}`;

let stale = 0;
for (const { path, name, items, order } of PAGES) {
  const file = new URL(path, root);
  const html = readFileSync(file, "utf8");
  const next = block(productList({ name, path, items, order }));
  let out;
  if (html.includes(START)) {
    out = html.replace(new RegExp(`${START}[\\s\\S]*?${END}`), () => next);
  } else {
    if (!html.includes("<!-- JSONLD_END -->")) throw new Error(`${path}: no <!-- JSONLD_END --> marker to place product markup after`);
    out = html.replace("<!-- JSONLD_END -->", () => `<!-- JSONLD_END -->\n${next}`);
  }
  if (out === html) continue;
  if (check) { console.error(`${path}: product markup is out of date`); stale++; }
  else { writeFileSync(file, out); console.log(`${path}: ${items.length} products`); }
}
if (check && stale) {
  console.error("Run node scripts/build-product-schema.mjs");
  process.exit(1);
}
if (check) console.log("product markup is up to date");
