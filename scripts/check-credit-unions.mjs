// scripts/check-credit-unions.mjs
// Confirms each personal loan APR in data/credit-unions.json is still on the
// credit union's own page. Credit unions aren't on CCPC's comparison tool, so
// their own page is the only source. For each one it fetches `url` and looks
// for `match` (the figure as the page prints it, e.g. "9.28% APR").
//
// Deterministic, no LLM, and it never writes data/credit-unions.json: a
// CHANGED row lists the APR figures now on the page, for a person to check.
// A page that serves a bot challenge or fails to load is UNREACHABLE, never
// worked around.
//
// Run:  node scripts/check-credit-unions.mjs
// Writes rates/credit-unions-check-<date>.md.
//
// Exit codes: 0 = every figure found; 3 = finished, rows need review
// (CHANGED / UNREACHABLE); anything else = the script itself broke.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const USER_AGENT = "BorrowClever-RateChecker/1.0 (+https://borrowclever.ie)";
const ROOT = new URL("../", import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function pageText(html) {
  return String(html)
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&ndash;/g, "–").replace(/&percnt;/g, "%")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

const norm = (s) => s.replace(/\s+/g, "").toLowerCase();
export const hasFigure = (text, match) => norm(text).includes(norm(match));
export const aprFigures = (text) => [...new Set([...text.matchAll(/\d{1,2}(?:\.\d{1,2})?\s?%\s?\(?APR/gi)].map((m) => m[0].replace(/\s+/g, " ")))];

async function main() {
  const { meta, creditUnions } = JSON.parse(readFileSync(new URL("data/credit-unions.json", ROOT), "utf8"));
  const rows = [];
  for (const cu of creditUnions) {
    let status, found = "";
    try {
      const res = await fetch(cu.url, { headers: { "User-Agent": USER_AGENT }, redirect: "follow", signal: AbortSignal.timeout(20000) });
      const html = await res.text();
      if (!res.ok || /cf-chl|challenge-platform|Just a moment/i.test(html)) status = "UNREACHABLE";
      else {
        const text = pageText(html);
        status = hasFigure(text, cu.match) ? "OK" : "CHANGED";
        if (status === "CHANGED") found = aprFigures(text).slice(0, 8).join(", ") || "no APR figures";
      }
      if (status === "UNREACHABLE") found = `HTTP ${res.status}`;
    } catch (e) {
      status = "UNREACHABLE"; found = e.name;
    }
    rows.push({ cu, status, found });
    console.log(`${status.padEnd(11)} ${cu.name}: ${cu.apr}% APR${found ? ` (page: ${found})` : ""}`);
    await sleep(1000);
  }
  const date = new Date().toISOString().slice(0, 10);
  const bad = rows.filter((r) => r.status !== "OK");
  const md = [
    `# Credit union loan rate check, ${date}`,
    "",
    `Figures in data/credit-unions.json (last checked by hand ${meta.checked}) against each credit union's own page.`,
    "",
    bad.length ? `**${bad.length} of ${rows.length} need review.** For each CHANGED row, open the page, find the personal loan APR and update data/credit-unions.json (apr, rate, note, match), then run node scripts/build-purpose-pages.mjs.` : `All ${rows.length} figures found on their pages.`,
    "",
    "| Credit union | Our APR | Status | On the page now |",
    "|---|---|---|---|",
    ...rows.map((r) => `| [${r.cu.name}](${r.cu.url}) | ${r.cu.apr}% | ${r.status} | ${r.found} |`),
    "",
  ].join("\n");
  mkdirSync(new URL("rates/", ROOT), { recursive: true });
  writeFileSync(new URL(`rates/credit-unions-check-${date}.md`, ROOT), md);
  console.log(`credit unions: ${rows.length - bad.length} of ${rows.length} OK.`);
  if (bad.length) process.exitCode = 3;
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exitCode = 1; });
