// A car services company must never be published before it has agreed its
// wording, or after its listing ends, and must never reach the loan data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validate, loadListings, liveListings, goEntries, sectionHtml, sectionCss, disclosureHtml } from "./car-services.mjs";
import * as oneStopShops from "./one-stop-shops.mjs";

const company = (over = {}) => ({
  slug: "car-example", name: "Example Checks", url: "https://example.com/", type: "history-check", area: "Online", services: ["Finance check", "Write-off check"],
  placement: "free-trial", approvedOn: "2027-01-10", startsOn: "2027-01-11", endsOn: "2027-04-10", ...over,
});

test("the published data file is valid", () => { loadListings(); });

test("an unapproved company is not published and gets no link", () => {
  const draft = company({ approvedOn: null });
  validate([draft]);
  assert.deepEqual(liveListings([draft], "2027-02-01"), []);
  assert.deepEqual(goEntries([draft]), []);
});

test("a listing shows from its first day to its last, and its link outlives it", () => {
  const on = (d) => liveListings([company()], d).length;
  assert.deepEqual(["2027-01-10", "2027-01-11", "2027-04-10", "2027-04-11"].map(on), [0, 1, 1, 0]);
  assert.deepEqual(goEntries([company()]), [{ slug: "car-example", lender: "example", category: "car-service", product: "free-trial", name: "Example Checks", url: "https://example.com/" }]);
});

test("companies are grouped by type and alphabetical within it, paid or not", () => {
  const live = liveListings([
    company({ slug: "car-z", name: "Zed Inspections", type: "inspection", placement: "paid" }),
    company({ slug: "car-a", name: "Abbey Inspections", type: "inspection" }),
    company(),
  ], "2027-02-01");
  const html = sectionHtml(live);
  const order = ["Car history checks", "Example Checks", "Car inspections", "Abbey Inspections", "Zed Inspections"].map((s) => html.indexOf(s));
  assert.ok(order.every((n, i) => n > 0 && (i === 0 || n > order[i - 1])), String(order));
  assert.doesNotMatch(html, /Home chargers for electric cars/, "no heading without a company under it");
});

test("labels match the placement", () => {
  const free = sectionHtml([company()]), paid = sectionHtml([company({ placement: "paid" })]);
  assert.match(free, /Free trial listing/); assert.doesNotMatch(free, /sponsored/);
  assert.match(paid, /Paid listing/); assert.match(paid, /rel="sponsored nofollow/);
});

test("with no listings there is advice but no list, and the disclosure says so", () => {
  assert.match(sectionHtml([]), /id="car-services"/);
  assert.doesNotMatch(sectionHtml([]), /oss-list|agreed to be listed/);
  assert.equal(sectionCss([]), "");
  assert.match(disclosureHtml([]), /No company is listed or paying/);
  assert.match(disclosureHtml([company({ placement: "paid" })]), /One company currently pays for a listing: Example Checks/);
});

test("company text is escaped", () => {
  assert.doesNotMatch(sectionHtml([company({ name: "<script>x</script>", area: "<script>" })]), /<script>/);
});

test("mistakes are refused", () => {
  for (const [over, why] of [
    [{ slug: "oss-example" }, /slug/], [{ url: "http://example.com" }, /https/], [{ type: "dealer" }, /type/], [{ area: " " }, /area/], [{ services: [] }, /services/],
    [{ placement: "gold" }, /placement/], [{ endsOn: "2027-02-31" }, /endsOn/], [{ endsOn: "2027-01-01" }, /before startsOn/], [{ startsOn: "2027-01-01" }, /before approvedOn/],
  ]) assert.throws(() => validate([company(over)]), why);
  assert.throws(() => validate([company(), company()]), /duplicate/);
});

test("no car services company is in products.json, and slugs can't collide with other listings", () => {
  const products = JSON.parse(readFileSync(new URL("../../products.json", import.meta.url), "utf8"));
  assert.ok(!products.some((p) => p.slug.startsWith("car-") || p.category === "car-service"));
  assert.throws(() => oneStopShops.validate([{ slug: "car-example" }]), /slug/);
});
