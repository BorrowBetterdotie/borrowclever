// scripts/build-amount-examples.mjs
// Worked examples by loan amount: examples/<amount>-euro-loan-ireland.html for
// €5,000, €15,000, €20,000, €25,000 and €30,000 (€10,000 already has its own
// hand-written example).
//
// Irish lenders price by amount, so each page uses the rate each lender
// charges at that amount, from data/loan-bands.json (recorded from the CCPC by
// scripts/fetch-loan-bands.mjs during the fortnightly rate check). That makes
// each page genuinely different: the cheapest lender changes with the amount,
// and the pages show where a lender's rate drops at the next band.
//
// Revolut and First Choice Credit Union aren't in the CCPC bands; they use
// their products.json rate, with Revolut's credit-score range shown.
// Pages are dated by the bands' check date, never today.
//
// Run:  node scripts/build-amount-examples.mjs [--check]
// (part of npm run build, and run by the fortnightly rate check)

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { articlePage, table } from "./lib/article-page.mjs";
import { loadData, loanFacts, esc, eur0, pct, rateNum, longDate } from "./lib/rate-facts.mjs";
import { amortize } from "../lib/amortization.mjs";

const root = new URL("../", import.meta.url);
const check = process.argv.includes("--check");
const data = loadData();
const L = loanFacts(data);
const bands = JSON.parse(readFileSync(new URL("data/loan-bands.json", root), "utf8"));
const dateIso = bands.meta.checked;
const bySlug = new Map(data.products.map((p) => [p.slug, p]));
const AMOUNTS = [5000, 15000, 20000, 25000, 30000];
const amt = (n) => `€${n.toLocaleString("en-IE")}`;

// "€1k–€75k, up to 84 months" in products.json notes → lending limits.
function limits(p) {
  const m = /€([\d.,]+)(k)?\s*[–-]\s*€([\d.,]+)(k)?/.exec(p.notes || "");
  const n = (s, k) => Number(s.replace(/,/g, "")) * (k ? 1000 : 1);
  return m ? { min: n(m[1], m[2]), max: n(m[3], m[4]) } : { min: 0, max: Infinity };
}
const NAMES = {
  "aib-loan-personal": "AIB Personal Loan",
  "boi-loan-personal": "Bank of Ireland Personal Loan",
  "ptsb-loan-personal": "PTSB Personal Loan",
  "anpost-loan-personal": "An Post Money Personal Loan",
  "avant-loan-personal": "Avant Money Personal Loan",
  "cu-loan-average": "Credit union average",
  "revolut-loan-personal": "Revolut Personal Loan",
  "firstchoice-loan-personal": "First Choice Credit Union",
};

// Every loan available at `a`, with its rate there and the top of its band.
function loansAt(a) {
  const rows = [];
  for (const [slug, r] of Object.entries(bands.rates)) {
    if (r[a] === undefined || !bySlug.has(slug)) continue;
    rows.push({ slug, rate: r[a], top: bands.bandTop[slug][a], next: nextBand(slug, a) });
  }
  const rev = bySlug.get("revolut-loan-personal");
  if (rev && a <= limits(rev).max) rows.push({ slug: rev.slug, rate: rateNum(rev.rate), bandText: `Up to ${amt(limits(rev).max)}`, caveat: L.revolutRange ? `Advertised rate; up to ${pct(L.revolutRange.high)} by credit score` : "Rate depends on credit score" });
  const fc = bySlug.get("firstchoice-loan-personal");
  const fcBand = fc && /€([\d.]+)k\s*[–-]\s*€([\d.]+)k/.exec(fc.name);
  if (fc && fcBand && a >= fcBand[1] * 1000 && a <= fcBand[2] * 1000) rows.push({ slug: fc.slug, rate: rateNum(fc.rate), bandText: `${amt(fcBand[1] * 1000)}–${amt(fcBand[2] * 1000)}`, caveat: "Credit union: members only" });
  for (const r of rows) {
    if (r.slug === "cu-loan-average") r.caveat = "Average across credit unions; yours may differ";
    const five = amortize(a, r.rate, 60);
    r.monthly = five.monthly;
    r.interest = five.totalInterest;
  }
  return rows.sort((x, y) => x.interest - y.interest);
}

// The next recorded amount above `a` where this lender's rate is lower.
function nextBand(slug, a) {
  const r = bands.rates[slug];
  const top = bands.bandTop[slug][a];
  const above = bands.meta.amounts.filter((x) => x > a && r[x] !== undefined && r[x] < r[a]);
  return above.length && top < 75000 ? { from: top + 1, rate: r[above[0]] } : null;
}

