import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PARSERS, getParser, detectBotProtection, raisinOffers, rateAfter, pageAers, parseCsv, RATE } from "./savings-parsers.mjs";
import { checkProviderPages, checkPublished, uncovered, needsReview, report } from "../check-savings-pages.mjs";
import { CCPC_MATCH, compareSavings } from "../check-savings-ccpc.mjs";

const fixture = (name) => readFileSync(new URL(`./fixtures/savings/${name}`, import.meta.url), "utf8");
const repoFile = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const row = (savings_id, provider) => ({ savings_id, provider });

// ── provider parsers ─────────────────────────────────────────────────────
test("Bunq: headline bonus rate, not the 1.61% base rate or the script blob", () => {
  assert.equal(PARSERS["Bunq"](fixture("bunq.html"), row("bunq-savings", "Bunq")), "3.11");
});

test("MoCo: the AER, not the 0.14% market average", () => {
  assert.equal(PARSERS["MoCo"](fixture("moco.html"), row("moco-savings", "MoCo")), "2.1");
});

test("N26: the Standard-plan rate from the footnote, not the Metal headline", () => {
  assert.equal(PARSERS["N26"](fixture("n26.html"), row("n26-instant-savings", "N26")), "0.3");
});

test("Raisin: Starter Account rate from text and embedded offers", () => {
  assert.equal(PARSERS["Raisin"](fixture("raisin-demand.html"), row("raisin-starter", "Raisin")), "3.21");
});

test("Raisin: best 1-year fixed rate among the embedded offers", () => {
  assert.equal(PARSERS["Raisin"](fixture("raisin-deposit.html"), row("raisin-fixed-1yr", "Raisin")), "3.7");
});

test("Raisin: text and embedded offers disagreeing is a parse failure, not a guess", () => {
  const html = fixture("raisin-deposit.html").replace("3.70% AER on 1-year deposit accounts", "3.90% AER on 1-year deposit accounts");
  assert.equal(PARSERS["Raisin"](html, row("raisin-fixed-1yr", "Raisin")), null);
});

test("Raisin: an id with no branch returns null", () => {
  assert.equal(PARSERS["Raisin"](fixture("raisin-deposit.html"), row("raisin-fixed-10yr", "Raisin")), null);
});

test("raisinOffers reads type, term and AER from __NEXT_DATA__", () => {
  const offers = raisinOffers(fixture("raisin-demand.html"));
  assert.equal(offers.length, 3);
  assert.deepEqual(offers[0], { id: "starter-1", productType: "OVERNIGHT", months: 3, aer: "3.21" });
  assert.deepEqual(raisinOffers("<html>no data</html>"), []);
});

test("Bank of Ireland: SuperSaver first-12-months fixed rate", () => {
  assert.equal(PARSERS["Bank of Ireland"](fixture("boi.html"), row("boi-super-saver", "Bank of Ireland")), "3");
});

test("Bank of Ireland: Advantage 12-month term, not the 6- or 18-month rows", () => {
  assert.equal(PARSERS["Bank of Ireland"](fixture("boi.html"), row("boi-advantage-fixed-term", "Bank of Ireland")), "2.4");
});

test("Bank of Ireland: 31-day notice rate", () => {
  assert.equal(PARSERS["Bank of Ireland"](fixture("boi.html"), row("boi-31-day-notice", "Bank of Ireland")), "1");
});

test("parsers return null on a page that lacks their wording", () => {
  const other = fixture("moco.html");
  assert.equal(PARSERS["Bunq"](other, row("bunq-savings", "Bunq")), null);
  assert.equal(PARSERS["N26"](other, row("n26-instant-savings", "N26")), null);
  assert.equal(PARSERS["Bank of Ireland"](other, row("boi-super-saver", "Bank of Ireland")), null);
  assert.equal(PARSERS["Raisin"](other, row("raisin-starter", "Raisin")), null);
});

test("rateAfter returns null when the anchored wording quotes two different rates", () => {
  assert.equal(rateAfter("<p>Earn 2.1% AER</p><p>Earn 2.5% AER</p>", String.raw`Earn ` + RATE + ` AER`), null);
  assert.equal(rateAfter("<p>Earn 2.1% AER</p><p>Earn 2.10% AER</p>", String.raw`Earn ` + RATE + ` AER`), "2.1");
});

// ── bot protection ───────────────────────────────────────────────────────
test("detects Akamai, Cloudflare and Radware challenge pages", () => {
  assert.equal(detectBotProtection(403, fixture("blocked-akamai.html")), "Akamai Access Denied");
  assert.equal(detectBotProtection(403, fixture("blocked-cloudflare.html")), "Cloudflare bot challenge");
  assert.equal(detectBotProtection(200, fixture("blocked-radware.html")), "Radware bot challenge");
});

test("real rate pages aren't mistaken for bot challenges", () => {
  for (const f of ["bunq.html", "moco.html", "n26.html", "boi.html", "raisin-demand.html", "raisin-deposit.html"]) {
    assert.equal(detectBotProtection(200, fixture(f)), null, f);
  }
});

// ── savings.html ─────────────────────────────────────────────────────────
test("pageAers reads each row's AER by its /go/ link, null where none", () => {
  const aers = pageAers(fixture("savings-table.html"));
  assert.equal(aers.get("bunq-savings"), "3.11");
  assert.equal(aers.get("moco-savings"), "2.1");
  assert.equal(aers.get("state-savings-prize-bonds"), null);
});

