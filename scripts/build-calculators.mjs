// scripts/build-calculators.mjs
// Writes four single-purpose calculators under calculator/, each on its own
// page so each can rank for its own search:
//
//   calculator/how-much-can-i-borrow.html   monthly budget → loan size
//   calculator/credit-card-payoff.html      balance + payment → months, interest
//   calculator/balance-transfer.html        stay vs move to a 0%/low intro offer
//   calculator/savings-after-dirt.html      deposit (+ top-ups) → interest after DIRT
//
// Each page embeds the current rates (loans, cards and their balance-transfer
// offers, savings AERs) from products.json and data/*.json, plus the shared
// maths in lib/amortization.mjs, so the calculators move with each rate
// check. All maths runs in the browser; nothing typed leaves the page.
// Pages are dated by the data's review date, never today.
// (calculator/index.html, the loan + consolidation calculator, is separate:
// scripts/build-calculator.mjs.)
//
// Run:  node scripts/build-calculators.mjs [--check]   (part of npm run build)

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { articlePage } from "./lib/article-page.mjs";
import { loadData, rateNum } from "./lib/rate-facts.mjs";

const root = new URL("../", import.meta.url);
const check = process.argv.includes("--check");
const data = loadData();
const lib = readFileSync(new URL("lib/amortization.mjs", root), "utf8").replace(/^export /gm, "");
const latest = (...d) => d.filter(Boolean).sort().at(-1);
const GREEN = new Set(["sbci-energy", "green-personal", "green-car-home"]);

// ── Data for the pages ─────────────────────────────────────────────────────
const loans = data.products
  .filter((p) => p.category === "loan" && !GREEN.has(p.product) && rateNum(p.rate))
  .map((p) => ({ label: p.name, rate: rateNum(p.rate) }))
  .sort((a, b) => a.rate - b.rate);
const cards = data.products
  .filter((p) => p.category === "card" && rateNum(p.apr))
  .map((p) => ({ label: p.name, rate: rateNum(p.apr) }))
  .sort((a, b) => a.rate - b.rate);
// Balance-transfer offers: "0% on balance transfers for 7 months …" → intro
// rate and months; after the offer the balance reverts to the card's
// standard purchase rate (its APR if none is listed).
const btOffers = data.cardsData.cards
  .map((c) => {
    const m = /([\d.]+)%[^.]*?balance transfers?[^.]*?(\d+)\s*months/i.exec(c.balanceTransferOffer || "");
    if (!m) return null;
    const revert = rateNum(String(c.purchaseRate || "")) || Number(c.apr);
    return { label: `${c.lender} ${c.product}`, intro: Number(m[1]), months: Number(m[2]), revert, cap: /capped at €([\d,]+)/i.exec(c.balanceTransferOffer)?.[1] || null };
  })
  .filter(Boolean)
  .sort((a, b) => a.intro - b.intro || b.months - a.months);
const savings = data.savingsData.savings
  .filter((s) => typeof s.aer === "number")
  .map((s) => ({ label: `${s.lender} ${s.product}`, aer: s.aer, type: s.accountType }))
  .sort((a, b) => b.aer - a.aer);

const loanDate = data.loansData.meta.last_full_review;
const cardDate = data.cardsData.meta.last_full_review;
const savingsDate = data.savingsData.meta.last_full_review;

// ── Shared UI ──────────────────────────────────────────────────────────────
const CSS = `<style>
.calc-panel { background: #141414; border: 1px solid rgba(255,255,255,0.08); border-radius: 14px; padding: 1.5rem; margin: 0 0 2rem; }
.calc-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem 1.25rem; }
.calc-grid .full { grid-column: 1 / -1; }
.calc-field label { display: block; font-size: 0.75rem; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: #999; margin-bottom: 0.4rem; }
.calc-field input, .calc-field select { width: 100%; padding: 0.7rem 0.85rem; font-family: inherit; font-size: 1rem; color: #f0f0f0; background: #1c1c1c; border: 1.5px solid rgba(255,255,255,0.12); border-radius: 10px; outline: none; }
.calc-field input:focus, .calc-field select:focus { border-color: #22c55e; }
.calc-field .hint { font-size: 0.75rem; color: #888; margin-top: 0.35rem; }
.results { margin-top: 1.5rem; display: grid; grid-template-columns: repeat(3, 1fr); gap: 1rem; }
.result-card { background: #111; border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; padding: 1.1rem 1.25rem; }
.result-card .lbl { font-size: 0.72rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #888; margin-bottom: 0.4rem; }
.result-card .val { font-size: 1.5rem; font-weight: 800; color: #22c55e; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
.result-card .sub { font-size: 0.75rem; color: #888; margin-top: 0.3rem; }
.verdict { margin-top: 1.5rem; border-radius: 12px; padding: 1.1rem 1.4rem; font-size: 0.92rem; line-height: 1.6; background: rgba(34,197,94,0.08); border: 1px solid rgba(34,197,94,0.3); color: #d1fae5; }
.verdict.warn { background: rgba(251,191,36,0.07); border-color: rgba(251,191,36,0.3); color: #fde68a; }
@media (max-width: 720px) { .calc-grid, .results { grid-template-columns: 1fr; } }
</style>`;

