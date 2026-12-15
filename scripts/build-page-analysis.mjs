// scripts/build-page-analysis.mjs
// Writes the "Our analysis" section on loans.html, cards.html and savings.html,
// between <!-- bc:analysis:start --> and <!-- bc:analysis:end -->.
//
// The prose is hand-written for each page. Every number in it (euro costs,
// rates, lender names, what changed since the last check) is computed at
// build time from products.json, data/savings.json and
// rates/rate-history.json, so the analysis moves with each fortnightly rate
// check and can't quietly go stale. Loan costs reuse the costOfCredit figures
// shown in the table. Hypothetical rates (a credit-union average, the top of
// Revolut's range) use lib/amortization.mjs, the same maths as /calculator/.
// If a figure the prose needs is missing, that paragraph is left out rather
// than printed wrong.
//
// Run:  node scripts/build-page-analysis.mjs [--check]   (part of npm run build)

import { readFileSync, writeFileSync } from "node:fs";
import { amortize } from "../lib/amortization.mjs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const json = (p) => JSON.parse(read(p));
const check = process.argv.includes("--check");

const products = json("products.json");
const loansData = json("data/loans.json");
const cardsData = json("data/cards.json");
const savingsData = json("data/savings.json");
const history = json("rates/rate-history.json").snapshots;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const eur0 = (n) => "€" + Math.round(n).toLocaleString("en-IE");
const pct = (n) => `${Number(n).toFixed(2).replace(/\.?0+$/, "")}%`;
const money = (s) => Number(String(s ?? "").replace(/[€,]/g, "")) || null;
const rateNum = (s) => Number(String(s ?? "").replace("%", "")) || null;
const longDate = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
};
const label = (p) => {
  const n = p.name || "";
  return n.startsWith(p.lenderName) ? `${p.lenderName} ${n.slice(p.lenderName.length).trim()}` : n;
};

// ── Rate changes since the previous fortnightly snapshot ───────────────────
function changesSince(category) {
  if (history.length < 2) return null;
  const [prev, last] = history.slice(-2);
  const bySlug = new Map(products.map((p) => [p.slug, p]));
  const moves = [];
  for (const [slug, now] of Object.entries(last.rates)) {
    const p = bySlug.get(slug);
    const before = prev.rates[slug];
    if (!p || p.category !== category || before === undefined || before === now) continue;
    moves.push(`${esc(label(p))} ${now < before ? "fell" : "rose"} from ${pct(before)} to ${pct(now)}`);
  }
  const since = `Between the ${longDate(prev.date)} and ${longDate(last.date)} checks`;
  return moves.length
    ? `${since}, ${moves.length === 1 ? "one rate moved" : `${moves.length} rates moved`}: ${moves.join("; ")}.`
    : `${since}, none of these rates changed.`;
}

function section(eyebrow, heading, paras) {
  const body = paras.filter(Boolean).map((p) => `    <p>${p}</p>`).join("\n");
  return `<!-- bc:analysis:start -->
<section class="bc-analysis" id="analysis">
  <div class="bc-analysis-inner">
    <div class="bc-analysis-eyebrow">${eyebrow}</div>
    <h2>${heading}</h2>
${body}
  </div>
</section>
<!-- bc:analysis:end -->`;
}

