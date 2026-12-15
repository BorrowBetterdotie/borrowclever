// scripts/fetch-loan-bands.mjs
// Records each lender's personal-loan rate at several loan amounts, from the
// CCPC's comparison tool, into data/loan-bands.json. Several Irish lenders
// price by amount (e.g. An Post Money 8.4% up to €19,999, 6.9% from €20,000;
// see docs/ccpc-endpoint-notes.md), so the €10,000 rate in products.json is
// wrong for other amounts. The worked examples by loan amount
// (scripts/build-amount-examples.mjs) are built from this file.
//
// Run by the fortnightly rate check, so any band change lands in the same
// reviewed PR as the rest of the rates. Without CCPC it changes nothing.
//
// Run:  node scripts/fetch-loan-bands.mjs [--check]
// Exit codes: 0 = written (or unchanged); 1 with --check = file is out of
// date; 3 = CCPC unreachable or a mapped product missing (file left as is).

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fetchCcpcLoans } from "./lib/ccpc.mjs";

export const AMOUNTS = [5000, 10000, 15000, 20000, 25000, 30000];

// products.json slug → CCPC [ProviderName, ProductName]. Explicit on purpose:
// product names overlap (An Post's personal and home-improvement loans).
// Revolut isn't mapped: CCPC shows a single 8.31% "from 6.50% to 14.99%"
// figure, not its advertised rate, so the pages use products.json for it.
export const MAP = {
  "aib-loan-personal": ["aib", "Personal Loan"],
  "boi-loan-personal": ["bank of ireland", "Personal Loan"],
  "ptsb-loan-personal": ["ptsb", "Personal Loan"],
  "anpost-loan-personal": ["an post money", "An Post Money Personal Loan"],
  "avant-loan-personal": ["avant money", "Personal Loan"],
  "cu-loan-average": ["credit union", "Standard Personal Loan (Rate varies by CU)"],
};

const file = new URL("../data/loan-bands.json", import.meta.url);
const check = process.argv.includes("--check");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const rates = Object.fromEntries(Object.keys(MAP).map((s) => [s, {}]));
const bandTop = Object.fromEntries(Object.keys(MAP).map((s) => [s, {}])); // CCPC MaximumAmount: top of the band the rate applies to
for (const amount of AMOUNTS) {
  const res = await fetchCcpcLoans(amount);
  if (!res.ok) {
    console.log(`loan bands: CCPC ${res.runStatus} at €${amount} (${res.detail}); data/loan-bands.json left as is.`);
    process.exit(3);
  }
  for (const [slug, [provider, product]] of Object.entries(MAP)) {
    const hit = res.data.find((x) => x.ProviderName.toLowerCase() === provider && x.ProductName === product);
    // Absent = the lender doesn't lend this amount over five years.
    if (hit) { rates[slug][amount] = hit.Rate; bandTop[slug][amount] = hit.MaximumAmount; }
  }
  await sleep(1500); // polite: CCPC's backend isn't a public API
}
const missing = Object.entries(rates).filter(([, r]) => r[10000] === undefined).map(([s]) => s);
if (missing.length) {
  console.log(`loan bands: CCPC no longer lists ${missing.join(", ")} at €10,000; check the mapping in scripts/fetch-loan-bands.mjs. File left as is.`);
  process.exit(3);
}

const old = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
const same = old && JSON.stringify([old.rates, old.bandTop]) === JSON.stringify([rates, bandTop]);
if (check) {
  console.log(`loan bands: ${same ? "up to date" : "out of date"}.`);
  process.exit(same ? 0 : 1);
}
if (same) {
  console.log("loan bands: unchanged.");
} else {
  const out = { meta: { source: "CCPC compare.ccpc.ie, personal loans over 5 years", checked: new Date().toISOString().slice(0, 10), amounts: AMOUNTS }, rates, bandTop };
  writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
  console.log("loan bands: data/loan-bands.json updated.");
}
