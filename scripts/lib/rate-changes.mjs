// scripts/lib/rate-changes.mjs
// What changed between two fortnightly rate checks, for the newsletter
// (scripts/build-rate-email.mjs).
//
// It compares the data files as merged at each check, not the snapshots in
// rates/rate-history.json: the workflow takes that snapshot before a person
// corrects the flagged rates in the PR, so a real change would otherwise be
// reported a fortnight late.

import { execFileSync } from "node:child_process";
import { amortize } from "../../lib/amortization.mjs";

const FILES = {
  products: "products.json",
  savings: "data/savings.json",
  accounts: "data/current-accounts.json",
  creditUnions: "data/credit-unions.json",
};
const DATE_FILE = "data/loans.json";

const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
const showJson = (cwd, sha, path) => { try { return JSON.parse(git(cwd, "show", `${sha}:${path}`)); } catch { return null; } };

// The commits on the main line at which each check's date went live, newest
// first: [{ sha, date }]. Needs full git history (fetch-depth: 0).
export function mergedChecks(cwd, limit = 2) {
  // With partial history the oldest visible commit looks like a check, and real
  // changes silently disappear from the newsletter.
  if (git(cwd, "rev-parse", "--is-shallow-repository").trim() === "true") throw new Error("this clone has partial git history; run git fetch --unshallow (in Actions: fetch-depth: 0)");
  const shas = git(cwd, "log", "--first-parent", "--format=%H", "--", DATE_FILE).trim().split("\n").filter(Boolean);
  const dated = shas.map((sha) => ({ sha, date: showJson(cwd, sha, DATE_FILE)?.meta?.last_full_review })).filter((c) => c.date);
  // Keep the oldest commit carrying each date: that is the merge of the check.
  const checks = dated.filter((c, i) => dated[i + 1]?.date !== c.date);
  return checks.slice(0, limit);
}

export const dataAt = (cwd, sha) => Object.fromEntries(Object.entries(FILES).map(([k, path]) => [k, showJson(cwd, sha, path)]));

const num = (v) => {
  const m = String(v ?? "").match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
};
const withLender = (lender, name) => (name.toLowerCase().startsWith(lender.toLowerCase()) ? name : `${lender} ${name}`);

// Everything we report, as { id, kind, unit, name, value, ... }.
function items(d) {
  const out = [];
  for (const p of d.products || []) {
    const value = num(p.category === "loan" ? p.rate : p.apr);
    if ((p.category !== "loan" && p.category !== "card") || value === null) continue;
    const name = withLender(p.lenderName, p.name);
    out.push({ id: p.slug, kind: p.category, unit: "%", measure: "APR", name, value, purchaseRate: num(p.purchaseRate), cost: p.category === "loan" ? p.costOfCredit : undefined });
    if (p.category === "card") out.push({ id: `${p.slug}:fee`, kind: "card", unit: "€", measure: "annual fee", name, value: num(p.annualFee) ?? 0 });
  }
  for (const s of d.savings?.savings || []) {
    if (typeof s.aer === "number") out.push({ id: s.id, kind: "savings", unit: "%", measure: "AER", name: withLender(s.lender, s.product), value: s.aer });
  }
  for (const a of d.accounts?.accounts || []) {
    if (typeof a.monthlyFee === "number") out.push({ id: a.id, kind: "account", unit: "€", measure: "monthly fee", name: withLender(a.provider, a.account), value: a.monthlyFee });
  }
  for (const c of d.creditUnions?.creditUnions || []) {
    if (typeof c.apr === "number") out.push({ id: c.id, kind: "creditUnion", unit: "%", measure: "APR", name: `${c.name} personal loan`, value: c.apr });
  }
  return out;
}

// What a move is worth, in euro. Positive = you pay or earn more.
function impact(before, after) {
  if (after.measure === "AER") return { basis: "savings", euro: (after.value - before.value) * 100 };
  if (after.unit === "€") return null;
  if (after.kind === "card") {
    // Interest is charged at the purchase rate, not the APR.
    return before.purchaseRate && after.purchaseRate ? { basis: "card", euro: (after.purchaseRate - before.purchaseRate) * 20 } : null;
  }
  const cost = (rate) => amortize(10000, rate, 60).totalInterest;
  return { basis: "loan", euro: cost(after.value) - cost(before.value) };
}

// corrections: [{ date, id, note }] from data/newsletter-corrections.json. A
// change we made because our own figure was wrong is listed separately, never
// as a lender moving its rate.
export function diffRates(before, after, { date, corrections = [] } = {}) {
  const old = new Map(items(before).map((i) => [i.id, i]));
  const now = new Map(items(after).map((i) => [i.id, i]));
  // A kind with no earlier data is newly tracked, not "added products".
  const kinds = new Set([...old.values()].map((i) => i.kind));
  const fixed = new Map(corrections.filter((c) => c.date === date).map((c) => [c.id, c]));
  const res = { moves: [], corrected: [], added: [], removed: [] };
  for (const i of now.values()) {
    if (!kinds.has(i.kind)) continue;
    const was = old.get(i.id);
    if (!was) { if (i.measure !== "annual fee") res.added.push(i); continue; }
    if (was.value === i.value) continue;
    // The site and the email print the stored cost, so it must move with the rate.
    if (i.cost && i.cost === was.cost) throw new Error(`products.json: ${i.id} went from ${was.value}% to ${i.value}% but its costOfCredit is still ${i.cost}`);
    const change = { ...i, from: was.value, to: i.value, impact: impact(was, i) };
    const c = fixed.get(i.id);
    if (c) res.corrected.push({ ...change, note: c.note || "" });
    else res.moves.push(change);
  }
  for (const i of old.values()) if (!now.has(i.id) && i.measure !== "annual fee") res.removed.push(i);
  const unmatched = [...fixed.keys()].filter((id) => !res.corrected.some((c) => c.id === id));
  if (unmatched.length) throw new Error(`newsletter corrections for ${date} match no change: ${unmatched.join(", ")}`);
  return res;
}
