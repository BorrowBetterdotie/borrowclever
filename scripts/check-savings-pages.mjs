// scripts/check-savings-pages.mjs
// Reads savings AERs from the providers' own rate pages, the savings
// counterpart of check-rates.mjs's lender-page scraper. It runs alongside
// check-savings-ccpc.mjs, which checks data/savings.json against CCPC and
// stays the only CCPC path for savings; this script never calls CCPC.
//
// savings-sources.csv lists the products whose provider page can be read: N26
// and Raisin (not on CCPC), bunq and MoCo, and three Bank of Ireland accounts
// (on CCPC too, so they get two independent sources). AIB, PTSB, EBS,
// statesavings.ie, Trading212 and Revolut block automated requests, and Trade
// Republic renders its rates with JavaScript, so they aren't listed: the CCPC
// check covers what it can and the rest are checked by hand. A provider page
// that starts serving a bot challenge is reported as UNREACHABLE, never worked
// around.
//
// It also checks what the site shows: the AER on each savings.html row (by
// its /go/<id> link) must match data/savings.json, and it lists every
// data/savings.json product that neither this script nor CCPC_MATCH in
// check-savings-ccpc.mjs covers, to be checked by hand.
//
// Deterministic, no LLM, and it never writes data/savings.json or savings.html.
//
// Run:  node scripts/check-savings-pages.mjs
// Writes rates/savings-pages-<date>.csv and rates/savings-pages-<date>.md.
//
// Exit codes: 0 = every row OK and savings.html matches the data; 3 =
// finished, but rows need review (CHANGED / PARSE_FAILED / UNREACHABLE, or a
// page/data mismatch); anything else = the script itself broke. The
// fortnightly workflow fails only on "anything else".

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseCsv, ratesEqual, getParser, detectBotProtection, pageAers } from "./lib/savings-parsers.mjs";
import { CCPC_MATCH } from "./check-savings-ccpc.mjs";

const USER_AGENT = "BorrowClever-RateChecker/1.0 (+https://borrowclever.ie)";
const REQUEST_DELAY_MS = 1500;
const FETCH_TIMEOUT_MS = 15000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const aerString = (v) => (v === null || v === undefined || v === "" ? null : String(Number(v)));

// One page fetch: { html } or { error }. A bot challenge counts as unreachable
// even when it comes back with HTTP 200 (Radware's loader page does).
export async function fetchPage(url) {
  let res;
  try {
    res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, redirect: "follow", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  } catch (e) {
    return { error: e && e.name === "TimeoutError" ? "timeout" : (e && e.message) || String(e) };
  }
  const html = await res.text().catch(() => "");
  const bot = detectBotProtection(res.status, html);
  if (bot) return { error: `blocked by ${bot} (HTTP ${res.status})` };
  if (!res.ok) return { error: `HTTP ${res.status}` };
  return { html };
}

// The check itself, with its inputs passed in so tests can run it on
// fixtures: sources = savings-sources.csv rows, savings = data/savings.json,
// getPage(url) = { html } or { error }. Returns { results, debugPages }.
export async function checkProviderPages({ sources, savings, getPage }) {
  const byId = new Map(savings.savings.map((s) => [s.id, s]));
  const pageCache = new Map();
  const results = [];
  const debugPages = [];

  for (const row of sources) {
    const account = byId.get(row.savings_id);
    const r = { id: row.savings_id, provider: row.provider, product: row.product, url: row.source_url, currentRate: account ? aerString(account.aer) : null, scrapedRate: null, status: "", detail: "" };
    results.push(r);
    const parser = getParser(row.provider);

    if (!account) { r.status = "PARSE_FAILED"; r.detail = `"${row.savings_id}" is not in data/savings.json`; continue; }
    if (!parser) { r.status = "PARSE_FAILED"; r.detail = `no parser for provider "${row.provider}"`; continue; }
    if (!row.source_url) { r.status = "PARSE_FAILED"; r.detail = "no source_url in savings-sources.csv"; continue; }

    if (!pageCache.has(row.source_url)) pageCache.set(row.source_url, await getPage(row.source_url));
    const page = pageCache.get(row.source_url);
    if (page.error) { r.status = "UNREACHABLE"; r.detail = page.error; continue; }

    let rate = null;
    try { rate = parser(page.html, row); } catch { rate = null; }
    if (!rate) {
      r.status = "PARSE_FAILED"; r.detail = "parser found no matching rate — raw HTML saved to rates/debug/";
      debugPages.push({ id: row.savings_id, html: page.html });
      continue;
    }
    r.scrapedRate = rate;
    r.status = ratesEqual(rate, r.currentRate) ? "OK" : "CHANGED";
  }
  return { results, debugPages };
}

