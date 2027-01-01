// scripts/build-page-analysis.mjs
// Writes the "Our analysis" section on loans.html, cards.html and savings.html,
// between <!-- bc:analysis:start --> and <!-- bc:analysis:end -->, and the
// "which one is best for you" picks on cards.html (bc:card-picks) and
// savings.html (bc:savings-picks).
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
  loadData, loanFacts, cardFacts, purchaseRates, savingsFacts, rateMoves,
  esc, eur0, pct, longDate, label, CONDITIONAL,
} from "./lib/rate-facts.mjs";
import { AUTHOR } from "./lib/site-chrome.mjs";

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

  if (f.interestLow && f.interestHigh && f.low !== f.high) {
    paras.push(`Keep a €2,000 balance for a year and the gap is easy to see. On the lowest-APR card we list, ${esc(f.low.lender)} ${esc(f.low.product)} at ${pct(f.low.apr)}, €2,000 held all year costs about ${eur0(f.interestLow)} in interest at its ${pct(f.rateLow)} purchase rate. On ${esc(cardName(f.high))}, which has the highest purchase rate at ${pct(f.rateHigh)}, it costs about ${eur0(f.interestHigh)}: ${eur0(f.interestHigh - f.interestLow)} more for the same balance. The €30 a year government stamp duty is separate. It is normally part of the APR, which is one reason the APR is higher than the purchase rate.${f.dutyNote ? ` ${esc(f.dutyNote)}.` : ""}`);
  }

  if (f.count22) {
    paras.push(`${f.count22} of the ${f.count} cards we list charge 22% APR or more. That is the rate most 0% introductory offers fall back to when the offer ends, so a 0% deal only saves money if the balance is cleared before then. A card with a low standard rate and no offer can work out cheaper.`);
  }

  const moved = changesSentence(f.changes);
  if (moved) paras.push(`${moved} See the full history on the <a href="/rate-tracker/">rate tracker</a>.`);

  return section(`Our analysis · rates checked ${longDate(f.checked)}`, "What these rates mean if you carry a balance", paras);
}

// ── Cards: "Which is the best credit card in Ireland for you?" ─────────────
// Five picks above the table, one per need, chosen by rule from
// data/cards.json so they move with each rate check. A pick is left out
// rather than guessed when no card in the data matches its rule.
const cardName = (c) => `${c.lender} ${c.product}`;
const months = (s, re) => { const m = re.exec(s || ""); return m ? Number(m[1]) : 0; };
const BT_ZERO = /0% on balance transfers(?: & purchases)? for (?:up to )?(\d+) months/i;
const PURCHASE_ZERO = /0% on (?:balance transfers & )?purchases (?:for (?:up to )?(\d+) months|\((\d+) mths\))/i;
const purchaseMonths = (c) => {
  for (const s of [c.balanceTransferOffer, c.notes]) {
    const m = PURCHASE_ZERO.exec(s || "");
    if (m) return Number(m[1] || m[2]);
  }
  return 0;
};
const REWARD = /cash ?back|rewards|RevPoints|Avios/i;
const sentence = (s, re) => (String(s || "").split(/(?<=\.)\s+/).find((x) => re.test(x)) || "").replace(/\.$/, "");
const feeText = (c) => (c.annualFee ? `€${Number(c.annualFee).toFixed(2).replace(/\.00$/, "")} annual fee` : "no annual fee");

// "15.7% or 22.9% APR, depending on your credit profile" where the notes give two rates.
const standardApr = (c) => {
  const two = /APR is ([\d.]+)% or ([\d.]+)%/.exec(c.notes || "");
  return two ? `${pct(two[1])} or ${pct(two[2])} APR, depending on your credit profile` : `${pct(c.apr)} APR`;
};

