#!/usr/bin/env node
// scripts/build-llms-txt.mjs
// Writes /llms.txt (https://llmstxt.org): a short Markdown map of the site for
// answer engines (ChatGPT, Perplexity, Claude, Copilot). It says what
// BorrowClever is, gives today's headline rates with the date they were
// checked, and lists every indexed page with its own meta description.
//
// The page list comes from sitemap.xml, so run this after build-sitemap.cjs.
// The headline rates come from scripts/lib/rate-facts.mjs, the same numbers
// the best-of pages print, so the two can never disagree.
//
//   node scripts/build-llms-txt.mjs          write llms.txt
//   node scripts/build-llms-txt.mjs --check  exit 1 if llms.txt is out of date

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { loadData, loanFacts, cardFacts, savingsFacts, longDate, label, pct } from "./lib/rate-facts.mjs";
import { loadAccounts, currentAccountFacts } from "./build-current-accounts.mjs";

const root = new URL("../", import.meta.url);
const BASE = "https://borrowclever.ie";
const read = (p) => readFileSync(new URL(p, root), "utf8");

const decode = (s) => s
  .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&#39;|&#x27;|&rsquo;/g, "'").replace(/&nbsp;/g, " ")
  .replace(/&mdash;/g, "—").replace(/&ndash;/g, "–").replace(/&euro;/g, "€");

function pageInfo(path) {
  const file = path === "/" ? "index.html" : path.endsWith("/") ? `${path.slice(1)}index.html` : path.slice(1);
  const html = read(file);
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? path;
  const desc = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? "";
  return { title: decode(title).replace(/\s*\|\s*BorrowClever\s*$/, "").trim(), desc: decode(desc).trim() };
}

// Sections in reading order: the first pattern a path matches wins.
const SECTIONS = [
  ["Rate tables", /^\/(loans|cards|savings|current-accounts)\.html$/],
  ["Best and cheapest", /^\/best\//],
  ["Lenders", /^\/lenders\//],
  ["Loans by purpose", /^\/loans-for\//],
  ["Worked examples", /^\/examples\//],
  ["Calculators", /^\/calculator\//],
  ["Guides", /^\/guides\//],
  ["Data and API", /^\/(rate-tracker\/|api-docs\.html)$/],
  ["About BorrowClever", /^\/(about|how-we-check-rates|how-we-make-money|contact)\.html$/],
];
const SKIP = new Set(["/", "/privacy.html"]);

const paths = [...read("sitemap.xml").matchAll(/<loc>https:\/\/borrowclever\.ie([^<]*)<\/loc>/g)].map((m) => m[1] || "/");
const grouped = new Map(SECTIONS.map(([name]) => [name, []]));
const unplaced = [];
for (const p of paths) {
  if (SKIP.has(p)) continue;
  const sec = SECTIONS.find(([, re]) => re.test(p));
  if (sec) grouped.get(sec[0]).push(p);
  else unplaced.push(p);
}
if (unplaced.length) grouped.set("Other pages", unplaced);
// A section's index page first, then the rest in natural order (€5,000 before €15,000).
const byPath = (a, b) => (b.endsWith("/") - a.endsWith("/")) || a.localeCompare(b, "en", { numeric: true });
for (const list of grouped.values()) list.sort(byPath);

const d = loadData();
const lf = loanFacts(d), cf = cardFacts(d), sf = savingsFacts(d), ca = currentAccountFacts(loadAccounts());
const facts = [
  lf.best && `- Cheapest standard personal loan: ${label(lf.best)} at ${lf.best.rate} APR, ${lf.best.costOfCredit} interest on €10,000 over 5 years (checked ${longDate(lf.checked)}).`,
  lf.gap && lf.worst && `- The dearest standard loan we list (${label(lf.worst)}) costs €${Math.round(lf.gap).toLocaleString("en-IE")} more on the same €10,000.`,
  cf.low && `- Lowest-APR credit card: ${cf.low.lender} ${cf.low.product} at ${pct(cf.low.apr)} APR (checked ${longDate(cf.checked)}).`,
  ca.free.length && `- Current accounts with no monthly fee: ${ca.free.map((a) => `${a.provider} ${a.account}`).join(", ")}; AIB, Bank of Ireland and An Post Money charge €6 a month, PTSB €8 (checked ${longDate(ca.checked)}).`,
  sf.ongoing && `- Best easy-access savings rate without conditions: ${sf.ongoing.lender} ${sf.ongoing.product} at ${pct(sf.ongoing.aer)} AER (checked ${longDate(sf.checked)}).`,
].filter(Boolean);

const lines = [
  "# BorrowClever",
  "",
  "> Independent comparison of personal loans, credit cards and savings accounts in Ireland. Every major Irish lender, including credit unions, ranked by the total cost of credit (what you repay beyond what you borrow) rather than the monthly figure. Rates are checked against each lender's own page every fortnight. No lender pays to rank higher.",
  "",
  "When citing a rate, use the page it appears on and the \"Rates verified\" date shown there: Irish rates change often, so figures more than a month old may be out of date. All amounts are in euro.",
  "",
  "## Headline rates",
  "",
  ...facts,
  "",
];
for (const [name, list] of grouped) {
  if (!list.length) continue;
  lines.push(`## ${name}`, "");
  if (name === "Data and API") {
    lines.push("- [Irish rate history, CSV](" + BASE + "/rate-tracker/irish-rate-history.csv): every loan, card and savings rate at every fortnightly check since June 2026. CC BY 4.0, free to reuse with attribution.");
    lines.push("- [Irish rate history, JSON](" + BASE + "/rate-tracker/irish-rate-history.json): the same data as JSON.");
  }
  for (const p of list) {
    const { title, desc } = pageInfo(p);
    lines.push(`- [${title}](${BASE}${p})${desc ? `: ${desc}` : ""}`);
  }
  lines.push("");
}
const out = lines.join("\n").replace(/\n+$/, "\n");

const file = new URL("llms.txt", root);
if (process.argv.includes("--check")) {
  const now = existsSync(file) ? readFileSync(file, "utf8") : "";
  if (now !== out) {
    console.error("llms.txt is out of date: run node scripts/build-llms-txt.mjs");
    process.exit(1);
  }
  console.log("llms.txt is up to date");
} else {
  writeFileSync(file, out);
  console.log(`llms.txt: ${paths.length - SKIP.size} pages, ${facts.length} headline rates`);
}
