// A travel company must never be published before it has agreed its wording, or
// after its listing ends, and must never reach the card data. Travel agents
// also need a licence check. Shared rules are tested in car-services.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validate, loadListings, liveListings, goEntries, sectionHtml, disclosureHtml } from "./travel-services.mjs";

const company = (over = {}) => ({
  slug: "travel-example", name: "Example Travel", url: "https://example.com/", type: "agent", area: "Nationwide", services: ["City breaks", "Cruises"],
  placement: "free-trial", approvedOn: "2027-01-10", licenceCheckedOn: "2027-01-09", startsOn: "2027-01-11", endsOn: "2027-04-10", ...over,
});

test("the published data file is valid", () => { loadListings(); });

test("a draft is allowed but not published, and gets no link", () => {
  const draft = company({ approvedOn: null, licenceCheckedOn: null });
  validate([draft]);
  assert.deepEqual(liveListings([draft], "2027-02-01"), []);
  assert.deepEqual(goEntries([draft]), []);
});

test("only travel agents and tour operators need a licence check", () => {
  validate([company()]);
  assert.throws(() => validate([company({ licenceCheckedOn: undefined })]), /licenceCheckedOn/);
  for (const type of ["parking", "coach", "esim"]) validate([company({ type, licenceCheckedOn: undefined })]);
});

test("a listing shows from its first day to its last, and its link outlives it", () => {
  const on = (d) => liveListings([company()], d).length;
  assert.deepEqual(["2027-01-10", "2027-01-11", "2027-04-10", "2027-04-11"].map(on), [0, 1, 1, 0]);
  assert.deepEqual(goEntries([company()]), [{ slug: "travel-example", lender: "example", category: "travel-service", product: "free-trial", name: "Example Travel", url: "https://example.com/" }]);
});

test("each type is listed under its own heading", () => {
  const html = sectionHtml([company(), company({ slug: "travel-park", name: "Zed Parking", type: "parking" })]);
  const order = [">Airport parking</h3>", "Zed Parking", ">Travel agents and tour operators</h3>", "Example Travel"].map((s) => html.indexOf(s));
  assert.ok(order.every((n, i) => n > 0 && (i === 0 || n > order[i - 1])), String(order));
  assert.doesNotMatch(html, /Travel eSIMs|Coaches to the airport/);
});

test("with no listings there is advice but no list, and the disclosure says so", () => {
  assert.match(sectionHtml([]), /id="travel-services"/);
  assert.doesNotMatch(sectionHtml([]), /oss-list|agreed to be listed/);
  assert.match(disclosureHtml([]), /No company is listed or paying/);
  assert.match(disclosureHtml([company({ placement: "paid" })]), /One company currently pays for a listing: Example Travel/);
});

test("mistakes are refused", () => {
  for (const [over, why] of [[{ slug: "home-example" }, /slug/], [{ type: "insurer" }, /type/], [{ area: "" }, /area/], [{ url: "http://example.com" }, /https/], [{ services: ["Travel insurance"] }, /insurance/]])
    assert.throws(() => validate([company(over)]), why);
});

test("no travel company is in products.json", () => {
  const products = JSON.parse(readFileSync(new URL("../../products.json", import.meta.url), "utf8"));
  assert.ok(!products.some((p) => p.slug.startsWith("travel-") || p.category === "travel-service"));
});
