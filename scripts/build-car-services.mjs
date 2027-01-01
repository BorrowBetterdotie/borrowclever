#!/usr/bin/env node
// scripts/build-car-services.mjs
// Writes the car services disclosure on how-we-make-money.html from
// data/car-services.json, between <!-- bc:car-services:start/end --> markers.
// The listings themselves are on the car loans page, which
// build-purpose-pages.mjs generates. The fortnightly rate check runs both, so
// a listing and its disclosure change together.
//
//   node scripts/build-car-services.mjs          update the page
//   node scripts/build-car-services.mjs --check  exit 1 if it is out of date

import { readFileSync, writeFileSync } from "node:fs";
import { loadListings, liveListings, disclosureHtml, todayIso } from "./lib/car-services.mjs";
import { fillMarkers } from "./lib/listings.mjs";

const path = "how-we-make-money.html";
const file = new URL(`../${path}`, import.meta.url);
const live = liveListings(loadListings(), todayIso());
const html = readFileSync(file, "utf8");
const out = fillMarkers(html, "car-services", disclosureHtml(live), path);

if (out !== html && process.argv.includes("--check")) {
  console.error(`${path}: car services section is out of date. Run node scripts/build-car-services.mjs`);
  process.exit(1);
}
if (out !== html) writeFileSync(file, out);
console.log(`Car services: ${live.length} live listing(s), ${out === html ? 0 : 1} page(s) updated`);
