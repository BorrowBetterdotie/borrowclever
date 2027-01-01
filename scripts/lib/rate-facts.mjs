// scripts/lib/rate-facts.mjs
// The numbers behind the "Our analysis" sections (scripts/build-page-analysis.mjs)
// and the fortnightly rate-check email (scripts/build-rate-email.mjs), computed
// once from products.json, data/*.json and rates/rate-history.json, so the site
// and the email can never disagree.
//
// Each function returns plain data. A fact whose inputs are missing comes back
// as null; callers leave that paragraph out instead of printing it wrong.

import { readFileSync } from "node:fs";
import { amortize } from "../../lib/amortization.mjs";

const root = new URL("../../", import.meta.url);
const json = (p) => JSON.parse(readFileSync(new URL(p, root), "utf8"));

export function loadData() {
  return {
    products: json("products.json"),
    loansData: json("data/loans.json"),
    cardsData: json("data/cards.json"),
    savingsData: json("data/savings.json"),
    history: json("rates/rate-history.json").snapshots,
  };
}

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const eur0 = (n) => "€" + Math.round(n).toLocaleString("en-IE");
export const pct = (n) => `${Number(n).toFixed(2).replace(/\.?0+$/, "")}%`;
export const money = (s) => Number(String(s ?? "").replace(/[€,]/g, "")) || null;
export const rateNum = (s) => Number(String(s ?? "").replace("%", "")) || null;
export const longDate = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
};
export const label = (p) => {
  const n = p.name || "";
  return n.startsWith(p.lenderName) ? `${p.lenderName} ${n.slice(p.lenderName.length).trim()}` : n;
};

const GREEN = new Set(["sbci-energy", "green-personal", "green-car-home"]);

/** True when the lender publishes a rate but is not taking applications. */
export const isPaused = (p) => p.status === "paused";

/** Rate moves for one category ("loan" | "card") between consecutive snapshots. */
export function rateMoves(d, category) {
  const bySlug = new Map(d.products.map((p) => [p.slug, p]));
  const moves = [];
  for (let i = 1; i < d.history.length; i++) {
    const prev = d.history[i - 1], cur = d.history[i];
    for (const [slug, now] of Object.entries(cur.rates)) {
      const p = bySlug.get(slug);
      const before = prev.rates[slug];
      if (!p || p.category !== category || before === undefined || before === now) continue;
      moves.push({ date: cur.date, prevDate: prev.date, slug, name: label(p), from: before, to: now });
    }
  }
  return moves;
}

/** Moves in the latest snapshot vs the one before, plus the latest move ever. */
export function latestChanges(d, category) {
  if (d.history.length < 2) return null;
  const [prev, last] = d.history.slice(-2);
  const all = rateMoves(d, category);
  return {
    prevDate: prev.date,
    lastDate: last.date,
    moves: all.filter((m) => m.date === last.date),
    lastMove: all.at(-1) || null,
    tracked: Object.keys(last.rates).filter((s) => d.products.find((p) => p.slug === s && p.category === category)).length,
  };
}

export function loanFacts(d) {
  const loans = d.products.filter((p) => p.category === "loan");
  const standard = loans.filter((p) => !GREEN.has(p.product) && money(p.costOfCredit));
  const best = standard.find((p) => /best standard/i.test(p.badge || "")) ||
    [...standard].sort((a, b) => money(a.costOfCredit) - money(b.costOfCredit))[0] || null;
  const worst = [...standard].sort((a, b) => money(b.costOfCredit) - money(a.costOfCredit))[0] || null;

  const revolut = d.loansData.loans.find((l) => l.id === "revolut-personal");
  const range = revolut && /Range ([\d.]+)[–-]([\d.]+)% APR/.exec(revolut.notes || "");
  const revolutRange = range
    ? { low: Number(range[1]), high: Number(range[2]), costAtHigh: amortize(10000, Number(range[2]), 60).totalInterest }
    : null;

  const cu = loans.find((p) => /^firstchoice/.test(p.slug) && money(p.costOfCredit)) || null;
  const cuAvg = loans.find((p) => p.slug === "cu-loan-average");
  const creditUnion = cu && cuAvg && rateNum(cuAvg.rate)
    ? { cu, avg: cuAvg, avgCost: amortize(10000, rateNum(cuAvg.rate), 60).totalInterest }
    : null;

  const green = loans.filter((p) => p.product === "sbci-energy" && !isPaused(p) && money(p.costOfCredit))
    .sort((a, b) => money(a.costOfCredit) - money(b.costOfCredit))[0] || null;

  return {
    checked: d.loansData.meta.last_full_review,
    best, worst,
    gap: best && worst && best !== worst ? money(worst.costOfCredit) - money(best.costOfCredit) : null,
    revolutRange, creditUnion, green,
    greenSaving: green && best ? money(best.costOfCredit) - money(green.costOfCredit) : null,
    changes: latestChanges(d, "loan"),
  };
}

