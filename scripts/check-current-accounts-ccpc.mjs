// scripts/check-current-accounts-ccpc.mjs
//
// Checks the monthly fee of every account in data/current-accounts.json
// against CCPC's current account comparison (ccpc.ie → Compare current
// accounts), which reads from compare.ccpc.ie. Run by the fortnightly rate
// check, so /current-accounts.html can't drift for months unnoticed.
//
// Accounts are matched by CCPC's numeric product Id (CCPC_MATCH below), not by
// name. An account with no entry is one CCPC doesn't list and is reported as
// "check by hand". CCPC accounts we don't list (student accounts, EBS) are
// listed for information only.
//
// Never writes to data/current-accounts.json: it only detects and reports.
//
// Run:  node scripts/check-current-accounts-ccpc.mjs
//
// Exit codes: 0 = every matched account agrees with CCPC; 3 = finished, but
// rows need review or CCPC could not be reached (see rates/current-accounts-
// check-<date>.md); anything else = the script itself broke. The fortnightly
// workflow fails only on "anything else".

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fetchCcpcCurrentAccounts, ccpcAttr, CCPC_CA_FEE } from "./lib/ccpc.mjs";
import { monthlyFeeFromCcpc } from "./lib/current-account-fee.mjs";

// data/current-accounts.json id → CCPC product Id (checked 2026-12-16).
export const CCPC_MATCH = {
  "revolut-standard": 3282,
  "credit-union-current": 1494,
  "bunq-core": 3148,
  "aib-personal": 165,
  "boi-personal": 68,
  "anpost-current": 952,
  "ptsb-explore": 414,
  "bunq-pro": 3150,
  "bunq-elite": 3176,
};

// Known, already-explained disagreements: still listed, but not counted as
// needing review. Remove an entry once CCPC and the provider agree.
const KNOWN = {
  "bunq-elite": "bunq's own pricing page says €19.99 a month; CCPC says €18.99. The page uses bunq's figure and says so.",
};

const eur = (n) => `€${n.toFixed(2)}`;

async function main() {
  const date = new Date().toISOString().slice(0, 10);
  const { accounts } = JSON.parse(readFileSync(new URL("../data/current-accounts.json", import.meta.url), "utf8"));
  const res = await fetchCcpcCurrentAccounts();
  const lines = [`# Current account check: ${date}`, "", "Monthly fees in data/current-accounts.json against CCPC's current account comparison.", ""];
  let review = 0;

  if (!res.ok) {
    review++;
    lines.push(`**CCPC ${res.runStatus}:** ${res.detail}. Nothing was checked; check the fees on the providers' own pages.`);
  } else {
    const byId = new Map(res.data.map((p) => [p.Id, p]));
    lines.push("| Account | Ours | CCPC | CCPC last edited | Result |", "| --- | --- | --- | --- | --- |");
    for (const a of accounts) {
      const name = a.provider === "Credit unions" ? a.account : `${a.provider} ${a.account}`;
      const id = CCPC_MATCH[a.id];
      const p = id && byId.get(id);
      if (!p) {
        review++;
        lines.push(`| ${name} | ${eur(a.monthlyFee)} | — | — | ${id ? "NOT_FOUND on CCPC (product may have been renamed or withdrawn)" : "check by hand (not on CCPC)"} |`);
        continue;
      }
      const raw = ccpcAttr(p, CCPC_CA_FEE);
      const theirs = monthlyFeeFromCcpc(raw);
      let result;
      if (theirs === null) { review++; result = `PARSE_FAILED: "${raw}"`; }
      else if (Math.abs(theirs - a.monthlyFee) < 0.005) result = "OK";
      else if (KNOWN[a.id]) result = `KNOWN: ${KNOWN[a.id]}`;
      else { review++; result = `CHANGED: CCPC ${eur(theirs)} a month, we list ${eur(a.monthlyFee)}`; }
      lines.push(`| ${name} | ${eur(a.monthlyFee)} | ${theirs === null ? raw : eur(theirs)} | ${String(p.LastEdited || "").slice(0, 10)} | ${result} |`);
    }
    const ours = new Set(Object.values(CCPC_MATCH));
    const extra = res.data.filter((p) => !ours.has(p.Id));
    if (extra.length) {
      lines.push("", "**On CCPC but not on our page** (for information):", "");
      for (const p of extra) lines.push(`- ${p.ProviderName} ${p.ProductName}: ${ccpcAttr(p, CCPC_CA_FEE)} a quarter`);
    }
  }
  lines.push("", review ? `**${review} row(s) need review.** Correct data/current-accounts.json from the provider's own fee page, then run node scripts/build-current-accounts.mjs.` : "All accounts agree with CCPC.");

  mkdirSync(new URL("../rates/", import.meta.url), { recursive: true });
  writeFileSync(new URL(`../rates/current-accounts-check-${date}.md`, import.meta.url), lines.join("\n") + "\n");
  console.log(lines.join("\n"));
  if (review > 0) process.exitCode = 3;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(e); process.exitCode = 1; });
}
