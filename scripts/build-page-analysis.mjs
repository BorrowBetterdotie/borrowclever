// scripts/build-page-analysis.mjs
// Writes the "Our analysis" section on loans.html, cards.html and savings.html,
// between <!-- bc:analysis:start --> and <!-- bc:analysis:end -->.
//
// The prose is hand-written for each page. Every number in it (euro costs,
// rates, lender names, what changed since the last check) comes from
// scripts/lib/rate-facts.mjs, which computes it at build time from
// products.json, data/*.json and rates/rate-history.json. So the analysis
// moves with each fortnightly rate check and can't quietly go stale, and it
// always matches the rate-check email (scripts/build-rate-email.mjs).
// If a figure the prose needs is missing, that paragraph is left out rather
// than printed wrong.
//
// Run:  node scripts/build-page-analysis.mjs [--check]   (part of npm run build)

import { readFileSync, writeFileSync } from "node:fs";
import {
  loadData, loanFacts, cardFacts, savingsFacts, rateMoves,
  esc, eur0, pct, longDate, label,
} from "./lib/rate-facts.mjs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const check = process.argv.includes("--check");
const data = loadData();

// "Between the X and Y checks, …" for the latest snapshot.
function changesSentence(changes) {
  if (!changes) return null;
  const since = `Between the ${longDate(changes.prevDate)} and ${longDate(changes.lastDate)} checks`;
  const moves = changes.moves.map((m) => `${esc(m.name)} ${m.to < m.from ? "fell" : "rose"} from ${pct(m.from)} to ${pct(m.to)}`);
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
  const f = loanFacts(data);
  const paras = [];

  if (f.gap !== null) {
    paras.push(`The cheapest standard personal loan we list, ${esc(label(f.best))} at ${esc(f.best.rate)} APR, costs ${esc(f.best.costOfCredit)} in interest on €10,000 over five years. The dearest, ${esc(label(f.worst))} at ${esc(f.worst.rate)}, costs ${esc(f.worst.costOfCredit)}. Picking the wrong lender adds ${eur0(f.gap)} to the same loan, about ${eur0(f.gap / 60)} a month, which is why we rank by total cost, not by the monthly repayment.`);
  }

  if (f.revolutRange && f.best) {
    const r = f.revolutRange;
    paras.push(`Fintech rates depend on your credit score. Revolut advertises ${pct(r.low)} APR, but that is the bottom of a ${pct(r.low)}–${pct(r.high)} range. We rank it on its representative rate. At ${pct(r.high)}, the same €10,000 would cost about ${eur0(r.costAtHigh)} in interest, more than any bank in the table.`);
  }

  if (f.creditUnion) {
    const { cu, avg, avgCost } = f.creditUnion;
    paras.push(`Credit-union rates vary from one credit union to the next. ${esc(cu.lenderName)} charges ${esc(cu.rate)} APR (${esc(cu.costOfCredit)} on our example), but the Irish League of Credit Unions' survey average is ${esc(avg.rate)}, which would cost about ${eur0(avgCost)}. Your own credit union may be well below or above that, so ask it for a quote. Most comparison sites leave credit unions out entirely.`);
  }

  if (f.green && f.best) {
    paras.push(`If the money is for energy upgrades, the SBCI Home Energy Upgrade loans change the picture. ${esc(label(f.green))} at ${esc(f.green.rate)} APR costs ${esc(f.green.costOfCredit)}, ${eur0(f.greenSaving)} less than the cheapest standard loan. The catch: you need an SEAI grant, and most of the loan must go on qualifying works. See our <a href="/guides/seai-green-loan-eligibility.html">SEAI green loan eligibility guide</a>.`);
  }

  const moved = changesSentence(f.changes);
  if (moved) paras.push(`${moved} Every past check is charted on the <a href="/rate-tracker/">rate tracker</a>.`);

  return section(`Our analysis · rates checked ${longDate(f.checked)}`, "What these rates mean if you're borrowing €10,000", paras);
}

