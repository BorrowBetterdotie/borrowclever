// scripts/check-savings-ccpc.mjs
//
// Checks the AER of every savings product in data/savings.json against CCPC's
// savings comparison tools (ccpc.ie → Compare savings accounts), which read
// from compare.ccpc.ie. Most Irish banks block automated requests to their
// own rate pages, so CCPC is the one source a script can read for them.
//
// Products are matched to CCPC by an explicit table (CCPC_MATCH below), not by
// fuzzy name matching: savings product names overlap too much (AIB lists one
// "Personal Fixed Term Deposit" in every term band). A product with no entry is
// one CCPC doesn't list (fintechs, Raisin's marketplace, Prize Bonds, credit
// unions) and is reported as "check by hand", which doesn't fail the check,
// unless check-savings-pages.mjs reads it from the provider's own page
// (savings-sources.csv), in which case it's reported as read there.
//
// Never writes to data/savings.json — this script only detects and reports.
//
// Run:  node scripts/check-savings-ccpc.mjs
//
// Exit codes: 0 = every matched product agrees with CCPC; 3 = finished, but
// rows need review or CCPC could not be reached (see rates/savings-check-
// <date>.md); anything else = the script itself broke. The fortnightly
// workflow fails only on "anything else".

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fetchCcpcSavings, CCPC_SAVINGS_QUERIES, CCPC_SAVINGS_DEPOSIT } from "./lib/ccpc.mjs";

// savings.json id → [CCPC query, CCPC ProviderName, CCPC ProductName]
export const CCPC_MATCH = {
  "raisin-starter":                     ["instant", "Raisin Bank", "Demand Deposit - Easy access"],
  "bunq-savings":                       ["instant", "bunq", "bunq Free"],
  "moco-savings":                       ["instant", "MoCo", "MoCo EasySaver"],
  "aib-demand-deposit":                 ["instant", "AIB", "Personal Demand Deposit"],
  "ptsb-instant-access":                ["instant", "ptsb", "Online Instant Access"],
  "state-savings-posb-deposit":         ["instant", "Ireland State Savings", "Ordinary Deposit Account"],
  "aib-online-saver":                   ["regular", "AIB", "Online Saver"],
  "boi-super-saver":                    ["regular", "Bank of Ireland", "SuperSaver Account"],
  "ebs-family-savings":                 ["regular", "EBS d.a.c", "Family Savings Account (Fixed)"],
  "ptsb-online-regular-saver":          ["regular", "ptsb", "Online Regular Saver Account (Variable)"],
  "aib-online-notice-7":                ["notice-1-21", "AIB", "Online Notice Deposit 7"],
  "ptsb-32-day-notice":                 ["notice-31-90", "ptsb", "32 Day Notice Account"],
  "boi-31-day-notice":                  ["notice-31-90", "Bank of Ireland", "31 Day Set Notice Account"],
  "boi-advantage-fixed-term":           ["fixed-7-12", "Bank of Ireland", "Advantage 12 Month Fixed Term Account 25% Access"],
  "aib-fixed-term-1yr":                 ["fixed-7-12", "AIB", "Personal Fixed Term Deposit"],
  "ptsb-fixed-term-1yr":                ["fixed-7-12", "ptsb", "1 Year Fixed Term Deposit"],
  "state-savings-bond-3yr":             ["fixed-25-36", "Ireland State Savings", "Savings Bonds (DIRT free)"],
  "state-savings-certificate-5yr":      ["fixed-37-plus", "Ireland State Savings", "Savings Certificates (DIRT free)"],
  "state-savings-solidarity-bond-10yr": ["fixed-37-plus", "Ireland State Savings", "10 Year National Solidarity Bonds (DIRT free)"],
};

const norm = (s) => String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
const ratesEqual = (a, b) => a != null && b != null && Math.abs(Number(a) - Number(b)) < 0.005;