function amountPage(a) {
  const rows = loansAt(a);
  const standard = rows.filter((r) => r.slug !== "revolut-loan-personal" && r.slug !== "cu-loan-average" && r.slug !== "firstchoice-loan-personal");
  const best = standard[0];
  const worst = standard.at(-1);
  const rev = rows.find((r) => r.slug === "revolut-loan-personal");
  const go = (r) => `<a href="/go/${r.slug}" target="_blank" rel="nofollow noopener noreferrer">Check rate</a>`;
  const band = (r) => r.bandText || (r.top ? `Up to ${amt(r.top)}` : "–");
  const tableRows = rows.map((r) => `    <tr${r === best ? ' class="best"' : ""}><th scope="row">${esc(NAMES[r.slug] || r.slug)}${r.caveat ? `<span class="sub">${esc(r.caveat)}</span>` : ""}</th><td class="num rate">${pct(r.rate)}</td><td class="num m-hide">${eur0(r.monthly)}</td><td class="num">${eur0(r.interest)}</td><td class="num m-hide">${band(r)}</td><td class="num">${go(r)}</td></tr>`);

  // Band thresholds just above this amount.
  // Only nearby thresholds (up to double the amount): a €20,000 band is no use to someone borrowing €5,000.
  const jumps = standard.filter((r) => r.next && r.next.from <= a * 2).map((r) => {
    const more = amortize(r.next.from, r.next.rate, 60);
    return `<li><strong>${esc(NAMES[r.slug])}</strong> charges ${pct(r.rate)} up to ${amt(r.top)} and ${pct(r.next.rate)} from ${amt(r.next.from)}. ${amt(r.next.from)} at ${pct(r.next.rate)} costs ${eur0(more.totalInterest)} in interest, against ${eur0(r.interest)} on ${amt(a)} at ${pct(r.rate)}.</li>`;
  });

  const terms = [36, 60, 84].map((m) => ({ m, ...amortize(a, best.rate, m) }));
  const termRows = terms.map((t) => `    <tr><th scope="row">${t.m / 12} years</th><td class="num">${eur0(t.monthly)}</td><td class="num">${eur0(t.totalInterest)}</td><td class="num">${eur0(t.totalRepayable)}</td></tr>`);
  const gap = worst.interest - best.interest;

  const body = `
  <div class="pick">
    <div class="pick-label">Cheapest ${amt(a)} bank loan over five years</div>
    <div class="pick-name">${esc(NAMES[best.slug])}, ${pct(best.rate)} APR</div>
    <p>${eur0(best.monthly)} a month and ${eur0(best.interest)} in interest. The dearest standard bank loan at this amount, ${esc(NAMES[worst.slug])} at ${pct(worst.rate)}, costs ${eur0(gap)} more.${rev && rev.interest < best.interest ? ` Revolut advertises ${pct(rev.rate)}, but that's the bottom of a range set by your credit score.` : ""}</p>
  </div>

  <h2>Every ${amt(a)} loan, cheapest first</h2>
  <p>${amt(a)} borrowed over five years at the rate each lender charges for this amount. Several lenders charge a different rate at ${amt(10000)}, so this isn't the same order as our <a href="/loans.html">main loan table</a>.</p>
  ${table([["Loan"], ["APR", "num"], ["Monthly", "num m-hide"], ["Total interest", "num"], ["Rate band", "num m-hide"], ["", "num"]], tableRows)}

  ${jumps.length ? `<h2>Where rates drop above ${amt(a)}</h2>
  <p>Some lenders cut their rate once you borrow more. Borrowing more still costs more in total, so it's only worth it if you need the extra money:</p>
  <ul>
    ${jumps.join("\n    ")}
  </ul>` : ""}

  <h2>${amt(a)} over three, five or seven years</h2>
  <p>At ${esc(NAMES[best.slug])}'s ${pct(best.rate)}. A longer term lowers the monthly repayment but costs more in interest.</p>
  ${table([["Term"], ["Monthly", "num"], ["Total interest", "num"], ["Total repaid", "num"]], termRows)}
  <p>Not every lender offers every term. Try other amounts and terms in the <a href="/calculator/">loan calculator</a>.</p>

  <p class="fine">Monthly repayments and interest are calculated from each lender's APR with the standard loan formula, so they may differ slightly from the lender's own quote. Rates by amount are from the CCPC's comparison tool, checked ${longDate(dateIso)}.</p>`;

  const k = a / 1000;
  return articlePage({
    path: `examples/${a}-euro-loan-ireland.html`,
    title: `€${k},000 Loan Ireland: Monthly Repayments and Cheapest Lenders Compared`,
    h1: `A ${amt(a)} loan in Ireland, worked out`,
    description: `What a ${amt(a)} personal loan costs at every Irish lender, at the rate each charges for that amount. Cheapest: ${NAMES[best.slug]} at ${pct(best.rate)}, ${eur0(best.monthly)} a month over five years.`,
    eyebrow: `${amt(a)} loan`,
    sub: `Monthly repayments and total interest on ${amt(a)} at every lender we track, using the rate each charges at this amount, not its ${amt(10000)} rate.`,
    body,
    faqs: [
      { q: `What is the cheapest ${amt(a)} loan in Ireland?`, a: `${NAMES[best.slug]} at ${pct(best.rate)} APR: ${eur0(best.monthly)} a month and ${eur0(best.interest)} in interest over five years, at the rate it charges for ${amt(a)}.` },
      { q: `How much is a ${amt(a)} loan per month?`, a: `At ${pct(best.rate)} APR, the cheapest bank rate for this amount, ${eur0(terms[0].monthly)} a month over three years, ${eur0(terms[1].monthly)} over five years or ${eur0(terms[2].monthly)} over seven years.` },
    ],
    crumbs: [{ name: "Personal Loans", href: "/loans.html" }],
    related: [
      { href: "/loans.html", label: "Compare all personal loan rates" },
      { href: "/examples/10000-loan-5-years-bank-vs-credit-union-vs-avant.html", label: "A €10,000 loan, worked out" },
      { href: "/calculator/", label: "Loan calculator" },
    ],
    dateIso,
  });
}

const pages = AMOUNTS.map(amountPage);
let stale = 0;
for (const { path, html } of pages) {
  const file = new URL(path, root);
  if ((existsSync(file) ? readFileSync(file, "utf8") : "") !== html) {
    stale++;
    if (check) console.log(`amount example out of date: ${path}`);
    else writeFileSync(file, html);
  }
}
console.log(`amount examples: ${stale} of ${pages.length} ${check ? "out of date" : "updated"}.`);
if (check && stale) process.exit(1);