const field = (id, label, input, hint = "") => `      <div class="calc-field"><label for="${id}">${label}</label>${input}${hint ? `<div class="hint">${hint}</div>` : ""}</div>`;
const num = (id, value, attrs) => `<input type="number" id="${id}" value="${value}" ${attrs} inputmode="decimal">`;
const select = (id) => `<select id="${id}"></select>`;
const results = (ids) => `    <div class="results">\n${ids.map(([id, lbl]) => `      <div class="result-card"><div class="lbl">${lbl}</div><div class="val" id="${id}">–</div><div class="sub" id="${id}-sub"></div></div>`).join("\n")}\n    </div>\n    <div class="verdict" id="verdict" aria-live="polite"></div>`;

// Common script: formatting, rate dropdowns that fill the rate box, and
// recalculation on every input.
const COMMON = `
const $ = (id) => document.getElementById(id);
const eur = (n) => "€" + Math.round(n).toLocaleString("en-IE");
const v = (id) => Math.max(0, parseFloat($(id).value) || 0);
const yrsMonths = (m) => { const y = Math.floor(m / 12), r = m % 12; return [y && y + (y === 1 ? " year" : " years"), r && r + (r === 1 ? " month" : " months")].filter(Boolean).join(" ") || "0 months"; };
function fillRates(selId, rateId, list, fmt) {
  const sel = $(selId);
  sel.innerHTML = list.map((p, i) => '<option value="' + i + '">' + fmt(p) + '</option>').join("") + '<option value="custom">Custom rate</option>';
  sel.addEventListener("change", () => { if (sel.value !== "custom") $(rateId).value = list[sel.value].rate ?? list[sel.value].aer; calc(); });
  $(rateId).addEventListener("input", () => { sel.value = "custom"; });
  $(rateId).value = list[0].rate ?? list[0].aer;
}
document.querySelectorAll(".calc-panel input, .calc-panel select").forEach((el) => el.addEventListener("input", () => calc()));`;

const script = (js) => `<script>\n${lib}\n${COMMON}\n${js}\ncalc();\n</script>`;

function write(path, opts) {
  return articlePage({ path, crumbs: [{ name: "Calculators", href: "/calculator/" }], ...opts });
}

