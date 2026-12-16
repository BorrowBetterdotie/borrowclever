// scripts/build-current-accounts.mjs
// Writes /current-accounts.html: every Irish personal current account we
// list, ranked by what the account itself costs a year, with the conditions
// that make it free, ATM and foreign-card fees, and deposit protection.
//
//   current-accounts.html  ← data/current-accounts.json
//
// Every figure is in the data file with its source URL. The page is dated by
// meta.last_full_review, never today, so a rebuild without new data changes
// nothing. Output goes through applySiteChrome (via articlePage), so
// apply-site-chrome.mjs --check stays clean.
//
// Run:  node scripts/build-current-accounts.mjs [--check]   (part of npm run build)

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { articlePage, table } from "./lib/article-page.mjs";
import { esc, longDate } from "./lib/rate-facts.mjs";

const root = new URL("../", import.meta.url);
const check = process.argv.includes("--check");
const PATH = "current-accounts.html";

export function loadAccounts() {
  const d = JSON.parse(readFileSync(new URL("data/current-accounts.json", root), "utf8"));
  const accounts = [...d.accounts].sort((a, b) => a.monthlyFee - b.monthlyFee || a.provider.localeCompare(b.provider));
  return { meta: d.meta, accounts };
}

const eur = (n) => (Number.isInteger(n) ? `€${n}` : `€${n.toFixed(2)}`);
const yearly = (a) => eur(Math.round(a.monthlyFee * 12 * 100) / 100);
const name = (a) => (a.provider === "Credit unions" ? a.account : `${a.provider} ${a.account}`);
const overdraft = (a) => (a.overdraft === true ? "Yes" : a.overdraft === false ? "No" : "Not listed");

export function currentAccountFacts({ meta, accounts }) {
  const free = accounts.filter((a) => a.monthlyFee === 0);
  const banks = accounts.filter((a) => a.branches && a.monthlyFee > 0 && !a.feeUpTo);
  const bankFees = banks.map((a) => a.monthlyFee);
  return {
    checked: meta.last_full_review,
    free,
    count: accounts.length,
    bankLow: Math.min(...bankFees),
    bankHigh: Math.max(...bankFees),
  };
}