// ── Loans ──────────────────────────────────────────────────────────────────
function loansSection() {
  const checked = longDate(loansData.meta.last_full_review);
  const loans = products.filter((p) => p.category === "loan");
  const GREEN = new Set(["sbci-energy", "green-personal", "green-car-home"]);
  const standard = loans.filter((p) => !GREEN.has(p.product) && money(p.costOfCredit));
  const best = standard.find((p) => /best standard/i.test(p.badge || "")) ||
    [...standard].sort((a, b) => money(a.costOfCredit) - money(b.costOfCredit))[0];
  const worst = [...standard].sort((a, b) => money(b.costOfCredit) - money(a.costOfCredit))[0];
  const paras = [];

  if (best && worst && best !== worst) {
    const gap = money(worst.costOfCredit) - money(best.costOfCredit);
    paras.push(`The cheapest standard personal loan we list, ${esc(label(best))} at ${esc(best.rate)} APR, costs ${esc(best.costOfCredit)} in interest on €10,000 over five years. The dearest, ${esc(label(worst))} at ${esc(worst.rate)}, costs ${esc(worst.costOfCredit)}. Picking the wrong lender adds ${eur0(gap)} to the same loan, about ${eur0(gap / 60)} a month, which is why we rank by total cost, not by the monthly repayment.`);
  }

  const revolut = loansData.loans.find((l) => l.id === "revolut-personal");
  const range = revolut && /Range ([\d.]+)[–-]([\d.]+)% APR/.exec(revolut.notes || "");
  if (range && best) {
    const top = Number(range[2]);
    const atTop = amortize(10000, top, 60).totalInterest;
    paras.push(`Fintech rates depend on your credit score. Revolut advertises ${pct(range[1])} APR, but that is the bottom of a ${pct(range[1])}–${pct(top)} range. We rank it on its representative rate. At ${pct(top)}, the same €10,000 would cost about ${eur0(atTop)} in interest, more than any bank in the table.`);
  }

  const cu = loans.find((p) => /^firstchoice/.test(p.slug) && money(p.costOfCredit));
  const cuAvg = loans.find((p) => p.slug === "cu-loan-average");
  if (cu && cuAvg && rateNum(cuAvg.rate)) {
    const avgCost = amortize(10000, rateNum(cuAvg.rate), 60).totalInterest;
    paras.push(`Credit-union rates vary from one credit union to the next. ${esc(cu.lenderName)} charges ${esc(cu.rate)} APR (${esc(cu.costOfCredit)} on our example), but the Irish League of Credit Unions' survey average is ${esc(cuAvg.rate)}, which would cost about ${eur0(avgCost)}. Your own credit union may be well below or above that, so ask it for a quote. Most comparison sites leave credit unions out entirely.`);
  }

  const green = loans.filter((p) => p.product === "sbci-energy" && money(p.costOfCredit))
    .sort((a, b) => money(a.costOfCredit) - money(b.costOfCredit))[0];
  if (green && best) {
    paras.push(`If the money is for energy upgrades, the SBCI Home Energy Upgrade loans change the picture. ${esc(label(green))} at ${esc(green.rate)} APR costs ${esc(green.costOfCredit)}, ${eur0(money(best.costOfCredit) - money(green.costOfCredit))} less than the cheapest standard loan. The catch: you need an SEAI grant, and most of the loan must go on qualifying works. See our <a href="/guides/seai-green-loan-eligibility.html">SEAI green loan eligibility guide</a>.`);
  }

  const moved = changesSince("loan");
  if (moved) paras.push(`${moved} Every past check is charted on the <a href="/rate-tracker/">rate tracker</a>.`);

  return section(`Our analysis · rates checked ${checked}`, "What these rates mean if you're borrowing €10,000", paras);
}

// ── Cards ──────────────────────────────────────────────────────────────────
function cardsSection() {
  const checked = longDate(cardsData.meta.last_full_review);
  const cards = cardsData.cards.filter((c) => typeof c.apr === "number");
  const paras = [];
  paras.push(`If you clear your balance in full every month, the APR never applies to you. Choose on fees and perks instead. The APR only matters for the balance you carry from one month to the next, and that is what this table ranks.`);

  const low = [...cards].sort((a, b) => a.apr - b.apr)[0];
  const high = [...cards].sort((a, b) => b.apr - a.apr)[0];
  if (low && high && low !== high) {
    const balance = 2000;
    const iLow = (balance * low.apr) / 100;
    const iHigh = (balance * high.apr) / 100;
    paras.push(`Carry €2,000 for a year and the gap is easy to see. On the lowest-APR card we list, ${esc(low.lender)} ${esc(low.product)} at ${pct(low.apr)}, that costs about ${eur0(iLow)} in interest. On a card at ${pct(high.apr)}, it costs about ${eur0(iHigh)}: ${eur0(iHigh - iLow)} more for the same spending. Every Irish credit card also carries €30 government stamp duty a year.`);
  }

  const dear = cards.filter((c) => c.apr >= 22).length;
  if (dear) {
    paras.push(`${dear} of the ${cards.length} cards we list charge 22% APR or more. That is the rate most 0% introductory offers fall back to when the offer ends, so a 0% deal only saves money if the balance is cleared before then. A card with a low standard rate and no offer can work out cheaper.`);
  }

  const moved = changesSince("card");
  if (moved) paras.push(`${moved} See the full history on the <a href="/rate-tracker/">rate tracker</a>.`);

  return section(`Our analysis · rates checked ${checked}`, "What these rates mean if you carry a balance", paras);
}

