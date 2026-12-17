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
const feeText = (a) => `${a.feeUpTo ? "up to " : ""}${eur(a.monthlyFee)} a month`;
const listNames = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
// Lowest percentage in a foreign-card fee ("1.75% (min €0.45…)" → 1.75); 0 if it starts "Free".
const fxPct = (a) => (/^free/i.test(a.foreignCard || "") ? 0 : Number(/(\d+(?:\.\d+)?)%/.exec(a.foreignCard || "")?.[1] ?? NaN));

// "Which current account is best for you?": one card per need, each built
// from data/current-accounts.json so it moves with the fees. A card whose
// accounts are missing is left out.
function picks(accounts, f) {
  const out = [];
  const freeNames = f.free.map(name);
  if (f.free.length) {
    const a = f.free[0];
    out.push(["No monthly fee", listNames(freeNames), `${f.free.length === 1 ? "Free" : "All free"} for anyone, with no conditions. ${a.branches ? "" : "App only: no branches"}${a.overdraft === false ? " and no overdraft" : ""}.`.replace(/\\. \\.$/, ".")]);
  }
  const branch = accounts.filter((a) => a.branches).sort((a, b) => a.monthlyFee - b.monthlyFee);
  if (branch.length) {
    const [low, ...rest] = branch;
    const banks = rest.filter((a) => ["AIB", "Bank of Ireland", "PTSB"].includes(a.provider));
    out.push(["You want a branch", name(low), `${feeText(low).replace(/^./, (c) => c.toUpperCase())}${low.freeIf && /varies/i.test(low.freeIf) ? ", and the fee varies by credit union" : ""}. ${banks.length ? `Among the banks: ${banks.map((a) => `${a.provider} ${eur(a.monthlyFee)}`).join(", ")} a month.` : ""}`.trim()]);
  }
  const waived = accounts.filter((a) => ["AIB", "Bank of Ireland", "PTSB"].includes(a.provider) && a.monthlyFee > 0);
  if (waived.length) {
    const list = waived.map((a) => `<li><strong>${esc(a.provider)}:</strong> ${esc(a.freeIf.replace(/^Free for /, "free for "))}</li>`);
    out.push(["A bank fee waived", "If you qualify", "Otherwise these accounts cost €6 to €8 a month, €72 to €96 a year.".replace("€6 to €8", `${eur(f.bankLow)} to ${eur(f.bankHigh)}`).replace("€72 to €96", `${eur(f.bankLow * 12)} to ${eur(f.bankHigh * 12)}`), `<ul class="ca-pick-list">${list.join("")}</ul>`]);
  }
  const fx = accounts.filter((a) => !Number.isNaN(fxPct(a))).sort((a, b) => fxPct(a) - fxPct(b) || a.monthlyFee - b.monthlyFee);
  if (fx.length > 1) {
    const best = fx[0];
    const bankFx = accounts.filter((a) => a.branches).map(fxPct).filter((n) => !Number.isNaN(n));
    out.push(["Spending in other currencies", name(best), `${best.foreignCard}.${bankFx.length ? ` Accounts with branches add ${Math.min(...bankFx)}% to ${Math.max(...bankFx)}%.` : ""}`]);
  }
  const freeAtm = accounts.filter((a) => /^free in euro/i.test(a.atm || ""));
  if (freeAtm.length) {
    const others = accounts.filter((a) => !freeAtm.includes(a) && a.monthlyFee === 0);
    out.push(["Taking out cash often", listNames(freeAtm.map((a) => a.provider)), `No charge for euro ATM withdrawals, apart from the debit card stamp duty.${others.length ? ` ${others.map((a) => `${name(a)}: ${a.atm.charAt(0).toLowerCase()}${a.atm.slice(1)}`).join("; ")}.` : ""}`]);
  }
  return out.map(([need, title, text, extra = ""]) => `      <div class="ca-pick">
        <h3>${esc(need)}</h3>
        <div class="ca-pick-name">${esc(title)}</div>
        ${extra}<p>${esc(text)}</p>
      </div>`).join("\n");
}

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
  <style>
  /* The overview and main table break out of the 860px article column on wide screens */
  .ca-wide { width: min(1100px, 88vw); margin-left: calc(50% - min(1100px, 88vw) / 2); }
  .ca-table .rate-table thead th { white-space: normal; }
  .ca-table .rate-table tbody th { min-width: 9.5rem; }
  .ca-picks { margin-bottom: 2.5rem; }
  .ca-picks-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem; margin-top: 1.25rem; }
  .ca-pick { background: #1a1a1a; border: 1px solid rgba(255,255,255,0.07); border-radius: 14px; padding: 1.25rem; }
  .content .ca-pick h3 { font-size: 0.72rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #22c55e; margin: 0 0 0.35rem; }
  .ca-pick-name { font-size: 1rem; font-weight: 800; color: #f0f0f0; margin-bottom: 0.45rem; letter-spacing: -0.01em; }
  .content .ca-pick p { font-size: 0.82rem; color: rgba(255,255,255,0.88); line-height: 1.6; margin: 0; }
  .content .ca-pick-list { list-style: none; margin: 0 0 0.5rem; padding: 0; display: block; font-size: 0.82rem; color: rgba(255,255,255,0.88); line-height: 1.5; }
  .ca-pick-list li { margin-bottom: 0.35rem; }
  @media (max-width: 900px) { .ca-wide { width: auto; margin-left: 0; } }
  @media (max-width: 760px) { .ca-table .rate-table tbody th { min-width: 0; } .ca-table .rate-table td, .ca-table .rate-table th { padding-left: 0.6rem; padding-right: 0.6rem; } }
  </style>
  <section class="ca-picks ca-wide" id="which-account">
    <h2>Which current account is best for you?</h2>
    <p>The cheapest account depends on whether you want a branch, whether a bank will waive its fee for you, how often you take out cash and how much you spend in other currencies. These picks come from the accounts in the table below and change when the fees do. <a href="/how-we-check-rates.html">How we check rates</a>.</p>
    <div class="ca-picks-grid">
${picks(accounts, f)}
    </div>
  </section>

  <h2>Every current account, cheapest first</h2>
  <p>Ranked by the account's own monthly fee. Fees checked ${longDate(f.checked)} on each provider's fee page and the <a href="${esc(meta.ccpc)}" rel="nofollow noopener">CCPC current account comparison</a>.</p>
  <div class="ca-table ca-wide">${table([["#", "m-hide"], ["Account"], ["Fee a month", "num"], ["ATM withdrawals in Ireland", "m-hide"], ["Card payments in other currencies", "m-hide"], ["Service"]], rows)}</div>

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