/** A card's nominal purchase rate as [low, high] ("14.16%–16.79%" → both), or null if it isn't published. */
export function purchaseRates(card) {
  const nums = (String(card?.purchaseRate ?? "").match(/\d+(?:\.\d+)?/g) || []).map(Number);
  return nums.length ? [nums[0], nums.at(-1)] : null;
}

/**
 * Interest on `balance` held all year at a card's nominal purchase rate, as [low, high], or null.
 * Never use the APR for this: an Irish card's APR already includes the €30 stamp duty.
 */
export function yearInterest(card, balance = 2000) {
  const r = purchaseRates(card);
  return r && r.map((x) => (balance * x) / 100);
}
export const interestText = (card, balance = 2000) => {
  const i = yearInterest(card, balance);
  return !i ? "–" : i[0] === i[1] ? eur0(i[0]) : `${eur0(i[0])}–${eur0(i[1])}`;
};

export function cardFacts(d) {
  const cards = d.cardsData.cards.filter((c) => typeof c.apr === "number");
  const low = [...cards].sort((a, b) => a.apr - b.apr)[0] || null;
  // Highest APR; on a tie, the card with the highest purchase rate.
  const high = [...cards].sort((a, b) => b.apr - a.apr || (purchaseRates(b)?.[1] ?? 0) - (purchaseRates(a)?.[1] ?? 0))[0] || null;
  const balance = 2000;
  // Cards whose issuer refunds the stamp duty, so their APR doesn't include it.
  const refunded = cards.filter((c) => c.stampDutyRefunded).map((c) => `${c.lender} ${c.product}`);
  return {
    dutyNote: refunded.length ? `${refunded.join(" and ")} refund${refunded.length === 1 ? "s" : ""} it` : "",
    checked: d.cardsData.meta.last_full_review,
    count: cards.length,
    low, high, balance,
    rateLow: purchaseRates(low)?.[1] ?? null,
    rateHigh: purchaseRates(high)?.[1] ?? null,
    interestLow: yearInterest(low, balance)?.[1] ?? null,
    interestHigh: yearInterest(high, balance)?.[1] ?? null,
    count22: cards.filter((c) => c.apr >= 22).length,
    changes: latestChanges(d, "card"),
  };
}

export const CONDITIONAL = /new-customer|bonus|introductory|first \d+ months|offer/i;

export function savingsFacts(d) {
  const accts = d.savingsData.savings.filter((s) => typeof s.aer === "number");
  const instant = accts.filter((s) => s.accountType === "Instant access");
  const ongoing = instant.filter((s) => !CONDITIONAL.test(s.notes || "")).sort((a, b) => b.aer - a.aer)[0] || null;
  const lowest = [...instant].sort((a, b) => a.aer - b.aer)[0] || null;
  const headline = [...instant].sort((a, b) => b.aer - a.aer)[0] || null;
  const bond = accts.filter((s) => s.accountType === "State savings").sort((a, b) => b.aer - a.aer)[0] || null;
  return {
    checked: d.savingsData.meta.last_full_review,
    ongoing, lowest,
    headline: headline && headline !== ongoing && CONDITIONAL.test(headline.notes || "") ? headline : null,
    grossCount: accts.filter((s) => s.taxAtSource === false && s.crossBorder).length,
    bond,
    bondEquivalent: bond ? Math.round((bond.aer / 0.67) * 100) / 100 : null,
  };
}

/** Next scheduled rate check (the workflow runs on the 1st and 15th) after `iso`. */
export function nextCheckDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const next = d < 15 ? new Date(Date.UTC(y, m - 1, 15)) : new Date(Date.UTC(y, m, 1));
  return next.toISOString().slice(0, 10);
}
