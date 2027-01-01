// scripts/stamp-years.mjs
// Keeps the year in page titles ("Personal Loan Comparison Ireland 2026",
// "Credit Union vs Bank Loan in Ireland: Which Is Cheaper? (2026)") and in the
// footer copyright current, so they don't go stale on 1 January.
//
// Each titled page takes its year from the date its content was last checked,
// never from today's date, so a title never claims a year nobody reviewed:
//   - loans / cards / savings: meta.last_full_review in data/<page>.json
//   - guides: the page's own JSON-LD dateModified
// The phrase is rewritten wherever it appears on the site: the page's own
// <title>, og/twitter tags, JSON-LD and H1, plus links to it from other pages.
//
// The footer copyright ("© 2026 BorrowClever") takes today's year.
//
// Run:  node scripts/stamp-years.mjs [--today YYYY-MM-DD]
// Also called by stamp-verified.mjs (rate-check workflow) for the pages it
// commits.

import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

// Every year-bearing title on the site. `phrases` are regex sources with
// YEAR where the 4-digit year sits; `source` is where that year comes from.
export const TITLES = [
  { source: { data: "loans" }, phrases: ["Personal Loan Comparison Ireland YEAR", "Irish Personal Loan Rates YEAR"] },
  { source: { data: "cards" }, phrases: ["Best Credit Cards in Ireland YEAR", "Irish Credit Card Rates YEAR"] },
  { source: { data: "savings" }, phrases: ["Savings &(?:amp;)? Deposit Account Comparison Ireland YEAR", "Irish Savings &(?:amp;)? Deposit Account Rates YEAR"] },
  { source: { page: "guides/best-credit-card-balance-transfer-ireland.html" },
    phrases: ["Best Balance Transfer Credit Cards in Ireland \\(YEAR\\)"] },
  { source: { page: "guides/credit-card-benefits-ireland.html" },
    phrases: ["Irish Credit Card Benefits Ranked: Which Cards Give You the Most \\(YEAR\\)", "Irish Credit Card Benefits Ranked \\(YEAR\\)"] },
  { source: { page: "guides/credit-union-vs-bank-loan-ireland.html" },
    phrases: ["Credit Union vs Bank Loan in Ireland: Which Is Cheaper\\? \\(YEAR\\)"] },
  { source: { page: "guides/debt-consolidation-loans-ireland.html" },
    phrases: ["Debt Consolidation Loans in Ireland: When They Make Sense \\(YEAR\\)"] },
  { source: { page: "guides/seai-green-loan-eligibility.html" },
    phrases: ["SEAI Green Loan Eligibility Ireland YEAR"] },
];

const COPYRIGHT_RE = /© \d{4} BorrowClever/g;

function yearFor(source) {
  if (source.data) {
    const meta = JSON.parse(readFileSync(path.join(ROOT, "data", `${source.data}.json`), "utf8")).meta;
    const d = meta.last_full_review;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d ?? "")) throw new Error(`data/${source.data}.json: bad last_full_review "${d}"`);
    return d.slice(0, 4);
  }
  const html = readFileSync(path.join(ROOT, source.page), "utf8");
  const m = html.match(/"dateModified": "(\d{4})-\d{2}-\d{2}"/);
  if (!m) throw new Error(`${source.page}: no JSON-LD dateModified to take the title year from`);
  return m[1];
}

// Site pages: every .html outside node_modules, scripts/ and docs/.
export function sitePages() {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(path.join(ROOT, dir))) {
      const rel = dir ? `${dir}/${name}` : name;
      if (/^(node_modules|newsletter-drafts|scripts|docs|worker|\.)/.test(rel)) continue;
      if (statSync(path.join(ROOT, rel)).isDirectory()) walk(rel);
      else if (rel.endsWith(".html")) out.push(rel);
    }
  };
  walk("");
  return out.sort();
}

// Rewrites `files` (paths relative to the repo root) in place. Returns the
// files that changed.
export function stampYears({ files = sitePages(), today = new Date().toISOString().slice(0, 10) } = {}) {
  const rules = [];
  for (const t of TITLES) {
    const year = yearFor(t.source);
    for (const p of t.phrases) {
      const [before, after] = p.split("YEAR");
      rules.push({ re: new RegExp(`(${before})\\d{4}(${after})`, "g"), year });
    }
  }
  const nowYear = today.slice(0, 4);

  const changed = [];
  for (const f of files) {
    const full = path.join(ROOT, f);
    const html = readFileSync(full, "utf8");
    let next = html;
    for (const r of rules) next = next.replace(r.re, `$1${r.year}$2`);
    next = next.replace(COPYRIGHT_RE, `© ${nowYear} BorrowClever`);
    if (next !== html) {
      writeFileSync(full, next);
      changed.push(f);
    }
  }
  return changed;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const i = process.argv.indexOf("--today");
  const today = i > -1 ? process.argv[i + 1] : undefined;
  if (today !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(today)) {
    console.error(`Invalid --today "${today}" — expected YYYY-MM-DD`);
    process.exit(1);
  }
  const changed = stampYears(today ? { today } : {});
  console.log(`[years] ${changed.length ? changed.join(", ") : "no changes"}`);
}
