// scripts/lib/car-services.mjs
// Car services listings (data/car-services.json): history checks, inspections
// and home chargers, shown on the car loans page with a disclosure on
// how-we-make-money.html. Kept apart from products.json on purpose, so a
// listing can never end up in a loan table or ranking.

import { readFileSync } from "node:fs";
import { validateListings, toGoEntries, groupedCards, payingSentence } from "./listings.mjs";

export { todayIso, liveListings, cardCss as sectionCss } from "./listings.mjs";

export const CATEGORY = "car-service";
const PREFIX = "car-";

// Each listing has one type; cards are grouped under these headings, in this order.
export const TYPES = {
  "history-check": "Car history checks",
  inspection: "Car inspections",
  "ev-charger": "Home chargers for electric cars",
};

/** Throws, naming the entry, if any listing is incomplete or malformed. */
export const validate = (listings) => validateListings(listings, {
  file: "data/car-services.json",
  prefix: PREFIX,
  extra: (l, fail) => {
    if (!Object.hasOwn(TYPES, l.type)) fail(`type must be one of ${Object.keys(TYPES).join(", ")}`);
    if (!l.area?.trim()) fail("area is missing");
  },
});

export const loadListings = () =>
  validate(JSON.parse(readFileSync(new URL("../../data/car-services.json", import.meta.url), "utf8")).listings);

export const goEntries = (listings) => toGoEntries(listings, { prefix: PREFIX, category: CATEGORY });

export function sectionHtml(live) {
  const list = live.length ? `

  <p>The companies below agreed to be listed here. They're in alphabetical order, not ranked, and they aren't the only ones, so compare prices and what each one covers.</p>
${groupedCards(TYPES, live)}
  <p class="oss-note">Listings don't affect our loan rankings. See <a href="/how-we-make-money.html">how we make money</a>.</p>` : "";
  return `<h2 id="car-services">What should you check before you buy a used car?</h2>
  <p>A loan gives you the money to pay the seller in full, so do these checks before you hand it over:</p>
  <ul>
    <li><strong>Is there finance owing on it?</strong> If there is, the car could be repossessed even though you've paid the seller. A car history check shows outstanding finance.</li>
    <li><strong>Was it written off or clocked?</strong> A history check can also show past write-offs and the recorded mileage. Compare that with the readings printed on the NCT certificate.</li>
    <li><strong>Is it mechanically sound?</strong> Have a mechanic or automotive engineer look at it before you agree to buy.</li>
    <li><strong>Going electric?</strong> Price a home charger along with the car. SEAI has a <a href="https://www.seai.ie/grants/electric-vehicle-grants/electric-vehicle-home-charger-grant/" target="_blank" rel="noopener noreferrer">home charger grant</a>; check what it covers before you order.</li>
  </ul>
  <p>The CCPC has a full <a href="https://www.ccpc.ie/consumer-advice/cars/buying-a-car" target="_blank" rel="noopener noreferrer">guide to buying a car</a>, including what to ask the seller.</p>${list}`;
}

export const disclosureHtml = (live) => `<h2>Car services listings</h2>
  <p>Our <a href="/loans-for/car-loans-ireland.html#car-services">car loans page</a> can list companies that car buyers may need, such as history checks, inspections and home chargers. ${payingSentence(live)}</p>
  <p>The same rules apply as for One Stop Shops: a free trial first, every listing labelled as free or paid, alphabetical order, and no effect on how loans are ranked.</p>`;