export function compareSavings(products, ccpcByQuery, readFromProviderPage = new Set()) {
  const rows = [];
  for (const p of products) {
    const m = CCPC_MATCH[p.id];
    const base = { id: p.id, lender: p.lender, product: p.product, ours: p.aer };
    if (!m && readFromProviderPage.has(p.id)) { rows.push({ ...base, status: "PROVIDER_PAGE", detail: "CCPC doesn't list this product: read from the provider's page instead, see rates/savings-pages-<date>.md" }); continue; }
    if (!m) { rows.push({ ...base, status: "NOT_ON_CCPC", detail: "CCPC doesn't list this product: check it on the provider's page" }); continue; }
    const [query, provider, productName] = m;
    const res = ccpcByQuery[query];
    if (!res?.ok) { rows.push({ ...base, status: "CCPC_UNAVAILABLE", detail: `CCPC ${query} query failed: ${res?.runStatus ?? "not run"} ${res?.detail ?? ""}`.trim() }); continue; }
    const hit = res.data.find((x) => norm(x.ProviderName) === norm(provider) && norm(x.ProductName) === norm(productName));
    if (!hit) { rows.push({ ...base, status: "MISSING_ON_CCPC", detail: `CCPC's ${query} list no longer has "${provider} | ${productName}": renamed, withdrawn, or moved band` }); continue; }
    if (ratesEqual(hit.Rate, p.aer)) rows.push({ ...base, ccpc: hit.Rate, status: "CONFIRMED" });
    else rows.push({ ...base, ccpc: hit.Rate, status: "CHANGED", detail: `CCPC shows ${hit.Rate}%, savings.json has ${p.aer ?? "—"}%` });
  }
  return rows;
}

function report(date, rows) {
  const fmt = (v) => (v == null ? "—" : `${v}%`);
  const table = (list, cols) => list.length === 0 ? "" :
    `| Product | Ours | CCPC | ${cols} |\n|---|---|---|---|\n` +
    list.map((r) => `| ${r.lender}: ${r.product} (\`${r.id}\`) | ${fmt(r.ours)} | ${fmt(r.ccpc)} | ${r.detail ?? ""} |`).join("\n") + "\n\n";
  const by = (s) => rows.filter((r) => r.status === s);
  const review = rows.filter((r) => ["CHANGED", "MISSING_ON_CCPC", "CCPC_UNAVAILABLE"].includes(r.status));
  let md = `# Savings check — ${date}\n\n`;
  md += `AERs in data/savings.json checked against CCPC's savings comparison tools (lump sums at €${CCPC_SAVINGS_DEPOSIT.toLocaleString("en-IE")}, regular savers at €500 a month).\n\n`;
  md += `**${by("CONFIRMED").length} confirmed, ${review.length} need review, ${by("NOT_ON_CCPC").length + by("PROVIDER_PAGE").length} not on CCPC (${by("PROVIDER_PAGE").length} of them read from the provider's page).**\n\n`;
  if (by("CHANGED").length) md += `## Rate differs from CCPC\n\nCorrect data/savings.json (and savings.html) or confirm the rate on the provider's own page.\n\n` + table(by("CHANGED"), "Detail");
  if (by("MISSING_ON_CCPC").length) md += `## No longer found on CCPC\n\n` + table(by("MISSING_ON_CCPC"), "Detail");
  if (by("CCPC_UNAVAILABLE").length) md += `## CCPC unavailable\n\n` + table(by("CCPC_UNAVAILABLE"), "Detail");
  if (by("NOT_ON_CCPC").length) md += `## Not on CCPC: check by hand\n\n` + table(by("NOT_ON_CCPC"), "Note");
  if (by("PROVIDER_PAGE").length) md += `## Not on CCPC: read from the provider's page\n\n` + table(by("PROVIDER_PAGE"), "Note");
  if (by("CONFIRMED").length) md += `## Confirmed\n\n` + table(by("CONFIRMED"), "Note");
  return { md, review: review.length };
}

async function main() {
  const date = new Date().toISOString().slice(0, 10);
  const { savings } = JSON.parse(readFileSync(new URL("../data/savings.json", import.meta.url), "utf8"));
  const needed = [...new Set(Object.values(CCPC_MATCH).map(([q]) => q))];
  const ccpcByQuery = {};
  for (const q of needed) ccpcByQuery[q] = await fetchCcpcSavings(q);
  const stale = Object.keys(CCPC_MATCH).filter((id) => !savings.some((p) => p.id === id));
  if (stale.length) throw new Error(`CCPC_MATCH names ids not in data/savings.json: ${stale.join(", ")}`);
  // Products check-savings-pages.mjs reads from the provider's own page.
  const sourcesCsv = readFileSync(new URL("../savings-sources.csv", import.meta.url), "utf8").trim().split(/\r?\n/).slice(1);
  const readFromProviderPage = new Set(sourcesCsv.map((line) => line.split(",")[0].trim()).filter(Boolean));
  const rows = compareSavings(savings, ccpcByQuery, readFromProviderPage);
  const { md, review } = report(date, rows);
  mkdirSync(new URL("../rates/", import.meta.url), { recursive: true });
  writeFileSync(new URL(`../rates/savings-check-${date}.md`, import.meta.url), md);
  const counts = rows.reduce((a, r) => ((a[r.status] = (a[r.status] || 0) + 1), a), {});
  console.log(`Savings check: ${rows.length} products — ` + Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(", "));
  if (review > 0) process.exitCode = 3;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(e); process.exitCode = 1; });
}
