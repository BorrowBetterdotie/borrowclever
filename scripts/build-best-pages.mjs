// scripts/build-best-pages.mjs
// Writes the "best in Ireland" pages under best/: filtered, ranked views of
// the rate data with a short, plain explanation of why the top pick wins.
//
//   best/cheapest-personal-loans-ireland.html   ← products.json, data/loans.json
//   best/lowest-interest-credit-cards-ireland.html ← data/cards.json
//   best/best-savings-accounts-ireland.html      ← data/savings.json
//
// Every figure comes from scripts/lib/rate-facts.mjs and the data files, the
// same source as the comparison pages, their "Our analysis" sections and the
// rate-check email. Pages are dated by the data's review date, never today,
// so a rebuild without new data changes nothing. Output goes through
// applySiteChrome, so apply-site-chrome.mjs --check stays clean.
//
// Run:  node scripts/build-best-pages.mjs [--check]
// (part of npm run build, and run by the fortnightly rate check)

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { articlePage, table } from "./lib/article-page.mjs";
import { loanItems, cardItems, savingsItems, productList, DESCENDING } from "./lib/product-schema.mjs";
import { loadData, loanFacts, cardFacts, interestText, savingsFacts, esc, eur0, pct, money, longDate, label } from "./lib/rate-facts.mjs";

const root = new URL("../", import.meta.url);
const check = process.argv.includes("--check");
const data = loadData();
const year = (iso) => iso.slice(0, 4);

// Each best-of page carries its full ranking as product markup (scripts/lib/product-schema.mjs).
const RANKINGS = {
  "cheapest-personal-loans-ireland": { name: "Irish personal loans ranked by total cost of credit on €10,000 over 5 years", items: () => loanItems(data) },
  "lowest-interest-credit-cards-ireland": { name: "Irish credit cards ranked by APR, lowest first", items: () => cardItems(data) },
  "best-savings-accounts-ireland": { name: "Irish savings accounts ranked by AER, highest first", items: () => savingsItems(data), order: DESCENDING },
};

function page({ slug, parent, ...rest }) {
  const path = `best/${slug}.html`;
  const r = RANKINGS[slug];
  const extraLd = r ? [productList({ name: r.name, path, items: r.items(), order: r.order })] : [];
  return articlePage({ ...rest, path, crumbs: [parent], related: [{ href: parent.href, label: parent.cta }], extraLd });
}