function build() {
  const data = loadAccounts();
  const { meta, accounts } = data;
  const f = currentAccountFacts(data);
  if (accounts.length < 5 || !f.free.length) throw new Error("current accounts: not enough data");
  const big = accounts.filter((a) => ["AIB", "Bank of Ireland", "PTSB"].includes(a.provider));
  const rows = accounts.map((a, i) => `    <tr${a.monthlyFee === 0 ? ' class="best"' : ""}><td class="m-hide">${i + 1}</td><th scope="row">${esc(name(a))}<span class="sub">${esc(a.freeIf)}</span></th><td class="num rate">${a.feeUpTo ? "up to " : ""}${eur(a.monthlyFee)}<span class="sub">${a.feeUpTo ? "up to " : ""}${yearly(a)} a year</span></td><td class="m-hide">${esc(a.atm)}</td><td class="m-hide">${esc(a.foreignCard)}</td><td>${a.branches ? "Branches" : "App only"}<span class="sub">Overdraft: ${overdraft(a)}</span></td></tr>`);
  const protRows = accounts.map((a) => `    <tr><th scope="row">${esc(name(a))}</th><td>${esc(a.protection)}</td><td class="m-hide">${esc(a.notes)} <a href="${esc(a.source)}" rel="nofollow noopener">Source</a></td></tr>`);
  const freeNames = f.free.map(name).join(" and ");
  const body = `
  <style>.ca-table .rate-table tbody th { min-width: 9.5rem; } @media (max-width: 640px) { .ca-table .rate-table tbody th { min-width: 0; } }</style>
  <div class="pick">
    <div class="pick-label">Cheapest current account</div>
    <div class="pick-name">${esc(freeNames)}: no monthly fee</div>
    <p>AIB, Bank of Ireland, PTSB and An Post Money charge ${eur(f.bankLow)} to ${eur(f.bankHigh)} a month, or ${eur(f.bankLow * 12)} to ${eur(f.bankHigh * 12)} a year, unless you qualify for a free account; a credit union current account costs up to €4. ${esc(f.free[0].provider)} has no branches and no overdraft, and deposits are protected by the ${esc(f.free[0].protection.replace(/ \(.*\)$/, ""))}.</p>
  </div>

  <h2>Every current account, cheapest first</h2>
  <p>Ranked by the account's own monthly fee. Fees checked ${longDate(f.checked)} on each provider's fee page and the <a href="${esc(meta.ccpc)}" rel="nofollow noopener">CCPC current account comparison</a>.</p>
  <div class="ca-table">${table([["#", "m-hide"], ["Account"], ["Fee a month", "num"], ["ATM withdrawals in Ireland", "m-hide"], ["Card payments in other currencies", "m-hide"], ["Service"]], rows)}</div>

  <h2>Can you get a free current account in Ireland?</h2>
  <p>Yes, in two ways. ${esc(freeNames)} charges nothing a month for anyone. And the banks waive their fee for some customers:</p>
  <ul>
${big.map((a) => `    <li><strong>${esc(a.provider)}:</strong> ${esc(a.freeIf)}.</li>`).join("\n")}
  </ul>
  <p>An Post Money charges €2 a month instead of €6 if you are 16 to 22. If you have no current account, banks also offer a basic bank account; AIB's has no fee.</p>

  <h2>What else do you pay on a current account?</h2>
  <p><strong>Stamp duty on your debit card.</strong> ${esc(meta.stampDuty)}</p>
  <p><strong>Spending in other currencies.</strong> The Irish banks add 1.75% to 2% to card payments outside the euro, and An Post adds 3%. Revolut is free on weekdays up to €1,000 a month and bunq adds 0.5%, so an app account can be cheaper for holidays even if you keep your main account at a bank.</p>
  <p><strong>Overdrafts.</strong> AIB, Bank of Ireland, PTSB and the credit unions offer them, with a yearly facility fee of €25 to €30 on top of interest. Revolut and An Post don't.</p>

  <h2>Is my money protected in a current account?</h2>
  <p>Money in an Irish bank or credit union is covered up to €100,000 per person by the Irish Deposit Guarantee Scheme. Revolut and bunq are covered by their home countries' schemes, to the same limit. An Post Money is a payment institution rather than a bank, so its account is not a bank deposit.</p>
  ${table([["Account"], ["Deposit protection"], ["Notes", "m-hide"]], protRows)}

  <p><a href="/savings.html">Earning nothing on your balance? Compare savings accounts →</a></p>`;

  const year = f.checked.slice(0, 4);
  return articlePage({
    path: PATH,
    title: `Compare Current Accounts in Ireland ${year}: Monthly Fees from €0`,
    h1: "Compare current accounts in Ireland",
    description: `Every Irish current account ranked by monthly fee: ${freeNames} at €0, AIB and Bank of Ireland at €6, PTSB at €8. Who gets a free account, ATM and foreign-card fees, and deposit protection.`,
    eyebrow: "Current accounts",
    sub: `${f.count} personal current accounts from Irish banks, credit unions, An Post and the app banks, ranked by what the account costs. Fees checked ${longDate(f.checked)}.`,
    body,
    faqs: [
      { q: "What is the cheapest current account in Ireland?", a: `${freeNames} has no monthly fee. Among accounts with branches, the credit union current account costs up to €4 a month, and AIB, Bank of Ireland and An Post Money charge €6. Fees checked ${longDate(f.checked)}.` },
      { q: "Can I get a free current account at an Irish bank?", a: "Yes, if you qualify: AIB and Bank of Ireland waive the fee for customers aged 66 or over, students and recent graduates, and AIB also for customers paying an AIB mortgage from the account. PTSB's Student Account is free, and AIB's Basic Bank Account has no fee." },
      { q: "Do I pay stamp duty on a debit card in Ireland?", a: "Yes, on cards issued in Ireland: €0.12 per ATM withdrawal in Ireland, capped at €2.50 a year for an ATM-only card or €5 for a card also used for purchases, charged each January." },
    ],
    crumbs: [],
    related: [{ href: "/savings.html", label: "Compare savings accounts" }, { href: "/loans.html", label: "Compare personal loans" }],
    dateIso: f.checked,
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { path, html } = build();
  const file = new URL(path, root);
  const before = existsSync(file) ? readFileSync(file, "utf8") : "";
  const stale = before !== html;
  if (stale && !check) writeFileSync(file, html);
  console.log(`current accounts: ${stale ? (check ? "out of date" : "updated") : "up to date"}.`);
  if (check && stale) process.exit(1);
}
