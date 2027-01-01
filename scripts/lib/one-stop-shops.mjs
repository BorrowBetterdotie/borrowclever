// scripts/lib/one-stop-shops.mjs
// One Stop Shop listings (data/one-stop-shops.json): validation, which ones are
// live on a given day, and the HTML for the SEAI guide and the
// how-we-make-money page. Kept apart from products.json on purpose, so a
// listing can never end up in a loan table or ranking.

import { readFileSync } from "node:fs";
import { esc } from "./rate-facts.mjs";

export const CATEGORY = "one-stop-shop";
export const REGISTER_URL = "https://www.seai.ie/grants/find-a-registered-professional/one-stop-shop-providers";

export const COUNTIES = ["Carlow", "Cavan", "Clare", "Cork", "Donegal", "Dublin", "Galway", "Kerry", "Kildare", "Kilkenny", "Laois", "Leitrim", "Limerick", "Longford", "Louth", "Mayo", "Meath", "Monaghan", "Offaly", "Roscommon", "Sligo", "Tipperary", "Waterford", "Westmeath", "Wexford", "Wicklow"];
const PLACEMENTS = ["free-trial", "paid"];

const isDate = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
const isHttps = (s) => { try { return new URL(s).protocol === "https:"; } catch { return false; } };

/** Throws, naming the entry, if any listing is incomplete or malformed. */
export function validate(listings) {
  const seen = new Set();
  for (const l of listings) {
    const fail = (why) => { throw new Error(`data/one-stop-shops.json: ${l.slug || l.name || "entry"}: ${why}`); };
    if (!/^oss-[a-z0-9-]+$/.test(l.slug || "")) fail('slug must look like "oss-company-name"');
    if (seen.has(l.slug)) fail("duplicate slug");
    seen.add(l.slug);
    if (!l.name?.trim()) fail("name is missing");
    if (!isHttps(l.url)) fail("url must be a full https address");
    if (!Array.isArray(l.counties) || !l.counties.length) fail("counties is empty");
    const unknown = l.counties.filter((c) => !COUNTIES.includes(c));
    if (unknown.length) fail(`unknown county: ${unknown.join(", ")}`);
    if (!Array.isArray(l.services) || !l.services.length) fail("services is empty");
    if (!PLACEMENTS.includes(l.placement)) fail(`placement must be ${PLACEMENTS.join(" or ")}`);
    if (l.approvedOn == null) continue; // a draft: dates are filled in on approval
    for (const k of ["approvedOn", "registerCheckedOn", "startsOn", "endsOn"]) if (!isDate(l[k])) fail(`${k} must be a YYYY-MM-DD date`);
    if (l.endsOn < l.startsOn) fail("endsOn is before startsOn");
    if (l.startsOn < l.approvedOn) fail("startsOn is before approvedOn");
  }
  return listings;
}

export const loadListings = () =>
  validate(JSON.parse(readFileSync(new URL("../../data/one-stop-shops.json", import.meta.url), "utf8")).listings);

/** Today's date in Ireland, YYYY-MM-DD. */
export const todayIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Dublin" }).format(new Date());

/** Approved listings running on `today` (endsOn is the last day shown), A to Z. */
export const liveListings = (listings, today) =>
  listings
    .filter((l) => l.approvedOn && l.approvedOn <= today && l.startsOn <= today && today <= l.endsOn)
    .sort((a, b) => a.name.localeCompare(b.name, "en-IE"));

/**
 * Worker /go/ entries: every approved listing, including ended ones, so an old
 * link still reaches the company instead of the homepage.
 */
export const goEntries = (listings) =>
  listings.filter((l) => l.approvedOn).map((l) => ({
    slug: l.slug, lender: l.slug.slice(4), category: CATEGORY, product: l.placement, name: l.name, url: l.url,
  }));

const counties = (l) => (l.counties.length === COUNTIES.length ? "Nationwide" : [...l.counties].sort().join(", "));

const card = (l) => `    <li class="oss-card">
      <h3>${esc(l.name)}</h3>
      <p><strong>Covers:</strong> ${esc(counties(l))}</p>
      <p><strong>Services:</strong> ${esc(l.services.join(", "))}</p>
      <p class="oss-foot"><a href="/go/${l.slug}" target="_blank" rel="${l.placement === "paid" ? "sponsored " : ""}nofollow noopener noreferrer">Visit ${esc(l.name)}</a> <span class="oss-tag">${l.placement === "paid" ? "Paid listing" : "Free trial listing"}</span></p>
    </li>`;

export function sectionHtml(live) {
  const register = `<a href="${REGISTER_URL}" target="_blank" rel="noopener noreferrer">SEAI's register of One Stop Shops</a>`;
  const list = live.length ? `

  <h3 class="oss-heading">Listed providers</h3>
  <p>These companies agreed to be listed here. They're in alphabetical order, not ranked, and this isn't every provider. Each was on SEAI's register when we listed it, so check the register again before you sign anything.</p>
  <ul class="oss-list">
${live.map(card).join("\n")}
  </ul>
  <p class="oss-note">Listings don't affect our loan rankings. See <a href="/how-we-make-money.html">how we make money</a>. SEAI doesn't endorse BorrowClever or these listings.</p>` : "";
  return `<h2 id="one-stop-shops">How do you find a One Stop Shop?</h2>

  <p>A One Stop Shop manages the whole upgrade for you, from the first home assessment to the grant paperwork and the building work. ${register} shows every registered company and the counties each one covers.</p>

  <p>Talk to more than one before you choose, and ask each of them:</p>

  <ul>
    <li>Do you cover my county, and when could you start?</li>
    <li>What does the home assessment cost, and do I get that back if I go ahead?</li>
    <li>Will the planned works improve my BER by at least 20%, as the SBCI loan requires?</li>
    <li>What is the full price, and how much is left for me to pay after the SEAI grants?</li>
    <li>When will I have the signed Home Energy Summary Report that the lender needs?</li>
  </ul>${list}`;
}

export function disclosureHtml(live) {
  const paid = live.filter((l) => l.placement === "paid");
  const now = paid.length ? `${paid.length === 1 ? "One company currently pays" : `${paid.length} companies currently pay`} for a listing: ${paid.map((l) => esc(l.name)).join(", ")}.`
    : live.length ? "All of the current listings are free trials, so no company is paying for one."
    : "No company is listed or paying for a listing at the moment.";
  return `<h2>One Stop Shop listings</h2>
  <p>Our <a href="/guides/seai-green-loan-eligibility.html#one-stop-shops">SEAI green loan guide</a> can list One Stop Shops, the companies that manage home energy upgrades. ${now}</p>
  <p>We offer companies a free trial, and may charge for listings after that. Every listing is labelled as free or paid, and they appear in alphabetical order. They're kept apart from our loan tables and have no effect on how loans are ranked.</p>`;
}

