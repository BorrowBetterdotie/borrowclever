// scripts/build-purpose-pages.mjs
// Writes loan-purpose pages under loans-for/, generated from products.json so
// they move with each fortnightly rate check (this replaces the hand-coded
// approach in docs/superpowers/plans/2026-08-12-purpose-loan-pages.md, which
// had July rates baked in).
//
//   loans-for/car-loans-ireland.html
//   loans-for/home-improvement-loans-ireland.html
//
// Only purposes where the data says something specific get a page: a green
// car loan, SBCI energy loans, home-improvement loans and lenders' maximum
// amounts and terms. Wedding/holiday/education pages would just repeat the
// personal-loan table, so they are deliberately not built (thin pages).
//
// Costs are on €10,000 over five years, the band every listed rate is quoted
// for; lenders' loan limits and maximum terms come from each product's notes.
//
// Run:  node scripts/build-purpose-pages.mjs [--check]
// (part of npm run build, and run by the fortnightly rate check)

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { articlePage, table } from "./lib/article-page.mjs";
import { loadData, loanFacts, esc, eur0, pct, money, rateNum, longDate, label } from "./lib/rate-facts.mjs";
import { amortize } from "../lib/amortization.mjs";

const root = new URL("../", import.meta.url);
const check = process.argv.includes("--check");
const data = loadData();
const L = loanFacts(data);
const checked = data.loansData.meta.last_full_review;
const year = checked.slice(0, 4);

const loans = data.products.filter((p) => p.category === "loan" && money(p.costOfCredit));
const byCost = (a, b) => money(a.costOfCredit) - money(b.costOfCredit);
const standard = loans.filter((p) => p.product === "personal" || p.product === "home-improve").sort(byCost);

// "€1k–€75k, up to 84 months" → { min: 1000, max: 75000, months: 84 }
const amt = (s, k) => Number(s.replace(/,/g, "")) * (k ? 1000 : 1);
function limits(p) {
  const m = /€([\d.,]+)(k)?\s*[–-]\s*€([\d.,]+)(k)?,?\s*up to (\d+) months/.exec(p.notes || "");
  return m ? { min: amt(m[1], m[2]), max: amt(m[3], m[4]), months: Number(m[5]) } : null;
}
const fmtLimits = (p) => {
  const l = limits(p);
  return l ? `${eur0(l.max)} · ${l.months / 12 === Math.round(l.months / 12) ? `${l.months / 12} yrs` : `${l.months} mths`}` : "Ask lender";
};
const go = (p) => `<a href="/go/${p.slug}" target="_blank" rel="nofollow noopener noreferrer">Check rate</a>`;
const defaultSub = (p) => p.slug === "revolut-loan-personal" && L.revolutRange ? `Advertised rate; up to ${pct(L.revolutRange.high)} by credit score`
  : /credit union/i.test(p.badge || "") ? "Credit union: members only" : "";
const row = (p, i, sub = defaultSub(p)) => `    <tr${i === 0 ? ' class="best"' : ""}><th scope="row">${esc(label(p))}${sub ? `<span class="sub">${sub}</span>` : ""}</th><td class="num rate">${esc(p.rate)}</td><td class="num">${esc(p.costOfCredit)}</td><td class="num m-hide">${fmtLimits(p)}</td><td class="num">${go(p)}</td></tr>`;
const HEAD = [["Loan"], ["APR", "num"], ["Interest on €10k / 5 yrs", "num"], ["Max amount · term", "num m-hide"], ["", "num"]];
const crumbs = [{ name: "Personal Loans", href: "/loans.html" }];
const related = [{ href: "/loans.html", label: "Compare all personal loan rates" }, { href: "/best/cheapest-personal-loans-ireland.html", label: "The cheapest personal loans in Ireland" }];

