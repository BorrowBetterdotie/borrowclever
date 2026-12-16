// scripts/stamp-content-dates.mjs
// Hand-maintained pages have no data file or generator to date them, so their
// JSON-LD dateModified went stale (homepage said 8 Sep, about 25 Jun). This
// sets it to the date of the last commit that changed the page's content
// (scripts/lib/content-date.cjs), the same date sitemap.xml uses.
//
// api-docs.html and calculator/index.html have no builder that dates them
// either (build-calculator.mjs only refreshes the calculator's script block).
//
// Guides keep their editorial dateModified (it drives the byline and title
// year); loans/cards/savings/rate-tracker/examples are dated by their builders.
//
// Run:  node scripts/stamp-content-dates.mjs [--check]

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { contentLastModified } = require("./lib/content-date.cjs");
const ROOT = fileURLToPath(new URL("..", import.meta.url));

export const PAGES = ["index.html", "about.html", "how-we-make-money.html", "how-we-check-rates.html", "privacy.html", "guides/index.html", "api-docs.html", "calculator/index.html"];

const check = process.argv.includes("--check");
let stale = 0;
for (const page of PAGES) {
  const file = ROOT + page;
  const html = readFileSync(file, "utf8");
  const date = contentLastModified(page);
  const out = html.replace(/"dateModified": "\d{4}-\d{2}-\d{2}"/g, `"dateModified": "${date}"`);
  if (out === html) continue;
  stale++;
  if (check) console.log(`stale dateModified: ${page} (content changed ${date})`);
  else writeFileSync(file, out);
}
console.log(`content dates: ${stale} of ${PAGES.length} pages ${check ? "stale" : "updated"}.`);
if (check && stale) process.exit(1);
