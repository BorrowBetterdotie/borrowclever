// scripts/lib/travel-services.mjs
// Travel listings (data/travel-services.json): airport parking, airport
// coaches, travel agents, tour operators and travel eSIMs, shown on the Aer
// Credit Card guide with a disclosure on how-we-make-money.html. Kept apart
// from products.json on purpose, so a listing can never end up in a card
// table or ranking.

import { readFileSync } from "node:fs";
import { validateListings, toGoEntries, groupedCards, payingSentence } from "./listings.mjs";

export { todayIso, liveListings } from "./listings.mjs";

export const CATEGORY = "travel-service";
const PREFIX = "travel-";

const IAA = "https://www.iaa.ie/travel-trade/consumer";
const COMREG = "https://www.comreg.ie/advice-information/roaming-2/using-your-mobile-within-the-eu/";
const ext = (href, text) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;

// Each listing has one type; cards are grouped under these headings, in this order.
export const TYPES = {
  parking: "Airport parking",
  coach: "Coaches to the airport",
  agent: "Travel agents and tour operators",
  esim: "Travel eSIMs",
};

/**
 * Throws, naming the entry, if any listing is incomplete or malformed. Travel
 * agents and tour operators need a licence, so an approved one needs the day
 * it was checked. Insurance advertising has its own rules, so it can't be listed.
 */
export const validate = (listings) => validateListings(listings, {
  file: "data/travel-services.json",
  prefix: PREFIX,
  dates: (l) => (l.type === "agent" ? ["licenceCheckedOn"] : []),
  extra: (l, fail) => {
    if (!Object.hasOwn(TYPES, l.type)) fail(`type must be one of ${Object.keys(TYPES).join(", ")}`);
    if (!l.area?.trim()) fail("area is missing");
    if (l.services.some((s) => /insurance/i.test(s))) fail("services can't include insurance");
  },
});

export const loadListings = () =>
  validate(JSON.parse(readFileSync(new URL("../../data/travel-services.json", import.meta.url), "utf8")).listings);

export const goEntries = (listings) => toGoEntries(listings, { prefix: PREFIX, category: CATEGORY });

export function sectionHtml(live) {
  const list = live.length ? `

  <p>The companies below agreed to be listed here. They're in alphabetical order, not ranked, and they aren't the only ones. They have no link to your Aer Credit Card benefits.</p>
${groupedCards(TYPES, live)}
  <p class="oss-note">Listings don't affect our card rankings. See <a href="/how-we-make-money.html">how we make money</a>.</p>` : "";
  return `<h2 id="travel-services">Planning a trip before the card ends? Check these first</h2>
  <ul>
    <li><strong>Are your flights confirmed?</strong> Sending the request form isn't a booking. Wait until Aer Lingus confirms your flights before you pay for anything you can't cancel.</li>
    <li><strong>Can you change your parking?</strong> Your dates may move while you wait for your flights, so check what it costs to change or cancel before you book.</li>
    <li><strong>Is your travel agent licensed?</strong> Travel agents and tour operators selling trips abroad need a licence and a bond, which protects your money if they go out of business. Check the ${ext(IAA, "Irish Aviation Authority's list")}.</li>
    <li><strong>Do you need an eSIM?</strong> Probably not in the EU, Norway, Iceland or Liechtenstein, where ${ext(COMREG, "you can use your Irish plan")} at no extra cost, within fair use limits. Check your network's charges before you go to other countries, including the UK, Switzerland and Turkey.</li>
  </ul>${list}`;
}

export const disclosureHtml = (live) => `<h2>Travel listings</h2>
  <p>Our <a href="/guides/aer-credit-card-withdrawal-ireland.html#travel-services">Aer Credit Card guide</a> can list travel companies, such as airport parking, coaches, travel agents and eSIMs. ${payingSentence(live)}</p>
  <p>The same rules apply as for One Stop Shops: a free trial first, every listing labelled as free or paid, alphabetical order, and no effect on how cards are ranked.</p>`;