// ── Car loans ──────────────────────────────────────────────────────────────
function carPage() {
  const greenCar = loans.find((p) => p.product === "green-car-home");
  const five = amortize(10000, rateNum(L.best.rate), 60), seven = amortize(10000, rateNum(L.best.rate), 84);
  const longest = standard.map((p) => [p, limits(p)]).filter(([, l]) => l).sort((a, b) => b[1].months - a[1].months)[0];
  const body = `
  <div class="pick">
    <div class="pick-label">Cheapest way to borrow for a car, from a bank</div>
    <div class="pick-name">${greenCar ? `${esc(label(greenCar))}, ${esc(greenCar.rate)} APR` : `${esc(label(L.best))}, ${esc(L.best.rate)} APR`}</div>
    <p>${greenCar ? `For an electric or plug-in hybrid car: ${esc(greenCar.costOfCredit)} interest on €10,000 over five years. For any other car, the cheapest standard personal loan we list is ${esc(label(L.best))} at ${esc(L.best.rate)} APR (${esc(L.best.costOfCredit)}).` : `${esc(L.best.costOfCredit)} interest on €10,000 over five years.`}</p>
  </div>

  <h2>Car loans from Irish banks, cheapest first</h2>
  <p>Irish banks don't price a separate "car loan": you borrow on a personal loan, or on a green loan if the car is electric or a plug-in hybrid. Rates are for the €10,000 band; some lenders charge less on bigger loans (see the notes on the <a href="/loans.html">full loan table</a>).</p>
  ${table(HEAD, [greenCar && row(greenCar, 0, "Electric or plug-in hybrid only"), ...standard.map((p, i) => row(p, greenCar ? i + 1 : i))].filter(Boolean))}

  <h2>Loan, PCP or hire purchase?</h2>
  <p>Dealers often offer PCP (personal contract plan) or hire purchase. With both, the finance company owns the car until the last payment, and PCP ends with a large optional final payment. A personal loan makes you the owner from day one, and you can sell the car or clear the loan early. We don't compare PCP or hire purchase deals, so ask the dealer for the APR and total cost of credit and compare them with the table above.</p>

  <h2>How long can you borrow for?</h2>
  <p>${longest ? `The longest term we list is ${longest[1].months} months, at ${esc(longest[0].lenderName)}.` : ""} A longer term lowers the monthly repayment but raises the total interest: €10,000 at ${esc(L.best.rate)} costs ${eur0(five.monthly)} a month and ${eur0(five.totalInterest)} in interest over five years, or ${eur0(seven.monthly)} a month and ${eur0(seven.totalInterest)} over seven. Try other amounts in our <a href="/calculator/">loan calculator</a>.</p>`;
  return articlePage({
    path: "loans-for/car-loans-ireland.html",
    title: `Car Loans Ireland ${year}: Cheapest Bank Loans for a Car Compared`,
    h1: "Car loans in Ireland, compared",
    description: `Every Irish bank loan you can use to buy a car, ranked by total cost.${greenCar ? ` Electric or plug-in hybrid: ${label(greenCar)} at ${greenCar.rate} APR.` : ""} Any car: ${label(L.best)} at ${L.best.rate} APR.`,
    eyebrow: "Car loans",
    sub: `The cheapest ways to borrow for a car from an Irish bank, with the green-car rate, each lender's limits, and how a loan compares with PCP. Rates checked ${longDate(checked)}.`,
    body,
    faqs: [
      { q: "What is the cheapest car loan in Ireland?", a: `${greenCar ? `For an electric or plug-in hybrid, ${label(greenCar)} at ${greenCar.rate} APR. ` : ""}For any car, the cheapest standard personal loan we list is ${label(L.best)} at ${L.best.rate} APR: ${L.best.costOfCredit} in interest on €10,000 over five years. Rates checked ${longDate(checked)}.` },
      { q: "Is a personal loan better than PCP for a car?", a: "A personal loan makes you the owner straight away and has no large final payment; PCP usually has lower monthly payments but you don't own the car unless you make the final payment. Compare the APR and total cost of credit of both before deciding." },
    ],
    crumbs, related, dateIso: checked,
  });
}