// ── 1. How much can I borrow ───────────────────────────────────────────────
const borrow = write("calculator/how-much-can-i-borrow.html", {
  title: "How Much Can I Borrow? Personal Loan Calculator Ireland",
  h1: "How much can I borrow?",
  description: "Enter what you can repay each month and see how big a personal loan that covers at current Irish lender rates, and what it costs in interest.",
  eyebrow: "Borrowing calculator",
  sub: "Start from what you can afford each month, not the loan amount. Uses current Irish personal loan rates, or your own. Everything runs in your browser.",
  dateIso: loanDate,
  body: `${CSS}
  <section class="calc-panel" aria-label="How much can I borrow">
    <div class="calc-grid">
${field("budget", "Monthly repayment you can afford (€)", num("budget", 300, 'min="20" max="5000" step="10"'))}
${field("term", "Term (months)", num("term", 60, 'min="6" max="120" step="1"'), "Most Irish personal loans run up to 5–7 years; a few go to 10.")}
${field("product", "Rate from a current loan", select("product"))}
${field("rate", "Rate (% APR)", num("rate", 7, 'min="0" max="30" step="0.01"'))}
    </div>
${results([["r-loan", "You could borrow"], ["r-interest", "Total interest"], ["r-total", "Total repaid"]])}
  </section>

  <h2>How this works</h2>
  <p>A loan's monthly repayment depends on the amount, the rate and the term. This turns that round: given the repayment you can afford, it works out the largest loan it pays off over the term, using the standard loan formula. A longer term lets the same repayment cover a bigger loan, but you pay more interest.</p>
  <p>The rates listed are each lender's rate for a €10,000 loan. Several lenders charge less on bigger loans, so check the <a href="/examples/20000-euro-loan-ireland.html">rate at your amount</a>. Lenders also decide how much to lend you from your income and outgoings, so this is a guide to what a repayment buys, not an offer.</p>`,
  faqs: [
    { q: "How much can I borrow on a personal loan in Ireland?", a: "Irish lenders lend up to €50,000–€75,000 on a personal loan, subject to your income and existing repayments. What a given monthly repayment covers depends on the rate and term: €300 a month over five years at 7% pays off a loan of about €15,000." },
    { q: "Does a longer term let me borrow more?", a: "Yes. Spreading the same monthly repayment over more months covers a bigger loan, but the total interest rises, and lenders cap how long they lend for." },
  ],
  related: [{ href: "/loans.html", label: "Compare all personal loan rates" }, { href: "/calculator/", label: "Loan repayment calculator" }, { href: "/examples/20000-euro-loan-ireland.html", label: "A €20,000 loan, worked out" }],
});
borrow.html = borrow.html.replace("<!-- bc:analytics:start -->", `${script(`
const LOANS = ${JSON.stringify(loans)};
fillRates("product", "rate", LOANS, (p) => p.label + " — " + p.rate + "%");
function calc() {
  const pay = v("budget"), n = Math.round(v("term")), r = v("rate");
  if (!pay || !n) return;
  const i = monthlyRate(r);
  const principal = i ? pay * (1 - Math.pow(1 + i, -n)) / i : pay * n;
  const total = pay * n;
  $("r-loan").textContent = eur(principal);
  $("r-loan-sub").textContent = "at " + r + "% over " + yrsMonths(n);
  $("r-interest").textContent = eur(total - principal);
  $("r-total").textContent = eur(total);
  const longer = n + 12 <= 120 ? (i ? pay * (1 - Math.pow(1 + i, -(n + 12))) / i : pay * (n + 12)) : null;
  $("verdict").textContent = longer ? "One more year (" + yrsMonths(n + 12) + ") would let " + eur(pay) + " a month cover " + eur(longer) + ", " + eur(longer - principal) + " more, but cost " + eur(pay * (n + 12) - longer - (total - principal)) + " more in interest." : "";
}`)}\n\n<!-- bc:analytics:start -->`);

