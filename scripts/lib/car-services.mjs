// scripts/lib/car-services.mjs
// Car services listings (data/car-services.json): history checks, inspections
// and home chargers, shown on the car loans page with a disclosure on
// how-we-make-money.html. Kept apart from products.json on purpose, so a
// listing can never end up in a loan table or ranking.

import { readFileSync } from "node:fs";
import { esc } from "./rate-facts.mjs";
import { validateListings, toGoEntries, visitLine, payingSentence } from "./listings.mjs";

export { todayIso, liveListings } from "./listings.mjs";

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

const card = (l) => `    <li class="oss-card">
      <h4>${esc(l.name)}</h4>
      <p><strong>Covers:</strong> ${esc(l.area)}</p>
      <p><strong>Services:</strong> ${esc(l.services.join(", "))}</p>
      <p class="oss-foot">${visitLine(l)}</p>
    </li>`;

const group = ([type, heading], live) => {
  const cards = live.filter((l) => l.type === type);
  return cards.length ? `
  <h3 class="oss-heading">${heading}</h3>
  <ul class="oss-list">
${cards.map(card).join("\n")}
  </ul>` : "";
};

/** Only needed when there are cards to style. */
export const sectionCss = (live) => (live.length ? `.content .oss-heading { font-size: 1rem; font-weight: 700; color: #f0f0f0; margin: 1.75rem 0 0.5rem; }
.content .oss-list { list-style: none; margin: 1rem 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
.content .oss-card { background: #141414; border: 1px solid rgba(255,255,255,0.07); border-radius: 12px; padding: 1.25rem; display: flex; flex-direction: column; overflow-wrap: anywhere; }
.oss-card h4 { font-size: 0.95rem; font-weight: 700; color: #f0f0f0; margin-bottom: 0.5rem; }
.content .oss-card p { font-size: 0.85rem; line-height: 1.6; margin-bottom: 0.4rem; }
.content .oss-card .oss-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem 1rem; margin: auto 0 0; padding-top: 0.6rem; }
.oss-tag { font-size: 0.72rem; font-weight: 600; color: #b0b0b0; border: 1px solid rgba(255,255,255,0.2); border-radius: 999px; padding: 0.15rem 0.6rem; }
.content .oss-note { font-size: 0.85rem; }
@media (max-width: 600px) { .content .oss-list { grid-template-columns: 1fr; } }
` : "");

export function sectionHtml(live) {
  const list = live.length ? `

  <p>The companies below agreed to be listed here. They're in alphabetical order, not ranked, and they aren't the only ones, so compare prices and what each one covers.</p>
${Object.entries(TYPES).map((t) => group(t, live)).join("")}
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
