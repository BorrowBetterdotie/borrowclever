#!/usr/bin/env node
// scripts/build-listing-disclosures.mjs
// Writes the car services, home energy, renovation and travel disclosures on
// how-we-make-money.html from their files in data/, and the travel section on
// the Aer Credit Card guide, between <!-- bc:name:start/end --> markers. The
// other listings are on the loans-for pages, which build-purpose-pages.mjs
// generates. The fortnightly rate check runs both, so a listing and its
// disclosure change together.
//
//   node scripts/build-listing-disclosures.mjs          update the pages
//   node scripts/build-listing-disclosures.mjs --check  exit 1 if a page is out of date

import { readFileSync, writeFileSync } from "node:fs";
import * as carServices from "./lib/car-services.mjs";
import * as homeEnergy from "./lib/home-energy.mjs";
import * as renovation from "./lib/renovation.mjs";
import * as travelServices from "./lib/travel-services.mjs";
import { fillMarkers, liveListings, todayIso } from "./lib/listings.mjs";

const check = process.argv.includes("--check");
const pages = { "how-we-make-money.html": [], "guides/aer-credit-card-withdrawal-ireland.html": [] };
for (const [name, kind] of Object.entries({ "car-services": carServices, "home-energy": homeEnergy, renovation, "travel-services": travelServices })) {
  const live = liveListings(kind.loadListings(), todayIso());
  pages["how-we-make-money.html"].push([name, kind.disclosureHtml(live)]);
  if (kind === travelServices) pages["guides/aer-credit-card-withdrawal-ireland.html"].push([name, kind.sectionHtml(live)]);
  console.log(`${name}: ${live.length} live listing(s)`);
}

let stale = 0;
for (const [path, parts] of Object.entries(pages)) {
  const file = new URL(`../${path}`, import.meta.url);
  const html = readFileSync(file, "utf8");
  const out = parts.reduce((h, [name, body]) => fillMarkers(h, name, body, path), html);
  if (out === html) continue;
  stale++;
  if (check) console.error(`${path}: listings or disclosures are out of date`);
  else writeFileSync(file, out);
}
if (check && stale) { console.error("Run node scripts/build-listing-disclosures.mjs"); process.exit(1); }
console.log(`listing disclosures: ${stale} page(s) updated`);
