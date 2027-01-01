// A renovation company must never be published before it has agreed its
// wording, or after its listing ends, and must never reach the loan data.
// "Architect" and "quantity surveyor" are protected titles, so those listings
// need a register check. Shared rules are tested in car-services.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validate, loadListings, liveListings, goEntries, sectionHtml, disclosureHtml } from "./renovation.mjs";

const company = (over = {}) => ({
  slug: "reno-example", name: "Example QS", url: "https://example.com/", type: "surveyor", area: "Nationwide", services: ["Cost plans", "Tender checks"],
  placement: "free-trial", approvedOn: "2027-01-10", registerCheckedOn: "2027-01-09", startsOn: "2027-01-11", endsOn: "2027-04-10", ...over,
});

test("the published data file is valid", () => { loadListings(); });

test("a draft is allowed but not published, and gets no link", () => {
  const draft = company({ approvedOn: null, registerCheckedOn: null });
  validate([draft]);
  assert.deepEqual(liveListings([draft], "2027-02-01"), []);
  assert.deepEqual(goEntries([draft]), []);
});

test("surveyors and architects need a register check, design services don't", () => {
  validate([company()]);
  for (const type of ["surveyor", "architect"]) assert.throws(() => validate([company({ type, registerCheckedOn: undefined })]), /registerCheckedOn/);
  validate([company({ type: "design", name: "Example Plans", services: ["Architectural drawings"], registerCheckedOn: undefined })]);
});

test("a design service can't be described with a protected title", () => {
  for (const s of ["Architect consultations", "Registered architects", "Quantity surveyor advice", "Building surveyors"])
    assert.throws(() => validate([company({ type: "design", services: [s] })]), /protected title/);
});

test("a listing shows from its first day to its last, and its link outlives it", () => {
  const on = (d) => liveListings([company()], d).length;
  assert.deepEqual(["2027-01-10", "2027-01-11", "2027-04-10", "2027-04-11"].map(on), [0, 1, 1, 0]);
  assert.deepEqual(goEntries([company()]), [{ slug: "reno-example", lender: "example", category: "renovation", product: "free-trial", name: "Example QS", url: "https://example.com/" }]);
});

test("each type is listed under its own heading", () => {
  const html = sectionHtml([company({ slug: "reno-abbey", name: "Abbey Design", type: "architect" }), company()]);
  const order = [">Quantity surveyors</h3>", "Example QS", ">Architects</h3>", "Abbey Design"].map((s) => html.indexOf(s));
  assert.ok(order.every((n, i) => n > 0 && (i === 0 || n > order[i - 1])), String(order));
  assert.doesNotMatch(html, /Design advice and drawings/);
});

test("with no listings there is advice but no list, and the disclosure says so", () => {
  assert.match(sectionHtml([]), /id="renovation"/);
  assert.doesNotMatch(sectionHtml([]), /oss-list|agreed to be listed/);
  assert.match(disclosureHtml([]), /No company is listed or paying/);
  assert.match(disclosureHtml([company({ placement: "paid" })]), /One company currently pays for a listing: Example QS/);
});

test("mistakes are refused", () => {
  for (const [over, why] of [[{ slug: "home-example" }, /slug/], [{ type: "builder" }, /type/], [{ area: "" }, /area/], [{ url: "http://example.com" }, /https/]])
    assert.throws(() => validate([company(over)]), why);
});

test("no renovation company is in products.json", () => {
  const products = JSON.parse(readFileSync(new URL("../../products.json", import.meta.url), "utf8"));
  assert.ok(!products.some((p) => p.slug.startsWith("reno-") || p.category === "renovation"));
});