// savings.html is edited by hand, separately from data/savings.json: the AER
// on each page row must match the data file, and every product must be on the
// page (and nothing on the page missing from the data).
export function checkPublished(savings, savingsHtml) {
  const page = pageAers(savingsHtml);
  const findings = [];
  for (const s of savings.savings) {
    const dataAer = aerString(s.aer);
    const pageAer = page.get(s.id) ?? null;
    let issue = null;
    if (!page.has(s.id)) issue = `no savings.html row links to /go/${s.id}`;
    else if (pageAer !== dataAer && !ratesEqual(pageAer, dataAer)) issue = `savings.html shows ${pageAer ? `${pageAer}%` : "no AER"}, data/savings.json has ${dataAer ? `${dataAer}%` : "none"}`;
    if (issue) findings.push({ id: s.id, provider: s.lender, product: s.product, dataAer, pageAer, issue });
  }
  const ids = new Set(savings.savings.map((s) => s.id));
  for (const [id, aer] of page) {
    if (!ids.has(id)) findings.push({ id, provider: "", product: id, dataAer: null, pageAer: aer, issue: `savings.html links to /go/${id}, which isn't in data/savings.json` });
  }
  return findings;
}

// Products neither check reads: not in savings-sources.csv, not in CCPC_MATCH.
export function uncovered(savings, sources, ccpcMatch = CCPC_MATCH) {
  const pages = new Set(sources.map((s) => s.savings_id));
  return savings.savings.filter((s) => !pages.has(s.id) && !ccpcMatch[s.id]);
}

export function needsReview(results, mismatches) {
  return mismatches.length > 0 || results.some((r) => r.status !== "OK");
}

const csvCell = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export function snapshotCsv(results) {
  const header = "provider,product,savings_id,current_aer,scraped_aer,status,detail";
  return [header, ...results.map((r) => [r.provider, r.product, r.id, r.currentRate ?? "", r.scrapedRate ?? "", r.status, r.detail].map(csvCell).join(","))].join("\n") + "\n";
}

