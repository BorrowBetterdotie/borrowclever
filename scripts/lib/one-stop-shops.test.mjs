// A One Stop Shop must never be published before it has agreed its wording, or
// after its listing ends, and must never reach the loan data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validate, loadListings, liveListings, goEntries, sectionHtml, disclosureHtml, COUNTIES } from "./one-stop-shops.mjs";

const shop = (over = {}) => ({
  slug: "oss-example", name: "Example Retrofit", url: "https://example.com/", counties: ["Kerry", "Cork"], services: ["Insulation", "Heat pumps"],
  placement: "free-trial", approvedOn: "2027-01-10", registerCheckedOn: "2027-01-10", startsOn: "2027-01-11", endsOn: "2027-04-10", ...over,
});

test("the published data file is valid", () => { loadListings(); });

test("an unapproved company is not published and gets no link", () => {
  const draft = shop({ approvedOn: null });
  validate([draft]);
  assert.deepEqual(liveListings([draft], "2027-02-01"), []);
  assert.deepEqual(goEntries([draft]), []);
});

test("a listing shows from its first day to its last", () => {
  const on = (d) => liveListings([shop()], d).length;
  assert.deepEqual(["2027-01-10", "2027-01-11", "2027-04-10", "2027-04-11"].map(on), [0, 1, 1, 0]);
  assert.equal(goEntries([shop()]).length, 1, "the link keeps working after it ends");
});

test("listings are alphabetical, paid or not", () => {
  const l = [shop({ name: "Zed", placement: "paid" }), shop({ slug: "oss-a", name: "Abbey" })];
  assert.deepEqual(liveListings(l, "2027-02-01").map((x) => x.name), ["Abbey", "Zed"]);
});

test("labels match the placement", () => {
  const free = sectionHtml([shop()]), paid = sectionHtml([shop({ placement: "paid" })]);
  assert.match(free, /Free trial listing/); assert.doesNotMatch(free, /sponsored/);
  assert.match(paid, /Paid listing/); assert.match(paid, /rel="sponsored nofollow/);
  assert.match(free, /Cork, Kerry/);
  assert.match(sectionHtml([shop({ counties: COUNTIES })]), /Nationwide/);
});

test("with no listings there is no empty list, and the disclosure says so", () => {
  assert.doesNotMatch(sectionHtml([]), /Listed providers/);
  assert.match(disclosureHtml([]), /No company is listed or paying/);
  assert.match(disclosureHtml([shop()]), /free trials/);
  assert.match(disclosureHtml([shop({ placement: "paid" })]), /One company currently pays for a listing: Example Retrofit/);
});

test("company text is escaped", () => {
  assert.doesNotMatch(sectionHtml([shop({ name: "<script>x</script>" })]), /<script>/);
});

test("mistakes are refused", () => {
  for (const [over, why] of [
    [{ slug: "example" }, /slug/], [{ url: "http://example.com" }, /https/], [{ counties: ["Corkk"] }, /unknown county/], [{ services: [] }, /services/],
    [{ placement: "gold" }, /placement/], [{ endsOn: "2027-02-31" }, /endsOn/], [{ endsOn: "2027-01-01" }, /before startsOn/], [{ startsOn: "2027-01-01" }, /before approvedOn/],
    [{ registerCheckedOn: undefined }, /registerCheckedOn/],
  ]) assert.throws(() => validate([shop(over)]), why);
  assert.throws(() => validate([shop(), shop()]), /duplicate/);
});

test("no One Stop Shop is in products.json", () => {
  const products = JSON.parse(readFileSync(new URL("../../products.json", import.meta.url), "utf8"));
  assert.ok(!products.some((p) => p.slug.startsWith("oss-") || p.category === "one-stop-shop"));
});