// ── 2. Credit card payoff ──────────────────────────────────────────────────
const payoffPage = write("calculator/credit-card-payoff.html", {
  title: "Credit Card Payoff Calculator Ireland: How Long to Clear Your Balance",
  h1: "Credit card payoff calculator",
  description: "How long it takes to clear a credit card balance at your monthly payment, what it costs in interest, and what you'd need to pay to clear it in one or two years. Current Irish card rates.",
  eyebrow: "Card payoff calculator",
  sub: "Enter your balance and what you pay each month to see when you'll be clear, what it costs, and what paying more saves. Everything runs in your browser.",
  dateIso: cardDate,
  body: `${CSS}
  <section class="calc-panel" aria-label="Credit card payoff">
    <div class="calc-grid">
${field("balance", "Card balance (€)", num("balance", 3000, 'min="50" max="50000" step="50"'))}
${field("payment", "Monthly payment (€)", num("payment", 120, 'min="5" max="10000" step="5"'), "Assumes no new spending on the card.")}
${field("product", "Rate from a current card", select("product"))}
${field("rate", "Interest rate (% APR)", num("rate", 22.9, 'min="0" max="40" step="0.01"'), "Use your card's purchase rate from your statement if you know it.")}
    </div>
${results([["r-time", "Time to clear"], ["r-interest", "Total interest"], ["r-12", "To clear in 12 months"]])}
  </section>

  <h2>Why do small payments cost so much?</h2>
  <p>Card interest is charged monthly on what you still owe, so while the balance is high most of each payment goes on interest. Paying a little more each month shortens the time to clear and cuts the interest by more than you might expect. Every Irish credit card also costs €30 a year in government stamp duty, which this doesn't include.</p>
  <p>If you can't clear the balance quickly, a <a href="/calculator/balance-transfer.html">balance transfer</a> to a 0% card or a <a href="/loans.html">personal loan</a> at a lower rate may cost less.</p>`,
  faqs: [
    { q: "How long will it take to pay off my credit card?", a: "It depends on the balance, the rate and your payment. €3,000 at 22.9% APR paid off at €120 a month takes almost three years (34 months) and costs about €970 in interest; at €200 a month it takes 18 months and costs about €500." },
    { q: "Is it better to pay off a credit card with a personal loan?", a: "Often, if the loan rate is well below the card's and you stop using the card. Irish personal loans start around 6.5–7% APR against 14–23% on most cards." },
  ],
  related: [{ href: "/cards.html", label: "Compare all Irish credit cards" }, { href: "/calculator/balance-transfer.html", label: "Balance transfer calculator" }, { href: "/guides/debt-consolidation-loans-ireland.html", label: "Debt consolidation loans" }],
});
payoffPage.html = payoffPage.html.replace("<!-- bc:analytics:start -->", `${script(`
const CARDS = ${JSON.stringify(cards)};
fillRates("product", "rate", CARDS, (p) => p.label + " — " + p.rate + "%");
$("product").value = String(CARDS.findIndex((c) => c.rate >= 22) >= 0 ? CARDS.findIndex((c) => c.rate >= 22) : 0); $("rate").value = CARDS[$("product").value].rate;
function calc() {
  const bal = v("balance"), pay = v("payment"), r = v("rate");
  if (!bal) return;
  const p = payoff(bal, r, pay);
  const need12 = monthlyPayment(bal, r, 12), need24 = monthlyPayment(bal, r, 24);
  $("r-12").textContent = eur(need12) + "/mo";
  $("r-12-sub").textContent = "or " + eur(need24) + "/mo over 24 months";
  if (!p) {
    $("r-time").textContent = "Never"; $("r-time-sub").textContent = ""; $("r-interest").textContent = "–";
    $("verdict").className = "verdict warn";
    $("verdict").textContent = eur(pay) + " a month doesn't cover the interest (" + eur(bal * monthlyRate(r)) + " in the first month), so the balance never falls.";
    return;
  }
  $("r-time").textContent = yrsMonths(p.months);
  $("r-time-sub").textContent = p.months + " payments";
  $("r-interest").textContent = eur(p.totalInterest);
  const more = payoff(bal, r, pay + 50);
  $("verdict").className = "verdict";
  $("verdict").textContent = "Paying " + eur(pay + 50) + " a month instead would clear it in " + yrsMonths(more.months) + " and save " + eur(p.totalInterest - more.totalInterest) + " in interest.";
}`)}\n\n<!-- bc:analytics:start -->`);

