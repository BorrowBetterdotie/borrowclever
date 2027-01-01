// scripts/lib/renovation.mjs
// Renovation listings (data/renovation.json): quantity surveyors, architects
// and home design services, shown on the home improvement loans page with a
// disclosure on how-we-make-money.html. Kept apart from products.json on
// purpose, so a listing can never end up in a loan table or ranking.

import { readFileSync } from "node:fs";
import { validateListings, toGoEntries, groupedCards, payingSentence } from "./listings.mjs";

export { todayIso, liveListings, cardCss as sectionCss } from "./listings.mjs";

export const CATEGORY = "renovation";
const PREFIX = "reno-";

const PLANNING = "https://www.citizensinformation.ie/en/housing/planning-permission/planning-permission-for-altering-a-house/";
const RIAI = "https://www.riai.ie/work-with-an-architect/register-of-architects";
const SCSI = "https://scsi.ie/the-register/check-the-register/is-your-qs-registered/";
const ext = (href, text) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;

// Each listing has one type; cards are grouped under these headings, in this order.
export const TYPES = {
  surveyor: "Quantity surveyors",
  architect: "Architects",
  design: "Design advice and drawings",
};

/**
 * Throws, naming the entry, if any listing is incomplete or malformed. The
 * Building Control Act 2007 reserves "architect", "quantity surveyor" and
 * "building surveyor" for people on a register. So an approved surveyor or
 * architect needs the day it was checked, and a design service can't use them.
 */
export const validate = (listings) => validateListings(listings, {
  file: "data/renovation.json",
  prefix: PREFIX,
  dates: (l) => (l.type === "design" ? [] : ["registerCheckedOn"]),
  extra: (l, fail) => {
    if (!Object.hasOwn(TYPES, l.type)) fail(`type must be one of ${Object.keys(TYPES).join(", ")}`);
    if (!l.area?.trim()) fail("area is missing");
    if (l.type === "design" && [l.name, ...l.services].some((s) => /\barchitects?\b|\bsurveyors?\b/i.test(s))) fail("a design listing can't use a protected title (architect or surveyor)");
  },
});

export const loadListings = () =>
  validate(JSON.parse(readFileSync(new URL("../../data/renovation.json", import.meta.url), "utf8")).listings);

export const goEntries = (listings) => toGoEntries(listings, { prefix: PREFIX, category: CATEGORY });

export function sectionHtml(live) {
  const list = live.length ? `

  <p>The companies below agreed to be listed here. They're in alphabetical order, not ranked, and they aren't the only ones. Check that an architect or quantity surveyor is still registered before you hire them.</p>
${groupedCards(TYPES, live)}
  <p class="oss-note">Listings don't affect our loan rankings. See <a href="/how-we-make-money.html">how we make money</a>.</p>` : "";
  return `<h2 id="renovation">Planning an extension or renovation? Check these first</h2>
  <ul>
    <li><strong>Do you know the full cost?</strong> Get the work priced before you decide how much to borrow. Include professional fees, fittings and some extra for surprises. A quantity surveyor can estimate it for you.</li>
    <li><strong>Do you need planning permission?</strong> Often not for a rear extension of up to 45 square metres, but that includes any earlier extensions and ${ext(PLANNING, "other conditions apply")}. Check with your local authority before you start.</li>
    <li><strong>Are they registered?</strong> Only registered people can call themselves an architect or quantity surveyor. Check the ${ext(RIAI, "register of architects")} or the ${ext(SCSI, "register of quantity surveyors")}.</li>
    <li><strong>When will you have to pay?</strong> Agree a payment plan with your builder before you take out the loan. Interest starts once you draw the money down, even if the work hasn't begun.</li>
  </ul>${list}`;
}

export const disclosureHtml = (live) => `<h2>Renovation listings</h2>
  <p>Our <a href="/loans-for/home-improvement-loans-ireland.html#renovation">home improvement loans page</a> can list quantity surveyors, architects and home design services. ${payingSentence(live)}</p>
  <p>The same rules apply as for One Stop Shops: a free trial first, every listing labelled as free or paid, alphabetical order, and no effect on how loans are ranked.</p>`;
