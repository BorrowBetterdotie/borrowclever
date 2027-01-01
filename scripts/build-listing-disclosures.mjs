#!/usr/bin/env node
// scripts/build-listing-disclosures.mjs
// Writes the car services and home energy disclosures on how-we-make-money.html
// from data/car-services.json and data/home-energy.json, between
// <!-- bc:car-services:start/end --> and <!-- bc:home-energy:start/end -->.
// The listings themselves are on the loans-for pages, which
// build-purpose-pages.mjs generates. The fortnightly rate check runs both, so
// a listing and its disclosure change together.
//
//   node scripts/build-listing-disclosures.mjs          update the page
//   node scripts/build-listing-disclosures.mjs --check  exit 1 if it is out of date

import { readFileSync, writeFileSync } from "node:fs";
import * as carServices from "./lib/car-services.mjs";
import * as homeEnergy from "./lib/home-energy.mjs";
import { fillMarkers, liveListings, todayIso } from "./lib/listings.mjs";

const path = "how-we-make-money.html";
const file = new URL(`../${path}`, import.meta.url);
const html = readFileSync(file, "utf8");
let out = html;
for (const [name, kind] of Object.entries({ "car-services": carServices, "home-energy": homeEnergy })) {
  const live = liveListings(kind.loadListings(), todayIso());
  out = fillMarkers(out, name, kind.disclosureHtml(live), path);
  console.log(`${name}: ${live.length} live listing(s)`);
}

if (out !== html && process.argv.includes("--check")) {
  console.error(`${path}: listing disclosures are out of date. Run node scripts/build-listing-disclosures.mjs`);
  process.exit(1);
}
if (out !== html) writeFileSync(file, out);
console.log(`${path}: ${out === html ? "no changes" : "updated"}`);
