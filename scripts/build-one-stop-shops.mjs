#!/usr/bin/env node
// scripts/build-one-stop-shops.mjs
// Writes the One Stop Shop section of the SEAI guide and the matching
// disclosure on how-we-make-money.html from data/one-stop-shops.json, between
// <!-- bc:one-stop-shops:start/end --> markers. Listings past their endsOn
// date come off on the next run; the fortnightly rate check runs this.
//
//   node scripts/build-one-stop-shops.mjs          update the pages
//   node scripts/build-one-stop-shops.mjs --check  exit 1 if a page is out of date

import { readFileSync, writeFileSync } from "node:fs";
import { loadListings, liveListings, sectionHtml, disclosureHtml, todayIso } from "./lib/one-stop-shops.mjs";

const root = new URL("../", import.meta.url);
const check = process.argv.includes("--check");
const live = liveListings(loadListings(), todayIso());

const START = "<!-- bc:one-stop-shops:start -->";
const END = "<!-- bc:one-stop-shops:end -->";
const PAGES = { "guides/seai-green-loan-eligibility.html": sectionHtml(live), "how-we-make-money.html": disclosureHtml(live) };

let stale = 0;
for (const [path, body] of Object.entries(PAGES)) {
  const file = new URL(path, root);
  const html = readFileSync(file, "utf8");
  if (!html.includes(START) || !html.includes(END)) throw new Error(`${path}: bc:one-stop-shops markers are missing`);
  const out = html.replace(new RegExp(`${START}[\\s\\S]*?${END}`), () => `${START}\n  ${body}\n  ${END}`);
  if (out === html) continue;
  stale++;
  if (check) console.error(`${path}: One Stop Shop section is out of date`);
  else writeFileSync(file, out);
}
if (check && stale) { console.error("Run node scripts/build-one-stop-shops.mjs"); process.exit(1); }
console.log(`One Stop Shops: ${live.length} live listing(s), ${stale} page(s) updated`);