// Short answer under the H1: one card per use, by the same rules as the picks
// below it. Student-only cards are left out, and cards being withdrawn are
// never the travel pick.
function cardsAnswer() {
  const f = cardFacts(data);
  const cards = data.cardsData.cards.filter((c) => typeof c.apr === "number" && !c.student);
  const top = (months) => cards.filter(months).sort((a, b) => months(b) - months(a) || a.apr - b.apr)[0];
  const bt = top((c) => months(c.balanceTransferOffer, BT_ZERO));
  const buy = top(purchaseMonths);
  // Highest headline cashback rate.
  const cashRate = (c) => Number(/cash ?back ([\d.]+)%/i.exec(c.notes || "")?.[1] || 0);
  const cash = top(cashRate);
  const travel = cards.find((c) => !c.withdrawn && /travel insurance/i.test(c.notes || ""));
  const within = /within (\d+) days/i.exec(bt?.balanceTransferOffer || "")?.[1];
  const rows = [
    f.low && ["Carrying a balance", f.low, `the lowest APR we list, ${pct(f.low.apr)}.`],
    bt && ["Balance transfers", bt, `0% for ${months(bt.balanceTransferOffer, BT_ZERO)} months${within ? ` if you move the balance within ${within} days` : ""}, then ${standardApr(bt)}.`],
    buy && ["Purchases", buy, `0% for ${purchaseMonths(buy)} months, then ${standardApr(buy)}.`],
    cash && ["Cashback", cash, `${[sentence(cash.notes, /cash ?back \d/i).replace(/^cash ?back (\S+)/i, "$1 back"), sentence(cash.notes, /salary/i).toLowerCase()].filter(Boolean).join("; ")}.${purchaseRates(cash) ? ` Clear it every month: its purchase rate is ${pct(purchaseRates(cash)[1])}.` : ""}`],
    travel && ["Travel", travel, `includes ${sentence(travel.notes, /travel insurance/i).toLowerCase()}; ${feeText(travel)}, ${sentence(travel.notes, /salary/i).toLowerCase()}.`],
  ].filter(Boolean);
  return `<div class="answer-first"><span class="answer-label">Short answer</span><p>The best credit card in Ireland depends on how you use it:</p><ul>${rows.map(([use, c, why]) => `
      <li><strong>${esc(use)}: ${esc(cardName(c))}</strong>, ${esc(why)}</li>`).join("")}
    </ul></div>`;
}
// Same byline as the guides (site-chrome.mjs), dated by the last rate check.
const cardsByline = () => {
  const iso = data.cardsData.meta.last_full_review;
  return `<p class="page-header-byline" style="font-size:0.85rem;color:rgba(255,255,255,0.55);margin:0.9rem 0 0;">By <a href="/about.html" rel="author" style="color:inherit;text-decoration:underline;">${AUTHOR.name}</a> · Last checked <time datetime="${iso}">${longDate(iso)}</time></p>`;
};
function withCardsHeader(html) {
  for (const [name, block] of [["cards-answer", cardsAnswer()], ["cards-byline", cardsByline()]]) {
    const mark = new RegExp(`<!-- bc:${name}:start -->[\\s\\S]*?<!-- bc:${name}:end -->`);
    if (!mark.test(html)) throw new Error(`cards.html: missing <!-- bc:${name}:start/end --> markers`);
    html = html.replace(mark, () => `<!-- bc:${name}:start -->${block}<!-- bc:${name}:end -->`);
  }
  // The WebPage markup names the same author as the visible byline.
  if (!/"author": \{/.test(html)) {
    html = html.replace(/("@type": "WebPage",[\s\S]*?"dateModified": "[\d-]+",)/, (m) => `${m}\n    "author": {\n      "@type": "Person",\n      "name": "${AUTHOR.name}",\n      "url": "${AUTHOR.url}"\n    },`);
  }
  return html;
}

function cardPicks() {
  const f = cardFacts(data);
  const cards = data.cardsData.cards.filter((c) => typeof c.apr === "number");
  const byApr = (a, b) => a.apr - b.apr;
  const picks = [];

  if (f.low) {
    picks.push(["Lowest standard APR", cardName(f.low), `${pct(f.low.apr)} APR, ${feeText(f.low)}. The cheapest card to carry a balance on: €2,000 held for a year costs about ${eur0(f.interestLow)} in interest at its ${pct(f.rateLow)} purchase rate, plus €30 stamp duty${f.low.balanceTransferOffer ? "" : ". There is no introductory offer"}.`]);
  }

  const bt = cards.filter((c) => months(c.balanceTransferOffer, BT_ZERO)).sort((a, b) => months(b.balanceTransferOffer, BT_ZERO) - months(a.balanceTransferOffer, BT_ZERO) || byApr(a, b));
  if (bt.length) {
    const [c, next] = bt;
    const n = months(c.balanceTransferOffer, BT_ZERO);
    const within = /within (\d+) days/i.exec(c.balanceTransferOffer)?.[1];
    picks.push(["Balance transfers", cardName(c), `0% on balance transfers for ${n} months${within ? ` (move the balance within ${within} days of opening)` : ""}, then ${pct(c.apr)} APR, so plan to clear it before the offer ends.${next ? ` Next longest: ${cardName(next)}, ${months(next.balanceTransferOffer, BT_ZERO)} months.` : ""}`]);
  }

  const buy = cards.filter((c) => purchaseMonths(c)).sort((a, b) => purchaseMonths(b) - purchaseMonths(a) || byApr(a, b));
  if (buy.length) {
    const [c, next] = buy;
    picks.push(["Spreading the cost of a purchase", cardName(c), `0% on purchases for ${purchaseMonths(c)} months, then ${standardApr(c)}; ${feeText(c)}.${next ? ` Also: ${cardName(next)}, ${purchaseMonths(next)} months.` : ""}`]);
  }

  const rewards = cards.filter((c) => REWARD.test(c.notes || "")).sort(byApr);
  if (rewards.length) {
    const list = rewards.map((c) => {
      const perk = sentence(c.notes, REWARD);
      const salary = sentence(c.notes, /salary/i);
      return `<li><strong>${esc(cardName(c))}:</strong> ${esc([perk, salary && salary.toLowerCase(), c.annualFee ? feeText(c) : "", c.withdrawn ? `being withdrawn on ${longDate(c.withdrawn)}` : ""].filter(Boolean).join(", "))}${c.id === "boi-aer" && c.withdrawn ? ` (<a href="/guides/aer-credit-card-withdrawal-ireland.html">what to do if you have one</a>)` : ""}</li>`;
    });
    const aprs = rewards.map((c) => c.apr);
    picks.push(["Rewards and cashback", rewards.length === 1 ? cardName(rewards[0]) : `${rewards.length} cards with rewards`, `Their APRs run from ${pct(Math.min(...aprs))} to ${pct(Math.max(...aprs))}, so rewards only pay if you clear the balance every month.`, `<ul class="card-pick-list">${list.join("")}</ul>`]);
  }

  const noFee = cards.filter((c) => !c.annualFee);
  const fee = cards.filter((c) => c.annualFee).sort((a, b) => b.annualFee - a.annualFee);
  picks.push(["Everyday spending you clear in full", `${noFee.length} of ${cards.length} cards with no annual fee`, `If you repay in full each month you pay no interest on any card, so the fee matters more than the APR.${fee.length ? ` Only ${fee.map((c) => `${cardName(c)} (${feeText(c)})`).join(" and ")} charge${fee.length === 1 ? "s" : ""} one.` : ""} Every card also carries €30 government stamp duty a year${f.dutyNote ? `, though ${f.dutyNote}` : ""}.`]);

  const items = picks.map(([need, card, text, extra = ""]) => `      <div class="card-pick">
        <h3>${esc(need)}</h3>
        <div class="card-pick-name">${esc(card)}</div>
        ${extra}<p>${esc(text)}</p>
      </div>`).join("\n");
  return `<!-- bc:card-picks:start -->
<section class="card-picks" id="which-card">
  <div class="card-picks-inner">
    <div class="section-eyebrow">Choosing a card · offers checked ${longDate(f.checked)}</div>
    <h2 class="section-title">Which is the best credit card in Ireland for you?</h2>
    <p class="section-sub">The lowest-APR card is the cheapest only if you carry a balance. If you clear it every month, fees, introductory offers and rewards matter more. These picks come from the cards in the table below and change when the rates do. <a href="/how-we-check-rates.html">How we check rates</a>.</p>
    <div class="card-picks-grid">
${items}
    </div>
  </div>
</section>
<!-- bc:card-picks:end -->`;
}
function withCardPicks(html) {
  const mark = /<!-- bc:card-picks:start -->[\s\S]*?<!-- bc:card-picks:end -->/;
  if (!mark.test(html)) throw new Error("cards.html: missing <!-- bc:card-picks:start/end --> markers");
  return html.replace(mark, () => cardPicks());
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

// ── Savings picks: "Which savings account is best for you?" ─────────────────
// One pick per saving need, each the top-AER account in the table that fits it.
// A pick whose accounts are missing from data/savings.json is left out.
const firstSentence = (s) => (String(s || "").split(/(?<=\.)\s+/)[0] || "").replace(/\.$/, "");
// Short display name: no parentheticals, and State Savings by product alone.
const acctName = (a) => (a.accountType === "State savings" ? a.product : `${a.lender} ${a.product}`).replace(/\s*\([^)]*\)/g, "");
const capText = (a) => String(a.maxDeposit || "").split(/[(;]/)[0].trim();
const isOneYear = (a) => /\b(1 year|12 months)\b/i.test(a.term || "");
const stateYears = (a) => Number(/(\d+)-Year/.exec(a.product || "")?.[1]) || null;

function savingsPicks() {
  const f = savingsFacts(data);
  const accts = data.savingsData.savings.filter((s) => typeof s.aer === "number");
  const byAer = (a, b) => b.aer - a.aer;
  const of = (type) => accts.filter((s) => s.accountType === type).sort(byAer);
  const picks = [];

  if (f.ongoing) {
    const o = f.ongoing;
    const plan = (a) => (/plan/i.test(a.notes || "") ? " on its top plan" : "");
    const taxed = of("Instant access").find((s) => s !== o && s.taxAtSource && !CONDITIONAL.test(s.notes || ""));
    picks.push(["Easy access, no strings", acctName(o), [
      `${pct(o.aer)} AER${plan(o)} with no introductory or bonus condition: €10,000 earns about ${eur0(o.aer * 100)} a year before tax.`,
      /money market/i.test(o.notes || "") ? "Part of the cash is held in money market funds, which are not deposits." : "",
      o.taxAtSource ? "" : "Interest is paid gross, so you declare and pay DIRT yourself.",
      taxed ? `Best with DIRT deducted for you: ${acctName(taxed)}, ${pct(taxed.aer)}${plan(taxed)}.` : "",
    ].filter(Boolean).join(" ")]);
  }

  if (f.headline) {
    const h = f.headline;
    picks.push(["The highest headline rate", acctName(h), `${firstSentence(h.notes)}. Check what the rate drops to afterwards before you move your savings for it.`]);
  }

  const reg = of("Regular saver");
  if (reg.length) {
    const top = reg.filter((s) => s.aer === reg[0].aer);
    const list = top.map((s) => `<li><strong>${esc(acctName(s))}:</strong> ${esc([s.minDeposit && s.minDeposit !== "No minimum" ? `from ${s.minDeposit}` : "", capText(s) && (/cap/i.test(capText(s)) ? capText(s) : `up to ${capText(s)}`)].filter(Boolean).join(", "))}</li>`);
    const names = top.map((s) => s.lender);
    picks.push(["Saving a set amount each month", top.length === 1 ? acctName(top[0]) : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`,
      `${top.length === 1 ? "" : "All pay "}${pct(top[0].aer)} AER on what you pay in each month, up to a limit. Some drop to a lower rate after the first year, so check the term in the table.`,
      `<ul class="card-pick-list">${list.join("")}</ul>`]);
  }

  const fixed = of("Fixed term deposit").filter(isOneYear);
  if (fixed.length) {
    const [b] = fixed;
    const irish = fixed.find((s) => !s.crossBorder);
    picks.push(["Money you won't need for a year", acctName(b),
      `${pct(b.aer)} AER fixed for a year: €10,000 earns about ${eur0(b.aer * 100)} before tax.${b.crossBorder && irish ? ` Best from an Irish bank: ${acctName(irish)}, ${pct(irish.aer)}.` : ""} You usually can't withdraw early without losing interest.`]);
  }

  if (f.bond) {
    const b = f.bond;
    const short = of("State savings").filter((s) => s !== b && stateYears(s)).sort((a, c) => stateYears(a) - stateYears(c))[0];
    picks.push(["Tax-free, backed by the State", acctName(b),
      `${pct(b.aer)} a year with no DIRT if held for ${String(b.term || "").split(" (")[0]}, the same as about ${pct(f.bondEquivalent)} from a taxable account.${short ? ` Shortest lock-in: ${short.product}, ${pct(short.aer)}.` : ""}`]);
  }

  const items = picks.map(([need, name, text, extra = ""]) => `      <div class="card-pick">
        <h3>${esc(need)}</h3>
        <div class="card-pick-name">${esc(name)}</div>
        ${extra}<p>${esc(text)}</p>
      </div>`).join("\n");
  return `<!-- bc:savings-picks:start -->
<section class="card-picks" id="which-account">
  <div class="card-picks-inner">
    <div class="section-eyebrow">Choosing an account · rates checked ${longDate(f.checked)}</div>
    <h2 class="section-title">Which savings account is best for you?</h2>
    <p class="section-sub">The best account depends on when you'll need the money, whether you're adding to it every month, and how the interest is taxed. The highest rate on the page is often an introductory offer. These picks come from the accounts in the table below and change when the rates do. <a href="/how-we-check-rates.html">How we check rates</a>.</p>
    <div class="card-picks-grid">
${items}
    </div>
  </div>
</section>
<!-- bc:savings-picks:end -->`;
}
function withSavingsPicks(html) {
  const mark = /<!-- bc:savings-picks:start -->[\s\S]*?<!-- bc:savings-picks:end -->/;
  if (!mark.test(html)) throw new Error("savings.html: missing <!-- bc:savings-picks:start/end --> markers");
  return html.replace(mark, () => savingsPicks());
}

// ── Cards FAQ: "Which Irish credit card has the lowest overall cost?" ─────
// Plain text, used both in the visible note card and in the FAQPage JSON-LD,
// so the answer Google shows always names the card the table ranks first.
const LOWEST_Q = "Which Irish credit card has the lowest overall cost?";
function lowestCostAnswer() {
  const f = cardFacts(data);
  if (!f.interestLow || !f.interestHigh || f.low === f.high) return null;
  const fee = f.low.annualFee ? `a €${f.low.annualFee} annual fee on top of the €30 government stamp duty` : "no annual fee, but it carries €30 a year in government stamp duty, which is on top of that interest";
  return `If you carry a balance, ${f.low.lender} ${f.low.product} is the cheapest Irish credit card we list, at ${pct(f.low.apr)} APR. Keeping €2,000 on it for a year costs about ${eur0(f.interestLow)} in interest at its ${pct(f.rateLow)} purchase rate, against about ${eur0(f.interestHigh)} at the ${pct(f.rateHigh)} purchase rate of ${cardName(f.high)}. It has ${fee}. If you clear your balance in full every month, you pay no interest on any card, so compare fees and perks instead. Rates checked ${longDate(f.checked)}.`;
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
  if (page === "cards.html") out = withCardsHeader(withCardPicks(withLowestCost(out)));
  if (page === "savings.html") out = withSavingsPicks(out);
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