// ── Savings ────────────────────────────────────────────────────────────────
function savingsSection() {
  const checked = longDate(savingsData.meta.last_full_review);
  const accts = savingsData.savings.filter((s) => typeof s.aer === "number");
  const instant = accts.filter((s) => s.accountType === "Instant access");
  const CONDITIONAL = /new-customer|bonus|introductory|first \d+ months|offer/i;
  const ongoing = instant.filter((s) => !CONDITIONAL.test(s.notes || "")).sort((a, b) => b.aer - a.aer)[0];
  const lowest = [...instant].sort((a, b) => a.aer - b.aer)[0];
  const headline = [...instant].sort((a, b) => b.aer - a.aer)[0];
  const paras = [];

  if (ongoing && lowest && ongoing !== lowest) {
    paras.push(`Where €10,000 sits matters more than most people expect. In ${esc(ongoing.lender)} ${esc(ongoing.product)}, the best instant-access rate we list without an introductory or bonus condition, it earns about ${eur0(ongoing.aer * 100)} a year at ${pct(ongoing.aer)} AER. In ${esc(lowest.lender)} ${esc(lowest.product)} at ${pct(lowest.aer)}, it earns ${eur0(lowest.aer * 100)}. Both figures are before tax.`);
  }
  if (headline && ongoing && headline !== ongoing && CONDITIONAL.test(headline.notes || "")) {
    paras.push(`Read the notes before chasing the top rate. ${esc(headline.lender)}'s ${pct(headline.aer)} is an introductory or conditional rate, and several of the highest instant-access rates are. Some come from investment platforms, where part of your cash can sit in money market funds that are not deposits.`);
  }

  const gross = accts.filter((s) => s.taxAtSource === false && s.crossBorder).length;
  paras.push(`Most savings interest in Ireland is taxed at 33% DIRT. Irish banks deduct it before paying you. ${gross ? `${gross} of the accounts we list are based outside Ireland and pay interest gross, so you must declare it and pay the DIRT yourself through Revenue.` : ""}`.trim());

  const bond = accts.filter((s) => s.accountType === "State savings").sort((a, b) => b.aer - a.aer)[0];
  if (bond) {
    paras.push(`State Savings are tax-free and backed by the State. The ${esc(bond.product)} pays ${pct(bond.aer)} with no DIRT, which matches a taxable account paying about ${pct(Math.round((bond.aer / 0.67) * 100) / 100)} before tax. The trade-off is time: you get the full rate only if you hold to maturity.`);
  }

  return section(`Our analysis · rates checked ${checked}`, "What these rates mean for €10,000 of savings", paras);
}

// ── Write ──────────────────────────────────────────────────────────────────
const MARK = /<!-- bc:analysis:start -->[\s\S]*?<!-- bc:analysis:end -->/;
let stale = 0;
for (const [page, build] of [["loans.html", loansSection], ["cards.html", cardsSection], ["savings.html", savingsSection]]) {
  const html = read(page);
  if (!MARK.test(html)) throw new Error(`${page}: missing <!-- bc:analysis:start/end --> markers`);
  const out = html.replace(MARK, build());
  if (out !== html) {
    stale++;
    if (check) console.log(`analysis out of date: ${page}`);
    else writeFileSync(new URL(page, root), out);
  }
}
console.log(`page analysis: ${stale} of 3 pages ${check ? "out of date" : "updated"}.`);
if (check && stale) process.exit(1);