// ── Cards ──────────────────────────────────────────────────────────────────
function cardsSection() {
  const f = cardFacts(data);
  const paras = [];
  paras.push(`If you clear your balance in full every month, the APR never applies to you. Choose on fees and perks instead. The APR only matters for the balance you carry from one month to the next, and that is what this table ranks.`);

  if (f.low && f.high && f.low !== f.high) {
    paras.push(`Carry €2,000 for a year and the gap is easy to see. On the lowest-APR card we list, ${esc(f.low.lender)} ${esc(f.low.product)} at ${pct(f.low.apr)}, that costs about ${eur0(f.interestLow)} in interest. On a card at ${pct(f.high.apr)}, it costs about ${eur0(f.interestHigh)}: ${eur0(f.interestHigh - f.interestLow)} more for the same spending. Every Irish credit card also carries €30 government stamp duty a year.`);
  }

  if (f.count22) {
    paras.push(`${f.count22} of the ${f.count} cards we list charge 22% APR or more. That is the rate most 0% introductory offers fall back to when the offer ends, so a 0% deal only saves money if the balance is cleared before then. A card with a low standard rate and no offer can work out cheaper.`);
  }

  const moved = changesSentence(f.changes);
  if (moved) paras.push(`${moved} See the full history on the <a href="/rate-tracker/">rate tracker</a>.`);

  return section(`Our analysis · rates checked ${longDate(f.checked)}`, "What these rates mean if you carry a balance", paras);
}

// ── Savings ────────────────────────────────────────────────────────────────
function savingsSection() {
  const f = savingsFacts(data);
  const paras = [];

  if (f.ongoing && f.lowest && f.ongoing !== f.lowest) {
    paras.push(`Where €10,000 sits matters more than most people expect. In ${esc(f.ongoing.lender)} ${esc(f.ongoing.product)}, the best instant-access rate we list without an introductory or bonus condition, it earns about ${eur0(f.ongoing.aer * 100)} a year at ${pct(f.ongoing.aer)} AER. In ${esc(f.lowest.lender)} ${esc(f.lowest.product)} at ${pct(f.lowest.aer)}, it earns ${eur0(f.lowest.aer * 100)}. Both figures are before tax.`);
  }
  if (f.headline) {
    paras.push(`Read the notes before chasing the top rate. ${esc(f.headline.lender)}'s ${pct(f.headline.aer)} is an introductory or conditional rate, and several of the highest instant-access rates are. Some come from investment platforms, where part of your cash can sit in money market funds that are not deposits.`);
  }

  paras.push(`Most savings interest in Ireland is taxed at 33% DIRT. Irish banks deduct it before paying you. ${f.grossCount ? `${f.grossCount} of the accounts we list are based outside Ireland and pay interest gross, so you must declare it and pay the DIRT yourself through Revenue.` : ""}`.trim());

  if (f.bond) {
    paras.push(`State Savings are tax-free and backed by the State. The ${esc(f.bond.product)} pays ${pct(f.bond.aer)} with no DIRT, which matches a taxable account paying about ${pct(f.bondEquivalent)} before tax. The trade-off is time: you get the full rate only if you hold to maturity.`);
  }

  return section(`Our analysis · rates checked ${longDate(f.checked)}`, "What these rates mean for €10,000 of savings", paras);
}

// ── Cards FAQ: "Which Irish credit card has the lowest overall cost?" ─────
// Plain text, used both in the visible note card and in the FAQPage JSON-LD,
// so the answer Google shows always names the card the table ranks first.
const LOWEST_Q = "Which Irish credit card has the lowest overall cost?";
function lowestCostAnswer() {
  const f = cardFacts(data);
  if (!f.low || !f.high || f.low === f.high) return null;
  const fee = f.low.annualFee ? `a €${f.low.annualFee} annual fee on top of the €30 government stamp duty` : "no annual fee beyond the €30 government stamp duty every Irish card carries";
  return `If you carry a balance, ${f.low.lender} ${f.low.product} is the cheapest Irish credit card we list, at ${pct(f.low.apr)} APR. Carrying €2,000 for a year costs about ${eur0(f.interestLow)} in interest on it, against about ${eur0(f.interestHigh)} on a ${pct(f.high.apr)} card. It has ${fee}. If you clear your balance in full every month, you pay no interest on any card, so compare fees and perks instead. Rates checked ${longDate(f.checked)}.`;
}
function withLowestCost(html) {
  const text = lowestCostAnswer();
  if (!text) return html;
  const card = /<!-- bc:lowest-cost:start -->[\s\S]*?<!-- bc:lowest-cost:end -->/;
  const ld = new RegExp(`("name": ${JSON.stringify(LOWEST_Q).replace(/[?]/g, "\\?")},\\s*"acceptedAnswer": \\{\\s*"@type": "Answer",\\s*"text": )"(?:[^"\\\\]|\\\\.)*"`);
  if (!card.test(html)) throw new Error("cards.html: missing <!-- bc:lowest-cost:start/end --> markers");
  if (!ld.test(html)) throw new Error(`cards.html: FAQPage JSON-LD has no "${LOWEST_Q}" question`);
  return html
    .replace(card, `<!-- bc:lowest-cost:start --><p>${esc(text)}</p><!-- bc:lowest-cost:end -->`)
    .replace(ld, (_, head) => head + JSON.stringify(text));
}