// ── 1. Cheapest personal loans ─────────────────────────────────────────────
function loansPage() {
  const f = loanFacts(data);
  const GREEN = new Set(["sbci-energy", "green-personal", "green-car-home"]);
  const ranked = data.products
    .filter((p) => p.category === "loan" && !GREEN.has(p.product) && money(p.costOfCredit))
    .sort((a, b) => money(a.costOfCredit) - money(b.costOfCredit));
  if (!f.best || ranked.length < 3) throw new Error("best pages: not enough loan data");
  const revolut = ranked.find((p) => p.slug === "revolut-loan-personal");
  const r = f.revolutRange;
  const rows = ranked.map((p, i) => {
    const note = p === revolut && r ? `<span class="sub">Advertised rate. Yours can be up to ${pct(r.high)}, set by your credit score</span>`
      : p === f.best ? `<span class="sub">Lowest fixed representative rate</span>`
      : /credit union/i.test(p.badge || "") ? `<span class="sub">Credit union: members only</span>` : "";
    return `    <tr${p === f.best ? ' class="best"' : ""}><td class="m-hide">${i + 1}</td><th scope="row">${esc(label(p))}${note}</th><td class="num rate">${esc(p.rate)}</td><td class="num m-hide">${esc(p.monthly)}</td><td class="num">${esc(p.costOfCredit)}</td></tr>`;
  });
  const body = `
  <div class="pick">
    <div class="pick-label">Cheapest standard personal loan</div>
    <div class="pick-name">${esc(label(f.best))}, ${esc(f.best.rate)} APR</div>
    <p>${esc(f.best.costOfCredit)} interest on €10,000 over five years (${esc(f.best.monthly)} a month). That is ${eur0(f.gap)} less than the dearest bank loan we list, ${esc(label(f.worst))}.</p>
  </div>

  <h2>Every standard personal loan, cheapest first</h2>
  <p>We rank by the total interest you pay on the same loan, €10,000 over 60 months, not by the monthly repayment. Two loans a few euro apart each month can be hundreds of euro apart in total.</p>
  ${table([["#", "m-hide"], ["Lender and loan"], ["APR", "num"], ["Monthly", "num m-hide"], ["Total interest", "num"]], rows)}

  <h2>Which bank has the cheapest personal loan in Ireland?</h2>
  <p>${esc(label(f.best))} has the lowest representative APR of the loans whose rate doesn't depend on your credit score. ${r && revolut ? `Revolut's ${pct(r.low)} is lower on paper, but it is the bottom of a ${pct(r.low)}–${pct(r.high)} range: at ${pct(r.high)} the same loan would cost about ${eur0(r.costAtHigh)} in interest. Get a Revolut quote, then compare it with ${esc(f.best.lenderName)}.` : ""}</p>

  ${f.green ? `<h2>Is there a cheaper loan for energy upgrades?</h2>
  <p>The SBCI Home Energy Upgrade loans are far cheaper: ${esc(label(f.green))} at ${esc(f.green.rate)} APR costs ${esc(f.green.costOfCredit)} on the same loan, ${eur0(f.greenSaving)} less than ${esc(f.best.lenderName)}. You need an SEAI grant, and most of the money must go on qualifying works. See <a href="/guides/seai-green-loan-eligibility.html">who qualifies</a>.</p>` : ""}

  ${f.creditUnion ? `<h2>What do credit unions charge for a personal loan?</h2>
  <p>${esc(f.creditUnion.cu.lenderName)} charges ${esc(f.creditUnion.cu.rate)} APR, but credit-union rates vary from one to the next: the Irish League of Credit Unions' survey average is ${esc(f.creditUnion.avg.rate)}. Ask your own credit union for a quote. Our <a href="/guides/credit-union-vs-bank-loan-ireland.html">credit union vs bank guide</a> explains when they win.</p>` : ""}

  <p><a href="/loans.html">See the full loan comparison, including green loans →</a></p>`;
  return page({
    slug: "cheapest-personal-loans-ireland",
    title: `Cheapest Personal Loans in Ireland ${year(f.checked)}: Ranked by Total Cost`,
    h1: "The cheapest personal loans in Ireland",
    description: `Every Irish personal loan ranked by the interest you pay on €10,000 over 5 years. Cheapest standard loan: ${label(f.best)} at ${f.best.rate} APR (${f.best.costOfCredit}).`,
    eyebrow: "Cheapest personal loans",
    sub: `Every standard personal loan we track, ranked by what €10,000 over five years really costs. Rates checked ${longDate(f.checked)}.`,
    body,
    faqs: [
      { q: "Which bank has the cheapest personal loan in Ireland?", a: `${label(f.best)} at ${f.best.rate} APR is the cheapest standard personal loan we list, costing ${f.best.costOfCredit} in interest on €10,000 over five years. Rates checked ${longDate(f.checked)}.` },
      { q: "How much does a €10,000 loan cost over 5 years in Ireland?", a: `Between ${f.best.costOfCredit} and ${f.worst.costOfCredit} in interest at the banks we list, depending on the lender. That is a gap of ${eur0(f.gap)} for the same loan.` },
    ],
    parent: { name: "Personal Loans", href: "/loans.html", cta: "Compare all personal loan rates" },
    dateIso: f.checked,
  });
}

// ── 2. Lowest-interest credit cards ────────────────────────────────────────
function cardsPage() {
  const f = cardFacts(data);
  const cards = data.cardsData.cards.filter((c) => typeof c.apr === "number").sort((a, b) => a.apr - b.apr);
  if (!f.low || cards.length < 3) throw new Error("best pages: not enough card data");
  const rows = cards.map((c, i) => `    <tr${i === 0 ? ' class="best"' : ""}><td class="m-hide">${i + 1}</td><th scope="row">${esc(c.lender)} ${esc(c.product)}</th><td class="num rate">${pct(c.apr)}</td><td class="num m-hide">${c.annualFee ? `€${c.annualFee}` : "None"}</td><td class="num">${interestText(c)}</td></tr>`);
  const fee = f.low.annualFee ? `a €${f.low.annualFee} annual fee` : "no annual card fee";
  const body = `
  <div class="pick">
    <div class="pick-label">Lowest-interest credit card</div>
    <div class="pick-name">${esc(f.low.lender)} ${esc(f.low.product)}, ${pct(f.low.apr)} APR</div>
    <p>Keep €2,000 on it for a year and you pay about ${eur0(f.interestLow)} in interest at its ${pct(f.rateLow)} purchase rate, against about ${eur0(f.interestHigh)} at ${pct(f.rateHigh)} on ${esc(f.high.lender)} ${esc(f.high.product)}. It has ${fee}. The €30 a year government stamp duty is extra${f.dutyNote ? `, though ${esc(f.dutyNote)}` : ""}.</p>
  </div>

  <h2>Every Irish credit card, lowest APR first</h2>
  <p>The APR only matters for a balance you carry from month to month. Interest on €2,000 assumes the balance stays at €2,000 all year, at the card's purchase rate. It leaves out the €30 stamp duty and any annual fee, which are part of the APR.${f.dutyNote ? ` ${esc(f.dutyNote.replace(/ it$/, " the stamp duty"))}.` : ""}</p>
  ${table([["#", "m-hide"], ["Card"], ["APR", "num"], ["Annual fee", "num m-hide"], ["Interest on €2,000", "num"]], rows)}

  <h2>Which credit card is cheapest in Ireland?</h2>
  <ul>
    <li><strong>You carry a balance:</strong> pick the lowest APR. ${esc(f.low.lender)} ${esc(f.low.product)} at ${pct(f.low.apr)} is the cheapest we list.</li>
    <li><strong>You clear the balance every month:</strong> you pay no interest on any card, so choose on fees and perks. See <a href="/guides/credit-card-benefits-ireland.html">Irish credit card benefits ranked</a>.</li>
    <li><strong>You want to move an existing balance:</strong> a 0% balance-transfer offer can beat any APR, if you clear it before the offer ends. ${f.count22} of the ${f.count} cards we list charge 22% or more afterwards. See <a href="/guides/best-credit-card-balance-transfer-ireland.html">the best balance transfer cards</a>.</li>
  </ul>

  <p>Want more than a low rate? Compare fees, 0% offers and rewards across the <a href="/cards.html">best credit cards in Ireland</a>.</p>`;
  return page({
    slug: "lowest-interest-credit-cards-ireland",
    title: `Lowest Interest Credit Cards in Ireland ${year(f.checked)}`,
    h1: "The lowest-interest credit cards in Ireland",
    description: `Every Irish credit card ranked by APR. Lowest: ${f.low.lender} ${f.low.product} at ${pct(f.low.apr)}, about ${eur0(f.interestLow)} a year in interest on a €2,000 balance, against ${eur0(f.interestHigh)} on the dearest.`,
    eyebrow: "Lowest-interest credit cards",
    sub: `All ${f.count} Irish credit cards we track, ranked by representative APR, with what carrying a balance costs in euro. Rates checked ${longDate(f.checked)}.`,
    body,
    faqs: [
      { q: "What is the lowest interest credit card in Ireland?", a: `${f.low.lender} ${f.low.product} at ${pct(f.low.apr)} APR is the lowest we list. Keeping €2,000 on it for a year costs about ${eur0(f.interestLow)} in interest at its ${pct(f.rateLow)} purchase rate, plus €30 stamp duty. Rates checked ${longDate(f.checked)}.` },
      { q: "Do I pay interest if I clear my credit card every month?", a: "No. If you pay the full balance by the due date each month, you pay no interest on any Irish credit card, so the APR doesn't affect you. You still pay the €30 annual government stamp duty." },
    ],
    parent: { name: "Credit Cards", href: "/cards.html", cta: "Compare all Irish credit cards" },
    dateIso: f.checked,
  });
}

// ── 3. Best savings accounts ───────────────────────────────────────────────
function savingsPage() {
  const f = savingsFacts(data);
  const CONDITIONAL = /new-customer|bonus|introductory|first \d+ months|offer/i;
  const accts = data.savingsData.savings.filter((s) => typeof s.aer === "number");
  const cats = [
    ["Instant access", "Instant access", "Take money out any time."],
    ["Regular saver", "Regular saver", "Save a set amount each month."],
    ["Notice account", "Notice account", "Give notice before you withdraw."],
    ["Fixed term deposit", "Fixed term", "Locked away for a set term."],
    ["State savings", "State Savings", "Tax-free, backed by the State."],
  ];
  const rows = [];
  for (const [type, name, what] of cats) {
    const list = accts.filter((s) => s.accountType === type).sort((a, b) => b.aer - a.aer);
    const ongoing = list.find((s) => !CONDITIONAL.test(s.notes || "") && !CONDITIONAL.test(s.term || ""));
    const top = ongoing || list[0];
    if (!top) continue;
    const taxFree = type === "State savings";
    const net = top.aer * 100 * (taxFree ? 1 : 0.67);
    rows.push(`    <tr><th scope="row" class="m-hide">${name}<span class="sub">${what}</span></th><td><span class="m-only type">${name}</span>${esc(top.lender)} ${esc(top.product)}${top.crossBorder ? '<span class="sub m-hide">Based outside Ireland</span>' : ""}</td><td class="num rate">${pct(top.aer)}</td><td class="num">${eur0(net)}${taxFree ? '<span class="sub">tax-free</span>' : ""}</td></tr>`);
  }
  const body = `
  ${f.ongoing ? `<div class="pick">
    <div class="pick-label">Best easy-access rate without conditions</div>
    <div class="pick-name">${esc(f.ongoing.lender)} ${esc(f.ongoing.product)}, ${pct(f.ongoing.aer)} AER</div>
    <p>€10,000 earns about ${eur0(f.ongoing.aer * 100)} a year before tax, or ${eur0(f.ongoing.aer * 67)} after 33% DIRT. In ${esc(f.lowest.lender)} ${esc(f.lowest.product)} at ${pct(f.lowest.aer)} it would earn ${eur0(f.lowest.aer * 100)}.</p>
  </div>` : ""}

  <h2>The best rate in each type of account</h2>
  <p>We pick the highest rate in each category that isn't a short introductory or bonus offer. "After tax" assumes 33% DIRT; State Savings are tax-free.</p>
  ${table([["Account type", "m-hide"], ["Best account"], ["AER", "num"], ["€10,000 for a year, after tax", "num wrap"]], rows)}

  ${f.headline ? `<h2>Why the top headline rate isn't our pick</h2>
  <p>${esc(f.headline.lender)}'s ${pct(f.headline.aer)} is higher, but it is an introductory or conditional rate. Several of the highest instant-access rates are, and some come from investment platforms where part of your cash can sit in money market funds, which are not deposits.</p>` : ""}

  <h2>Is savings interest taxed in Ireland, and is my money protected?</h2>
  <p>Irish banks deduct 33% DIRT before paying interest. ${f.grossCount} of the accounts we list are based outside Ireland and pay interest gross, so you declare it and pay the DIRT yourself through Revenue. Deposits are protected up to €100,000 per person per bank by that bank's home-country scheme. ${f.bond ? `The ${esc(f.bond.product)} pays ${pct(f.bond.aer)} tax-free, which matches about ${pct(f.bondEquivalent)} from a taxed account, if you can hold it to maturity.` : ""}</p>

  <p><a href="/savings.html">See all ${accts.length} savings accounts we compare →</a></p>`;
  return page({
    slug: "best-savings-accounts-ireland",
    title: `Best Savings Accounts in Ireland ${year(f.checked)}: Top Rate by Account Type`,
    h1: "The best savings accounts in Ireland",
    description: `The best Irish savings rate in each category: easy access, regular saver, notice, fixed term and State Savings. Best easy-access rate without conditions: ${f.ongoing ? `${f.ongoing.lender} at ${pct(f.ongoing.aer)} AER` : "see the table"}.`,
    eyebrow: "Best savings accounts",
    sub: `The highest rate in each type of savings account available to Irish savers, and what €10,000 earns after tax. Rates checked ${longDate(f.checked)}.`,
    body,
    faqs: [
      f.ongoing && { q: "What is the best savings account in Ireland right now?", a: `For easy access without an introductory condition, ${f.ongoing.lender} ${f.ongoing.product} at ${pct(f.ongoing.aer)} AER is the best we list: about ${eur0(f.ongoing.aer * 100)} a year on €10,000 before 33% DIRT. Rates checked ${longDate(f.checked)}.` },
      { q: "Is savings interest taxed in Ireland?", a: "Yes. Most savings interest is taxed at 33% DIRT. Irish banks deduct it for you; accounts based outside Ireland pay gross and you pay DIRT through Revenue. State Savings products from An Post are tax-free." },
    ].filter(Boolean),
    parent: { name: "Savings", href: "/savings.html", cta: "Compare Irish savings and deposit rates" },
    dateIso: f.checked,
  });
}

// ── Write ──────────────────────────────────────────────────────────────────
mkdirSync(new URL("best/", root), { recursive: true });
let stale = 0;
const pages = [loansPage(), cardsPage(), savingsPage()];
for (const { path, html } of pages) {
  const file = new URL(path, root);
  const before = existsSync(file) ? readFileSync(file, "utf8") : "";
  if (before !== html) {
    stale++;
    if (check) console.log(`best page out of date: ${path}`);
    else writeFileSync(file, html);
  }
}
console.log(`best pages: ${stale} of ${pages.length} ${check ? "out of date" : "updated"}.`);
if (check && stale) process.exit(1);
