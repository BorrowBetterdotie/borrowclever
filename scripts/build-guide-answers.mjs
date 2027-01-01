#!/usr/bin/env node
// scripts/build-guide-answers.mjs
// Writes a one-sentence "Short answer" at the top of each guide, between
// <!-- bc:answer:start --> and <!-- bc:answer:end -->. The markers are placed
// as the first thing inside <div class="content"> on the first run.
//
// Answer engines (ChatGPT, Perplexity, Google AI Overviews) lift the first
// clear sentence that answers the page's question, so each guide now opens
// with one instead of background. Every rate and euro figure comes from
// scripts/lib/rate-facts.mjs and data/*.json, so the answers move with each
// fortnightly rate check. If a figure is missing, that guide's answer is left
// as it was rather than printed wrong.
//
//   node scripts/build-guide-answers.mjs          update the guides
//   node scripts/build-guide-answers.mjs --check  exit 1 if any guide is out of date

import { readFileSync, writeFileSync } from "node:fs";
import { loadData, loanFacts, cardFacts, esc, eur0, pct, money, rateNum, longDate, label } from "./lib/rate-facts.mjs";
import { amortize } from "../lib/amortization.mjs";

const root = new URL("../", import.meta.url);
const check = process.argv.includes("--check");
const d = loadData();
const L = loanFacts(d);
const C = cardFacts(d);
const cards = d.cardsData.cards.filter((c) => typeof c.apr === "number");
const cardName = (c) => `${c.lender} ${c.product}`;
const BT_ZERO = /0% on balance transfers(?: & purchases)? for (?:up to )?(\d+) months/i;
const btMonths = (c) => Number(BT_ZERO.exec(c.balanceTransferOffer || "")?.[1] || 0);
const PURCHASE_ZERO = /0% on (?:balance transfers & )?purchases (?:for (?:up to )?(\d+) months|\((\d+) mths\))/i;
const purchaseMonths = (c) => {
  for (const s of [c.balanceTransferOffer, c.notes]) {
    const m = PURCHASE_ZERO.exec(s || "");
    if (m) return Number(m[1] || m[2]);
  }
  return 0;
};
const interest = (rate) => amortize(10000, rate, 60).totalInterest;

// Each answer: plain text (escaped on output), or null to leave the guide alone.
const ANSWERS = {
  "guides/aer-credit-card-withdrawal-ireland.html": () => {
    const aer = cards.find((c) => c.id === "boi-aer");
    if (!aer?.withdrawn) return null;
    return `The Aer Credit Card ends on ${longDate(aer.withdrawn)}. Until then it works as normal. Book your two flights before that date, and before you switch, because the other benefits stop the day you leave. Your Avios are safe.`;
  },

  "guides/best-credit-card-balance-transfer-ireland.html": () => {
    const bt = cards.filter(btMonths).sort((a, b) => btMonths(b) - btMonths(a) || a.apr - b.apr);
    if (!bt.length) return null;
    const [c, next] = bt;
    const within = /within (\d+) days/i.exec(c.balanceTransferOffer)?.[1];
    return `The longest 0% balance transfer in Ireland is ${cardName(c)}: 0% for ${btMonths(c)} months${within ? ` if you move the balance within ${within} days of opening` : ""}, then ${pct(c.apr)} APR.${next ? ` ${cardName(next)} is next, at ${btMonths(next)} months.` : ""} Clear the balance before the offer ends.`;
  },

  "guides/credit-card-benefits-ireland.html": () => {
    const bt = cards.filter(btMonths).sort((a, b) => btMonths(b) - btMonths(a))[0];
    const buy = cards.filter(purchaseMonths).sort((a, b) => purchaseMonths(b) - purchaseMonths(a))[0];
    const cashback = cards.filter((c) => /cash ?back \d/i.test(c.notes || ""));
    if (!bt || !buy) return null;
    return `The most valuable Irish credit card benefits are the 0% windows: ${btMonths(bt)} months on balance transfers with ${cardName(bt)} and ${purchaseMonths(buy)} months on purchases with ${cardName(buy)}.${cashback.length ? ` Ongoing cashback is rare: of the cards we list, only ${cashback.map(cardName).join(" and ")} ${cashback.length === 1 ? "pays" : "pay"} it.` : ""}`;
  },

  "guides/credit-union-vs-bank-loan-ireland.html": () => {
    if (!L.best || !L.creditUnion) return null;
    const { avg, avgCost } = L.creditUnion;
    return `On price, the cheapest bank loan usually wins: ${label(L.best)} at ${L.best.rate} APR costs ${eur0(money(L.best.costOfCredit))} in interest on €10,000 over 5 years, against about ${eur0(avgCost)} at the ${avg.rate} credit-union average. Rates vary, so ask your own credit union for a quote.`;
  },

  "guides/debt-consolidation-loans-ireland.html": () => {
    if (!L.best || !C.interestHigh) return null;
    const card = C.interestHigh;
    const loan = 2000 * rateNum(L.best.rate) / 100;
    return `Consolidating makes sense when the new loan's rate is well below your debts' and you don't stretch the term: Irish card purchase rates reach ${pct(C.rateHigh)}, while ${label(L.best)} is ${L.best.rate}. Each €2,000 of card debt then costs about ${eur0(loan)} a year in interest instead of ${eur0(card)}.`;
  },

  // Budget 2027 facts, not rates: fixed text until the Finance Act changes them.
  "guides/irish-investment-account-explained.html": () =>
    "The Irish Investment Account opens on 1 July 2027. You can pay in up to €12,000 a year, the first €50,000 of account value is tax-free, and above that you pay a flat 1% a year on the value, not on your profits.",

  "guides/representative-apr-explained-ireland.html": () => {
    if (!C.low || !C.high) return null;
    return `Representative APR is the annual rate on a €1,500 balance repaid over 12 months, with the €30 government stamp duty included, so Irish cards are compared on the same basis. Irish cards currently range from ${pct(C.low.apr)} (${cardName(C.low)}) to ${pct(C.high.apr)}.`;
  },

  "guides/seai-green-loan-eligibility.html": () => {
    const sbci = d.products.filter((p) => p.product === "sbci-energy" && p.status !== "paused" && rateNum(p.rate)).map((p) => rateNum(p.rate));
    if (!sbci.length) return null;
    const lo = Math.min(...sbci), hi = Math.max(...sbci);
    return `To get an SBCI home energy loan at ${lo.toFixed(2)}% to ${hi.toFixed(2)}% APR, you need an SEAI grant and a registered One Stop Shop or Community Project Co-ordinator, with at least 75% spent on the works. Without a grant, the cheapest standard loan is ${L.best ? `${label(L.best)} at ${L.best.rate}` : "a standard personal loan"}.`;
  },

  "guides/total-cost-of-credit-explained.html": () => {
    if (!L.best || !L.worst || L.best === L.worst) return null;
    return `The total cost of credit is everything you repay beyond what you borrow. On €10,000 over 5 years, that is ${eur0(money(L.best.costOfCredit))} at ${label(L.best)} (${L.best.rate} APR) but ${eur0(money(L.worst.costOfCredit))} at ${label(L.worst)} (${L.worst.rate}), so it is the number to compare loans on.`;
  },
};