// ── Homepage hero: the lowest rate we list in each category ─────────────────
// Standard loans only (the SBCI green loans need an SEAI grant), and savings
// without an intro or bonus condition, matching the analysis sections.
function heroRates() {
  const l = loanFacts(data), c = cardFacts(data), s = savingsFacts(data);
  const items = [
    l.best && ["Personal loan", `${esc(l.best.rate)}<small> APR</small>`, esc(l.best.lenderName), "/loans.html"],
    c.low && ["Credit card", `${pct(c.low.apr)}<small> APR</small>`, `${esc(c.low.lender)} ${esc(c.low.product)}`, "/cards.html"],
    s.ongoing && ["Easy-access savings", `${pct(s.ongoing.aer)}<small> AER</small>`, esc(s.ongoing.lender), "/savings.html"],
  ].filter(Boolean);
  if (!items.length) return "";
  return `
    <div class="hero-rates">
      <div class="hero-rates-label">Lowest rates we list · checked fortnightly</div>
      <div class="hero-rates-grid">${items.map(([kind, val, who, href]) => `
        <a class="hero-rate" href="${href}"><span class="hero-rate-kind">${kind}</span><span class="hero-rate-val">${val}</span><span class="hero-rate-who">${who}</span></a>`).join("")}
      </div>
    </div>
    `;
}

// ── Write ──────────────────────────────────────────────────────────────────
const MARK = /<!-- bc:analysis:start -->[\s\S]*?<!-- bc:analysis:end -->/;
let stale = 0;
for (const [page, build] of [["loans.html", loansSection], ["cards.html", cardsSection], ["savings.html", savingsSection]]) {
  const html = read(page);
  if (!MARK.test(html)) throw new Error(`${page}: missing <!-- bc:analysis:start/end --> markers`);
  let out = html.replace(MARK, build());
  if (page === "cards.html") out = withLowestCost(out);
  if (out !== html) {
    stale++;
    if (check) console.log(`analysis out of date: ${page}`);
    else writeFileSync(new URL(page, root), out);
  }
}
// The most recent loan or card rate change in the history, for the homepage
// rate-tracker card.
function latestMove() {
  const all = [...rateMoves(data, "loan"), ...rateMoves(data, "card")].sort((a, b) => a.date.localeCompare(b.date));
  const m = all.at(-1);
  if (!m) return "";
  return `<p class="research-latest">Latest change: ${esc(m.name)} ${m.to < m.from ? "fell" : "rose"} from ${pct(m.from)} to ${pct(m.to)} at the ${longDate(m.date)} check.</p>`;
}

{
  const html = read("index.html");
  const HERO = /<!-- bc:hero-rates:start -->[\s\S]*?<!-- bc:hero-rates:end -->/;
  if (!HERO.test(html)) throw new Error("index.html: missing <!-- bc:hero-rates:start/end --> markers");
  const LATEST = /<!-- bc:latest-move:start -->[\s\S]*?<!-- bc:latest-move:end -->/;
  if (!LATEST.test(html)) throw new Error("index.html: missing <!-- bc:latest-move:start/end --> markers");
  const out = html
    .replace(HERO, `<!-- bc:hero-rates:start -->${heroRates()}<!-- bc:hero-rates:end -->`)
    .replace(LATEST, `<!-- bc:latest-move:start -->${latestMove()}<!-- bc:latest-move:end -->`);
  if (out !== html) {
    stale++;
    if (check) console.log("hero rates out of date: index.html");
    else writeFileSync(new URL("index.html", root), out);
  }
}
console.log(`page analysis: ${stale} of 4 pages ${check ? "out of date" : "updated"}.`);
if (check && stale) process.exit(1);