// ── the check end to end, on fixtures ────────────────────────────────────
const sources = parseCsv(`savings_id,provider,product,source_url
bunq-savings,Bunq,Savings Account,https://bunq.test/
moco-savings,MoCo,Savings,https://moco.test/
n26-instant-savings,N26,Instant Savings,https://n26.test/
boi-super-saver,Bank of Ireland,Super Saver,https://boi.test/
boi-31-day-notice,Bank of Ireland,31 Day Notice,https://boi.test/`);
const savings = { meta: {}, savings: [
  { id: "bunq-savings", lender: "Bunq", product: "Savings Account", aer: 3.11 },
  { id: "moco-savings", lender: "MoCo", product: "Savings", aer: 2.0 },
  { id: "n26-instant-savings", lender: "N26", product: "Instant Savings", aer: 0.3 },
  { id: "boi-super-saver", lender: "Bank of Ireland", product: "Super Saver", aer: 3.0 },
  { id: "boi-31-day-notice", lender: "Bank of Ireland", product: "31 Day Notice", aer: 1.0 },
  { id: "state-savings-prize-bonds", lender: "State Savings", product: "Prize Bonds", aer: null },
] };
const pages = {
  "https://bunq.test/": { html: fixture("bunq.html") },
  "https://moco.test/": { html: fixture("moco.html") },
  "https://n26.test/": { error: "blocked by Cloudflare bot challenge (HTTP 403)" },
  "https://boi.test/": { html: fixture("boi.html") },
};

test("checkProviderPages: OK, CHANGED and UNREACHABLE rows; a shared page is fetched once", async () => {
  const fetched = [];
  const getPage = async (url) => { fetched.push(url); return pages[url]; };
  const { results } = await checkProviderPages({ sources, savings, getPage });
  const by = Object.fromEntries(results.map((r) => [r.id, r]));
  assert.deepEqual(fetched, ["https://bunq.test/", "https://moco.test/", "https://n26.test/", "https://boi.test/"]);
  assert.equal(by["bunq-savings"].status, "OK");
  assert.equal(by["moco-savings"].status, "CHANGED");
  assert.equal(by["moco-savings"].scrapedRate, "2.1");
  assert.equal(by["n26-instant-savings"].status, "UNREACHABLE");
  assert.match(by["n26-instant-savings"].detail, /Cloudflare/);
  assert.equal(by["boi-super-saver"].status, "OK");
  assert.equal(by["boi-31-day-notice"].status, "OK");
  assert.equal(needsReview(results, []), true);
});

test("checkProviderPages: an unparseable page is PARSE_FAILED and keeps the HTML for debugging", async () => {
  const { results, debugPages } = await checkProviderPages({ sources: sources.slice(0, 1), savings, getPage: async () => ({ html: "<html>redesigned</html>" }) });
  assert.equal(results[0].status, "PARSE_FAILED");
  assert.deepEqual(debugPages.map((d) => d.id), ["bunq-savings"]);
});

test("checkProviderPages: all OK and no mismatches doesn't need review", async () => {
  const { results } = await checkProviderPages({ sources: sources.slice(0, 1), savings, getPage: async (u) => pages[u] });
  assert.equal(needsReview(results, []), false);
});

test("checkPublished: savings.html must match data/savings.json, both ways", () => {
  const html = fixture("savings-table.html").replace("</tbody>", `<tr><td><span class="apr">9.99%</span></td><td><a href="/go/not-in-data">x</a></td></tr></tbody>`);
  const by = Object.fromEntries(checkPublished(savings, html).map((f) => [f.id, f.issue]));
  assert.equal(by["bunq-savings"], undefined);
  assert.equal(by["state-savings-prize-bonds"], undefined); // no AER on either side
  assert.match(by["moco-savings"], /savings\.html shows 2\.1%, data\/savings\.json has 2%/);
  assert.match(by["n26-instant-savings"], /no savings\.html row/);
  assert.match(by["not-in-data"], /isn't in data\/savings\.json/);
});

test("uncovered: products read by neither check are the check-by-hand list", () => {
  const manual = uncovered(savings, sources.slice(0, 2), { "boi-super-saver": [], "boi-31-day-notice": [] }).map((s) => s.id);
  assert.deepEqual(manual, ["n26-instant-savings", "state-savings-prize-bonds"]);
  const md = report("2026-12-15", [], [], uncovered(savings, sources, {}));
  assert.match(md, /Check by hand[\s\S]*Prize Bonds/);
});

test("check-savings-ccpc: products read from a provider page aren't listed as check-by-hand", () => {
  const rows = compareSavings(savings.savings.slice(0, 3), {}, new Set(["n26-instant-savings"]));
  const by = Object.fromEntries(rows.map((r) => [r.id, r.status]));
  assert.equal(by["n26-instant-savings"], "PROVIDER_PAGE");
  assert.equal(by["bunq-savings"], "CCPC_UNAVAILABLE");
});

// ── the repo's own files ─────────────────────────────────────────────────
test("savings-sources.csv: every row is a data/savings.json product with a parser", () => {
  const ids = new Set(JSON.parse(repoFile("data/savings.json")).savings.map((s) => s.id));
  for (const r of parseCsv(repoFile("savings-sources.csv"))) {
    assert.ok(ids.has(r.savings_id), `${r.savings_id} isn't in data/savings.json`);
    assert.ok(getParser(r.provider), `${r.savings_id}: no parser for "${r.provider}"`);
    assert.match(r.source_url, /^https:\/\//, `${r.savings_id}: no source_url`);
  }
});

test("savings-sources.csv puts the CCPC gaps first: N26 and Raisin are read from their own pages", () => {
  const ids = parseCsv(repoFile("savings-sources.csv")).map((r) => r.savings_id);
  for (const id of ["n26-instant-savings", "raisin-starter", "raisin-fixed-1yr"]) assert.ok(ids.includes(id), id);
  assert.equal(CCPC_MATCH["n26-instant-savings"], undefined);
});
