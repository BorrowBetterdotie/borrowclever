// scripts/lib/listings.mjs
// Rules shared by every kind of company listing (One Stop Shops, car services):
// nothing is published until the company has approved its wording, listings come
// off after their last day, and they are alphabetical and labelled.

import { esc } from "./rate-facts.mjs";

const PLACEMENTS = ["free-trial", "paid"];

const isDate = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
const isHttps = (s) => { try { return new URL(s).protocol === "https:"; } catch { return false; } };

/**
 * Throws, naming the entry, if any listing is incomplete or malformed.
 * `prefix` starts every slug, `extra(l, fail)` checks fields only this kind of
 * listing has, and `dates` names any further dates an approved entry needs.
 */
export function validateListings(listings, { file, prefix, extra = () => {}, dates = [] }) {
  const seen = new Set();
  for (const l of listings) {
    const fail = (why) => { throw new Error(`${file}: ${l.slug || l.name || "entry"}: ${why}`); };
    if (!new RegExp(`^${prefix}[a-z0-9-]+$`).test(l.slug || "")) fail(`slug must look like "${prefix}company-name"`);
    if (seen.has(l.slug)) fail("duplicate slug");
    seen.add(l.slug);
    if (!l.name?.trim()) fail("name is missing");
    if (!isHttps(l.url)) fail("url must be a full https address");
    if (!Array.isArray(l.services) || !l.services.length) fail("services is empty");
    if (!PLACEMENTS.includes(l.placement)) fail(`placement must be ${PLACEMENTS.join(" or ")}`);
    extra(l, fail);
    if (l.approvedOn == null) continue; // a draft: dates are filled in on approval
    for (const k of ["approvedOn", ...dates, "startsOn", "endsOn"]) if (!isDate(l[k])) fail(`${k} must be a YYYY-MM-DD date`);
    if (l.endsOn < l.startsOn) fail("endsOn is before startsOn");
    if (l.startsOn < l.approvedOn) fail("startsOn is before approvedOn");
  }
  return listings;
}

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
export const toGoEntries = (listings, { prefix, category }) =>
  listings.filter((l) => l.approvedOn).map((l) => ({
    slug: l.slug, lender: l.slug.slice(prefix.length), category, product: l.placement, name: l.name, url: l.url,
  }));

/** The counted link and the free/paid label at the foot of a listing card. */
export const visitLine = (l) =>
  `<a href="/go/${l.slug}" target="_blank" rel="${l.placement === "paid" ? "sponsored " : ""}nofollow noopener noreferrer">Visit ${esc(l.name)}</a> <span class="oss-tag">${l.placement === "paid" ? "Paid listing" : "Free trial listing"}</span>`;

/** One sentence for how-we-make-money.html on who, if anyone, is paying. */
export function payingSentence(live) {
  const paid = live.filter((l) => l.placement === "paid");
  return paid.length ? `${paid.length === 1 ? "One company currently pays" : `${paid.length} companies currently pay`} for a listing: ${paid.map((l) => esc(l.name)).join(", ")}.`
    : live.length ? "All of the current listings are free trials, so no company is paying for one."
    : "No company is listed or paying for a listing at the moment.";
}

/** Replaces what sits between a page's <!-- bc:name:start/end --> markers. */
export function fillMarkers(html, name, body, path) {
  const start = `<!-- bc:${name}:start -->`, end = `<!-- bc:${name}:end -->`;
  if (!html.includes(start) || !html.includes(end)) throw new Error(`${path}: bc:${name} markers are missing`);
  return html.replace(new RegExp(`${start}[\\s\\S]*?${end}`), () => `${start}\n  ${body}\n  ${end}`);
}