// ── 3. Balance transfer ────────────────────────────────────────────────────
const btPage = write("calculator/balance-transfer.html", {
  title: "Balance Transfer Calculator Ireland: How Much Would You Save?",
  h1: "Balance transfer calculator",
  description: "Compare keeping a credit card balance where it is with moving it to an Irish 0% or low-rate balance transfer offer, including the transfer fee and the rate after the offer ends.",
  eyebrow: "Balance transfer calculator",
  sub: "See what moving your card balance to a current Irish balance-transfer offer saves, after any fee and once the offer ends. Everything runs in your browser.",
  dateIso: cardDate,
  body: `${CSS}
  <section class="calc-panel" aria-label="Balance transfer">
    <div class="calc-grid">
${field("balance", "Balance to move (€)", num("balance", 3000, 'min="100" max="30000" step="50"'))}
${field("payment", "Monthly payment (€)", num("payment", 200, 'min="5" max="10000" step="5"'))}
${field("now", "Your card's current rate (% APR)", num("now", 22.9, 'min="0" max="40" step="0.01"'))}
${field("fee", "Transfer fee (% of balance)", num("fee", 0, 'min="0" max="10" step="0.1"'), "Check with the card issuer before applying: fees vary.")}
${field("offer", "Balance transfer offer", select("offer"), "")}
      <div class="calc-field"><label>Offer details</label><div class="hint" id="offer-detail" style="font-size:0.85rem;color:#ccc;margin-top:0.6rem"></div></div>
    </div>
${results([["r-stay", "Interest if you stay"], ["r-move", "Interest if you move"], ["r-save", "You save"]])}
  </section>

  <h2>How this works</h2>
  <p>For each month, interest is charged on the balance at the rate that applies: the offer rate during the offer, then the card's standard rate once it ends (these offers revert to the purchase rate). Any fee is added to the balance on the day you move it. Your payment stays the same throughout, and there's no new spending.</p>
  <p>Most offers need you to move the balance within a set time of opening the card, often 90 days, and some limit which cards you can transfer from. See <a href="/guides/best-credit-card-balance-transfer-ireland.html">balance transfer cards in Ireland</a>.</p>`,
  faqs: [
    { q: "Is a balance transfer worth it in Ireland?", a: "Usually, if you can clear most of the balance during the 0% period. On €3,000 at 22.9% APR paid at €200 a month, moving it to a 12-month 0% offer cuts the interest from about €500 to under €20, before any fee. The saving shrinks with a transfer fee or if a large balance is left when the offer ends." },
    { q: "What happens when a 0% balance transfer ends?", a: "Whatever you still owe starts being charged at the card's standard rate, often 16–23% APR on Irish cards, so aim to clear it, or move it again, before the offer ends." },
  ],
  related: [{ href: "/guides/best-credit-card-balance-transfer-ireland.html", label: "Best balance transfer cards in Ireland" }, { href: "/cards.html", label: "Compare all Irish credit cards" }, { href: "/calculator/credit-card-payoff.html", label: "Credit card payoff calculator" }],
});
btPage.html = btPage.html.replace("<!-- bc:analytics:start -->", `${script(`
const OFFERS = ${JSON.stringify(btOffers)};
$("offer").innerHTML = OFFERS.map((o, i) => '<option value="' + i + '">' + o.label + " — " + o.intro + "% for " + o.months + " months</option>").join("");
function simulate(bal, pay, phases) {
  let interest = 0, m = 0;
  while (bal > 0.005 && m < 1200) {
    const r = phases(m), i = monthlyRate(r) * bal;
    if (pay <= i && r === phases(1e9)) return null;
    interest += i; bal = bal + i - Math.min(pay, bal + i); m++;
  }
  return { interest, months: m };
}
function balanceAfter(bal, pay, r, months) { for (let m = 0; m < months && bal > 0; m++) bal = Math.max(0, bal * (1 + monthlyRate(r)) - pay); return bal; }
function calc() {
  const bal = v("balance"), pay = v("payment"), o = OFFERS[$("offer").value || 0];
  if (!bal || !o) return;
  $("offer-detail").textContent = o.intro + "% for " + o.months + " months, then " + o.revert + "%" + (o.cap ? ". Transfers capped at €" + o.cap : "");
  const fee = bal * v("fee") / 100;
  const stay = simulate(bal, pay, () => v("now"));
  const move = simulate(bal + fee, pay, (m) => (m < o.months ? o.intro : o.revert));
  if (!stay || !move) { $("verdict").className = "verdict warn"; $("verdict").textContent = "Your payment doesn't cover the interest, so the balance would never be cleared. Try a higher payment."; return; }
  $("r-stay").textContent = eur(stay.interest); $("r-stay-sub").textContent = "clear in " + yrsMonths(stay.months);
  $("r-move").textContent = eur(move.interest + fee); $("r-move-sub").textContent = (fee ? "incl. " + eur(fee) + " fee · " : "") + "clear in " + yrsMonths(move.months);
  const save = stay.interest - move.interest - fee;
  $("r-save").textContent = save > 0 ? eur(save) : "Nothing";
  const left = balanceAfter(bal + fee, pay, o.intro, o.months);
  $("verdict").className = save > 0 && left < 1 ? "verdict" : "verdict warn";
  $("verdict").textContent = left < 1 ? "You'd clear the balance within the " + o.months + "-month offer." : "About " + eur(left) + " would still be owed when the offer ends and start costing " + o.revert + "%. Paying " + eur(monthlyPayment(bal + fee, o.intro, o.months)) + " a month would clear it in time.";
}`)}\n\n<!-- bc:analytics:start -->`);