// ── Home improvement loans ─────────────────────────────────────────────────
function homePage() {
  const sbci = loans.filter((p) => p.product === "sbci-energy").sort(byCost);
  const green = loans.filter((p) => p.product === "green-personal" || p.product === "green-car-home").sort(byCost);
  const homeImprove = loans.filter((p) => p.product === "home-improve");
  const body = `
  ${sbci[0] ? `<div class="pick">
    <div class="pick-label">Cheapest home-improvement borrowing</div>
    <div class="pick-name">${esc(label(sbci[0]))}, ${esc(sbci[0].rate)} APR</div>
    <p>${esc(sbci[0].costOfCredit)} interest on €10,000 over five years, if you have an SEAI grant and most of the money goes on energy works. Without that, the cheapest standard loan is ${esc(label(L.best))} at ${esc(L.best.rate)} (${esc(L.best.costOfCredit)}).</p>
  </div>` : ""}

  <h2>Energy upgrades with an SEAI grant: SBCI loans</h2>
  <p>The SBCI Home Energy Upgrade loans are government-backed and the cheapest borrowing we list. You need an SEAI grant, and most of the loan must go on qualifying works. See <a href="/guides/seai-green-loan-eligibility.html">who qualifies</a>.</p>
  ${table(HEAD, sbci.map((p, i) => row(p, i, "SEAI grant required")))}

  ${green.length ? `<h2>Green loans without an SEAI grant</h2>
  <p>Banks' own green loans need part of the money to go on energy-efficiency work, but no grant.</p>
  ${table(HEAD, green.map((p, i) => row(p, -1, esc((p.notes || "").split(" / ")[0]))))}` : ""}

  <h2>Any other home improvement: personal loans</h2>
  <p>For a kitchen, extension or anything else, you borrow on a personal loan.${homeImprove.length ? ` ${homeImprove.map((p) => esc(label(p))).join(", ")} ${homeImprove.length === 1 ? "is" : "are"} sold for home improvements, but ${homeImprove.length === 1 ? "it isn't" : "they aren't"} cheaper than the general personal loans below.` : ""} Some lenders lend for up to ten years on bigger amounts, which lowers the monthly repayment but raises the total interest.</p>
  ${table(HEAD, standard.map((p, i) => row(p, i)))}`;
  return articlePage({
    path: "loans-for/home-improvement-loans-ireland.html",
    title: `Home Improvement Loans Ireland ${year}: SBCI, Green and Personal Loans Compared`,
    h1: "Home improvement loans in Ireland, compared",
    description: `Every way to borrow for home improvements from an Irish bank, ranked by total cost.${sbci[0] ? ` With an SEAI grant: ${label(sbci[0])} at ${sbci[0].rate} APR.` : ""} Without: ${label(L.best)} at ${L.best.rate} APR.`,
    eyebrow: "Home improvement loans",
    sub: `SBCI energy-upgrade loans, banks' green loans and personal loans for any home improvement, ranked by what €10,000 over five years costs. Rates checked ${longDate(checked)}.`,
    body,
    faqs: [
      sbci[0] && { q: "What is the cheapest home improvement loan in Ireland?", a: `With an SEAI grant, ${label(sbci[0])} at ${sbci[0].rate} APR (${sbci[0].costOfCredit} on €10,000 over five years). Without a grant, the cheapest standard personal loan we list is ${label(L.best)} at ${L.best.rate} APR. Rates checked ${longDate(checked)}.` },
      { q: "Do I need an SEAI grant for a home energy loan?", a: "For the SBCI Home Energy Upgrade loans, yes, and most of the loan must go on qualifying energy works. Banks' own green loans don't need a grant, but part of the money must go on energy-efficiency improvements." },
    ].filter(Boolean),
    crumbs, related: [...related, { href: "/guides/seai-green-loan-eligibility.html", label: "SEAI green loan eligibility" }], dateIso: checked,
  });
}

// ── Write ──────────────────────────────────────────────────────────────────
mkdirSync(new URL("loans-for/", root), { recursive: true });
const pages = [carPage(), homePage()];
let stale = 0;
for (const { path, html } of pages) {
  const file = new URL(path, root);
  if ((existsSync(file) ? readFileSync(file, "utf8") : "") !== html) {
    stale++;
    if (check) console.log(`purpose page out of date: ${path}`);
    else writeFileSync(file, html);
  }
}
console.log(`purpose pages: ${stale} of ${pages.length} ${check ? "out of date" : "updated"}.`);
if (check && stale) process.exit(1);
