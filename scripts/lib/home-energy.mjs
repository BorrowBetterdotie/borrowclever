// scripts/lib/home-energy.mjs
// Home energy listings (data/home-energy.json): solar installers and BER
// assessors, shown on the home improvement loans page with a disclosure on
// how-we-make-money.html. Kept apart from products.json on purpose, so a
// listing can never end up in a loan table or ranking.

import { readFileSync } from "node:fs";
import { validateListings, toGoEntries, groupedCards, payingSentence } from "./listings.mjs";

export { todayIso, liveListings, cardCss as sectionCss } from "./listings.mjs";

export const CATEGORY = "home-energy";
const PREFIX = "home-";

const SOLAR_GRANT = "https://www.seai.ie/grants/home-energy-grants/individual-grants/solar-electricity-grant";
const SOLAR_REGISTER = "https://www.seai.ie/grants/find-a-registered-professional/solar-pv-companies";
const BER_REGISTER = "https://ndber.seai.ie/PASS/Assessors/Search.aspx";
const ext = (href, text) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;

// Each listing has one type; cards are grouped under these headings, in this order.
export const TYPES = {
  solar: "Solar panel installers",
  ber: "BER assessors",
};

/**
 * Throws, naming the entry, if any listing is incomplete or malformed. Both
 * trades have an SEAI register, so an approved entry needs the day it was checked.
 */
export const validate = (listings) => validateListings(listings, {
  file: "data/home-energy.json",
  prefix: PREFIX,
  dates: ["registerCheckedOn"],
  extra: (l, fail) => {
    if (!Object.hasOwn(TYPES, l.type)) fail(`type must be one of ${Object.keys(TYPES).join(", ")}`);
    if (!l.area?.trim()) fail("area is missing");
  },
});

export const loadListings = () =>
  validate(JSON.parse(readFileSync(new URL("../../data/home-energy.json", import.meta.url), "utf8")).listings);

export const goEntries = (listings) => toGoEntries(listings, { prefix: PREFIX, category: CATEGORY });

export function sectionHtml(live) {
  const list = live.length ? `

  <p>The companies below agreed to be listed here. They're in alphabetical order, not ranked, and they aren't the only ones. Check that a company is still on SEAI's register before you hire it.</p>
${groupedCards(TYPES, live)}
  <p class="oss-note">Listings don't affect our loan rankings. See <a href="/how-we-make-money.html">how we make money</a>.</p>` : "";
  return `<h2 id="home-energy">Borrowing for solar panels? Check these first</h2>
  <ul>
    <li><strong>Which loans can you use?</strong> The SBCI loans above need a One Stop Shop or Community Project Co-ordinator. If you hire a solar installer yourself, look at a green loan or personal loan instead.</li>
    <li><strong>Is your grant approved?</strong> SEAI has to approve the ${ext(SOLAR_GRANT, "solar grant")} before any work starts.</li>
    <li><strong>Is the installer registered?</strong> SEAI only pays the grant if the company is on its ${ext(SOLAR_REGISTER, "register of solar companies")}. It recommends getting at least four quotes and a written contract.</li>
    <li><strong>Have you allowed for a BER?</strong> You need a Building Energy Rating (BER) after the panels go in to claim the grant. Hire the assessor yourself from ${ext(BER_REGISTER, "SEAI's BER register")}: they have to be independent of your installer.</li>
    <li><strong>Can you cover the full price?</strong> SEAI pays the grant after the work is finished, so ask your installer how much you have to pay before then.</li>
  </ul>${list}`;
}

export const disclosureHtml = (live) => `<h2>Home energy listings</h2>
  <p>Our <a href="/loans-for/home-improvement-loans-ireland.html#home-energy">home improvement loans page</a> can list solar panel installers and BER assessors. ${payingSentence(live)}</p>
  <p>The same rules apply as for One Stop Shops: a free trial first, every listing labelled as free or paid, alphabetical order, and no effect on how loans are ranked.</p>`;