// ── 4. Savings after DIRT ──────────────────────────────────────────────────
const dirtPage = write("calculator/savings-after-dirt.html", {
  title: "Savings Interest Calculator Ireland: What You Earn After DIRT",
  h1: "Savings interest calculator, after DIRT",
  description: "What your savings earn at current Irish savings rates, with monthly top-ups, after 33% DIRT. Compare instant access, notice and fixed-term accounts.",
  eyebrow: "Savings calculator",
  sub: "Enter what you're saving to see the interest at any current Irish savings rate, and what's left after 33% DIRT. Everything runs in your browser.",
  dateIso: savingsDate,
  body: `${CSS}
  <section class="calc-panel" aria-label="Savings after DIRT">
    <div class="calc-grid">
${field("deposit", "Starting amount (€)", num("deposit", 10000, 'min="0" max="1000000" step="100"'))}
${field("monthly", "Added each month (€)", num("monthly", 0, 'min="0" max="10000" step="10"'))}
${field("years", "Years", num("years", 1, 'min="1" max="20" step="1"'))}
${field("product", "Rate from a current account", select("product"))}
${field("rate", "Interest rate (% AER)", num("rate", 3, 'min="0" max="15" step="0.01"'), "AER assumes the rate stays the same and interest is left in the account.")}
    </div>
${results([["r-gross", "Interest before tax"], ["r-dirt", "DIRT at 33%"], ["r-net", "Interest after DIRT"]])}
  </section>

  <h2>How this works</h2>
  <p>Interest is added monthly at the monthly equivalent of the AER, so after a year the account has earned exactly the AER. DIRT (deposit interest retention tax) is 33% of the interest. Irish banks deduct it for you; with many fintechs and foreign banks (Trading 212, Trade Republic, Raisin's partner banks) you're paid gross and must declare and pay it to Revenue yourself.</p>
  <p>Rates change, and many top rates are introductory, capped, or fixed for a term, so check each account's limits on the <a href="/savings.html">savings comparison</a>.</p>`,
  faqs: [
    { q: "How much interest will €10,000 earn in Ireland?", a: "At 3% AER, €10,000 earns €300 in a year before tax, and €201 after 33% DIRT. Current Irish rates run from under 1% at the main banks' instant-access accounts to around 3–4% at the best fintech and fixed-term offers." },
    { q: "Do I pay DIRT on savings interest in Ireland?", a: "Yes. DIRT is 33% of deposit interest. Irish banks deduct it automatically; on accounts paid gross, such as Trading 212, Trade Republic or Raisin, you declare and pay it yourself." },
  ],
  related: [{ href: "/savings.html", label: "Compare savings accounts" }, { href: "/best/best-savings-accounts-ireland.html", label: "Best savings accounts in Ireland" }, { href: "/guides/irish-investment-account-explained.html", label: "The Irish investment account, explained" }],
});
dirtPage.html = dirtPage.html.replace("<!-- bc:analytics:start -->", `${script(`
const SAVINGS = ${JSON.stringify(savings)};
fillRates("product", "rate", SAVINGS, (s) => s.label + " — " + s.aer + "% (" + s.type + ")");
function calc() {
  const start = v("deposit"), add = v("monthly"), years = Math.round(v("years")), aer = v("rate");
  const i = Math.pow(1 + aer / 100, 1 / 12) - 1;
  let bal = start;
  for (let m = 0; m < years * 12; m++) bal = bal * (1 + i) + add;
  const paidIn = start + add * years * 12, gross = bal - paidIn, dirt = gross * 0.33;
  $("r-gross").textContent = eur(gross);
  $("r-dirt").textContent = eur(dirt);
  $("r-net").textContent = eur(gross - dirt);
  $("r-net-sub").textContent = eur(paidIn + gross - dirt) + " in the account";
  const best = SAVINGS[0];
  $("verdict").textContent = paidIn ? "You'd pay in " + eur(paidIn) + ". After DIRT the effective rate is " + (aer * 0.67).toFixed(2) + "%." + (aer < best.aer ? " The highest rate we list is " + best.aer + "% (" + best.label + "), but check its limits." : "") : "";
}`)}\n\n<!-- bc:analytics:start -->`);

// ── Write ──────────────────────────────────────────────────────────────────
const pages = [borrow, payoffPage, btPage, dirtPage];
let stale = 0;
for (const { path, html } of pages) {
  const file = new URL(path, root);
  if ((existsSync(file) ? readFileSync(file, "utf8") : "") !== html) {
    stale++;
    if (check) console.log(`calculator out of date: ${path}`);
    else writeFileSync(file, html);
  }
}
console.log(`calculators: ${stale} of ${pages.length} ${check ? "out of date" : "updated"}.`);
if (check && stale) process.exit(1);