export function report(date, results, mismatches, manual) {
  const pct = (v) => (v ? `${v}%` : "—");
  const ok = results.filter((r) => r.status === "OK");
  const changed = results.filter((r) => r.status === "CHANGED");
  const failed = results.filter((r) => !["OK", "CHANGED"].includes(r.status));
  let md = `# Savings provider-page check — ${date}\n\n`;
  md += `AERs read from the providers' own rate pages, alongside the CCPC check in rates/savings-check-${date}.md.\n\n`;
  md += `**${ok.length} of ${results.length} confirmed on the provider's page, ${changed.length} changed, ${failed.length} unreadable. ${mismatches.length} savings.html / data mismatch${mismatches.length === 1 ? "" : "es"}. ${manual.length} product${manual.length === 1 ? "" : "s"} to check by hand.**\n`;
  if (mismatches.length) {
    md += `\n## savings.html / data mismatches\n\nsavings.html is edited by hand, separately from data/savings.json. Fix whichever is stale.\n\n`;
    md += `| Product | data/savings.json | savings.html | Problem |\n|---|---|---|---|\n`;
    md += mismatches.map((f) => `| ${f.provider}: ${f.product} (\`${f.id}\`) | ${pct(f.dataAer)} | ${pct(f.pageAer)} | ${f.issue} |`).join("\n") + "\n";
  }
  if (changed.length) {
    md += `\n## Rate differs from the provider's page\n\nConfirm on the provider's page before editing data/savings.json and savings.html: the parser may have picked up another plan, term or an intro offer.\n\n`;
    md += `| Product | Ours | Provider page | Page |\n|---|---|---|---|\n`;
    md += changed.map((r) => `| ${r.provider}: ${r.product} (\`${r.id}\`) | ${pct(r.currentRate)} | ${r.scrapedRate}% | ${r.url} |`).join("\n") + "\n";
  }
  if (failed.length) {
    md += `\n## Couldn't read (${[...new Set(failed.map((r) => r.status))].join(" / ")})\n\nCheck these on the provider's page by hand this time, and fix the parser or the URL in savings-sources.csv.\n\n`;
    md += `| Product | Ours | Status | Detail |\n|---|---|---|---|\n`;
    md += failed.map((r) => `| ${r.provider}: ${r.product} (\`${r.id}\`) | ${pct(r.currentRate)} | ${r.status} | ${r.detail} |`).join("\n") + "\n";
  }
  if (manual.length) {
    md += `\n## Check by hand\n\nNeither this check nor the CCPC check reads these. Confirm each on the provider's own page before merging.\n\n`;
    md += `| Product | Ours |\n|---|---|\n`;
    md += manual.map((s) => `| ${s.lender}: ${s.product} (\`${s.id}\`) | ${pct(aerString(s.aer))} |`).join("\n") + "\n";
  }
  if (ok.length) {
    md += `\n## Confirmed on the provider's page\n\n| Product | AER | Page |\n|---|---|---|\n`;
    md += ok.map((r) => `| ${r.provider}: ${r.product} (\`${r.id}\`) | ${r.scrapedRate}% | ${r.url} |`).join("\n") + "\n";
  }
  return md;
}

async function main() {
  const root = new URL("../", import.meta.url);
  const read = (p) => readFileSync(new URL(p, root), "utf8");
  const date = new Date().toISOString().slice(0, 10);
  const sources = parseCsv(read("savings-sources.csv"));
  const savings = JSON.parse(read("data/savings.json"));

  let fetched = 0;
  const getPage = async (url) => {
    if (fetched++ > 0) await sleep(REQUEST_DELAY_MS); // be polite between distinct requests
    return fetchPage(url);
  };

  const { results, debugPages } = await checkProviderPages({ sources, savings, getPage });
  const mismatches = checkPublished(savings, read("savings.html"));
  const manual = uncovered(savings, sources);

  if (debugPages.length) {
    mkdirSync(new URL("rates/debug/", root), { recursive: true });
    for (const d of debugPages) writeFileSync(new URL(`rates/debug/savings-${d.id}-${date}.html`, root), d.html);
  }
  mkdirSync(new URL("rates/", root), { recursive: true });
  writeFileSync(new URL(`rates/savings-pages-${date}.csv`, root), snapshotCsv(results));
  writeFileSync(new URL(`rates/savings-pages-${date}.md`, root), report(date, results, mismatches, manual));

  const count = (s) => results.filter((r) => r.status === s).length;
  console.log(`Savings provider pages: ${results.length} products — ${count("OK")} OK, ${count("CHANGED")} changed, ${count("PARSE_FAILED") + count("UNREACHABLE")} unreadable. ${mismatches.length} savings.html/data mismatch(es). ${manual.length} to check by hand.`);
  if (needsReview(results, mismatches)) process.exitCode = 3; // needs review, not a crash
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error("check-savings-pages.mjs failed:", e && e.message ? e.message : e);
    process.exitCode = 1;
  });
}