// The Aer guide's replacement table. Fees and APRs come from data/cards.json.
const AER_GUIDE = "guides/aer-credit-card-withdrawal-ireland.html";
const AER_OPTIONS = [
  ["boi-platinum-advantage", "Travel insurance"],
  ["revolut-credit-card", "Avios, by converting RevPoints"],
  ["aib-platinum", "Rewards, as cash back on higher spending"],
  ["avant-everyday-plus", "Rewards, as cash back on groceries and fuel"],
];
function aerOptions(html) {
  const re = /<!-- bc:aer-options:start -->[\s\S]*?<!-- bc:aer-options:end -->/;
  if (!re.test(html)) throw new Error(`${AER_GUIDE}: missing bc:aer-options markers`);
  const rows = AER_OPTIONS.map(([id, replaces]) => {
    const c = cards.find((x) => x.id === id);
    if (!c) throw new Error(`${AER_GUIDE}: no card ${id} in data/cards.json`);
    const fee = c.annualFee ? `€${c.annualFee.toFixed(2).replace(/\.00$/, "")}` : "None";
    return `
        <tr><td><strong>${esc(cardName(c))}</strong></td><td>${esc(replaces)}</td><td>${fee}</td><td>${pct(c.apr)}</td></tr>`;
  }).join("");
  return html.replace(re, () => `<!-- bc:aer-options:start -->
  <div class="table-wrap">
    <table class="rate-table">
      <thead>
        <tr><th>Card</th><th>What it replaces</th><th>Annual fee</th><th>APR</th></tr>
      </thead>
      <tbody>${rows}
      </tbody>
    </table>
  </div>
  <p>Every card also carries €30 a year in government stamp duty, which Avant Money Everyday+ refunds. Compare them all on our <a href="/cards.html">credit cards page</a>.</p>
  <!-- bc:aer-options:end -->`);
}

const START = "<!-- bc:answer:start -->";
const END = "<!-- bc:answer:end -->";
const box = (text) => `${START}
  <div class="answer-first"><span class="answer-label">Short answer</span><p>${esc(text)}</p></div>
  ${END}`;

let stale = 0;
for (const [path, answer] of Object.entries(ANSWERS)) {
  const text = answer();
  if (!text) { console.warn(`${path}: a figure is missing, answer left as it was`); continue; }
  const words = text.split(/\s+/).length;
  if (words > 50) throw new Error(`${path}: short answer is ${words} words; keep it to 50 or fewer`);
  const file = new URL(path, root);
  const html = readFileSync(file, "utf8");
  let out;
  if (html.includes(START)) out = html.replace(new RegExp(`${START}[\\s\\S]*?${END}`), () => box(text));
  else {
    if (!html.includes('<div class="content">\n')) throw new Error(`${path}: no <div class="content"> to place the answer in`);
    out = html.replace('<div class="content">\n', () => `<div class="content">\n\n  ${box(text)}\n`);
  }
  if (path === AER_GUIDE) out = aerOptions(out);
  if (out === html) continue;
  stale++;
  if (check) console.error(`${path}: short answer is out of date`);
  else { writeFileSync(file, out); console.log(`${path}: ${words} words`); }
}
if (check) {
  if (stale) { console.error("Run node scripts/build-guide-answers.mjs"); process.exit(1); }
  console.log("guide answers are up to date");
}
