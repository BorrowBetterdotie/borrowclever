// A home energy company must never be published before it has agreed its
// wording and been found on SEAI's register, or after its listing ends, and
// must never reach the loan data. Shared rules are tested in car-services.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validate, loadListings, liveListings, goEntries, sectionHtml, sectionCss, disclosureHtml } from "./home-energy.mjs";

const company = (over = {}) => ({
  slug: "home-example", name: "Example Solar", url: "https://example.com/", type: "solar", area: "Nationwide", services: ["Solar panels", "Batteries"],
  placement: "free-trial", approvedOn: "2027-01-10", registerCheckedOn: "2027-01-09", startsOn: "2027-01-11", endsOn: "2027-04-10", ...over,
});

test("the published data file is valid", () => { loadListings(); });

test("a draft is allowed but not published, and gets no link", () => {
  const draft = company({ approvedOn: null, registerCheckedOn: null });
  validate([draft]);
  assert.deepEqual(liveListings([draft], "2027-02-01"), []);
  assert.deepEqual(goEntries([draft]), []);
});

test("a company can't be approved without an SEAI register check", () => {
  validate([company()]);
  for (const type of ["solar", "ber"]) assert.throws(() => validate([company({ type, registerCheckedOn: undefined })]), /registerCheckedOn/);
});

test("a listing shows from its first day to its last, and its link outlives it", () => {
  const on = (d) => liveListings([company()], d).length;
  assert.deepEqual(["2027-01-10", "2027-01-11", "2027-04-10", "2027-04-11"].map(on), [0, 1, 1, 0]);
  assert.deepEqual(goEntries([company()]), [{ slug: "home-example", lender: "example", category: "home-energy", product: "free-trial", name: "Example Solar", url: "https://example.com/" }]);
});

test("installers and assessors are listed under separate headings", () => {
  const html = sectionHtml([company({ slug: "home-ber", name: "Abbey BER", type: "ber" }), company()]);
  const order = ["Solar panel installers", "Example Solar", "BER assessors", "Abbey BER"].map((s) => html.indexOf(s));
  assert.ok(order.every((n, i) => n > 0 && (i === 0 || n > order[i - 1])), String(order));
});

test("with no listings there is advice but no list, and the disclosure says so", () => {
  assert.match(sectionHtml([]), /id="home-energy"/);
  assert.doesNotMatch(sectionHtml([]), /oss-list|agreed to be listed/);
  assert.equal(sectionCss([]), "");
  assert.match(disclosureHtml([]), /No company is listed or paying/);
  assert.match(disclosureHtml([company({ placement: "paid" })]), /One company currently pays for a listing: Example Solar/);
});

test("mistakes are refused", () => {
  for (const [over, why] of [[{ slug: "car-example" }, /slug/], [{ type: "builder" }, /type/], [{ area: "" }, /area/], [{ url: "http://example.com" }, /https/]])
    assert.throws(() => validate([company(over)]), why);
});

test("no home energy company is in products.json", () => {
  const products = JSON.parse(readFileSync(new URL("../../products.json", import.meta.url), "utf8"));
  assert.ok(!products.some((p) => p.slug.startsWith("home-") || p.category === "home-energy"));
});
