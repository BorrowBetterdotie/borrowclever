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
import { navLinks, mobileNavLinks, socialImageMeta, analyticsBeacon, applySiteChrome, BASE } from "./lib/site-chrome.mjs";
import { loadData, loanFacts, cardFacts, savingsFacts, esc, eur0, pct, money, longDate, label } from "./lib/rate-facts.mjs";

const root = new URL("../", import.meta.url);
const check = process.argv.includes("--check");
const data = loadData();
const year = (iso) => iso.slice(0, 4);

// ── Page shell (same look as the worked examples) ──────────────────────────
function page({ slug, title, h1, description, eyebrow, sub, body, faqs, parent, dateIso }) {
  const path = `best/${slug}.html`;
  const url = `${BASE}/${path}`;
  const jsonld = [
    { "@context": "https://schema.org", "@type": "Article", headline: h1, url, description, dateModified: dateIso, inLanguage: "en-IE",
      author: { "@type": "Person", name: "Luke Watters", url: `${BASE}/about.html` },
      publisher: { "@type": "Organization", name: "BorrowClever", url: BASE } },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${BASE}/` },
      { "@type": "ListItem", position: 2, name: parent.name, item: `${BASE}${parent.href}` },
      { "@type": "ListItem", position: 3, name: eyebrow, item: url } ] },
    { "@context": "https://schema.org", "@type": "FAQPage",
      mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
  ];
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)} | BorrowClever</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="index, follow">
<link rel="canonical" href="${url}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="BorrowClever">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(title)} | BorrowClever">
<meta property="og:description" content="${esc(description)}">
${socialImageMeta()}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)} | BorrowClever">
<meta name="twitter:description" content="${esc(description)}">
<script type="application/ld+json">
${JSON.stringify(jsonld, null, 2)}
</script>
<link rel="stylesheet" href="/site.css">
<link rel="preload" href="/fonts/plus-jakarta-sans-latin.woff2" as="font" type="font/woff2" crossorigin>
<style>
.page-header { padding: 3.5rem 6%; background: #0c0c0c; }
.page-header-inner { max-width: 860px; }
.page-header h1 { font-size: clamp(1.8rem, 3vw, 2.6rem); margin-bottom: 0.75rem; }
.page-header-sub { font-size: 0.95rem; color: rgba(255,255,255,0.6); line-height: 1.65; margin-bottom: 0; }
.eyebrow { display: inline-block; font-size: 0.72rem; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: #4ade80; margin-bottom: 1rem; }
.content { max-width: 860px; margin: 0 auto; padding: 3rem 6%; }
.content h2 { font-size: 1.15rem; font-weight: 700; color: #f0f0f0; letter-spacing: -0.02em; margin-top: 2.5rem; margin-bottom: 0.75rem; }
.content h2:first-child { margin-top: 0; }
.content p { font-size: 0.92rem; color: #9a9a9a; line-height: 1.75; margin-bottom: 1rem; }
.content p strong, .content li strong { color: #f0f0f0; }
.content ul { margin: 0.5rem 0 1rem 1.25rem; display: flex; flex-direction: column; gap: 0.4rem; }
.content li { font-size: 0.92rem; color: #9a9a9a; line-height: 1.65; }
.content a { color: #22c55e; }
.pick { background: rgba(34,197,94,0.06); border: 1px solid rgba(34,197,94,0.25); border-radius: 14px; padding: 1.25rem 1.5rem; margin: 0 0 2rem; }
.pick-label { font-size: 0.7rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #4ade80; }
.pick-name { font-size: 1.25rem; font-weight: 800; color: #f0f0f0; margin: 0.3rem 0; }
.pick p { margin: 0; color: #cfcfcf; }
.rate-table { width: 100%; border-collapse: collapse; font-size: 0.875rem; }
.rate-table thead th { background: #141414; padding: 0.75rem 1rem; text-align: left; font-size: 0.7rem; font-weight: 700; letter-spacing: 0.07em; text-transform: uppercase; color: #666; border-bottom: 1px solid rgba(255,255,255,0.06); white-space: nowrap; }
.rate-table tbody tr { border-bottom: 1px solid rgba(255,255,255,0.04); }
.rate-table td, .rate-table tbody th { padding: 0.85rem 1rem; color: #9a9a9a; vertical-align: top; text-align: left; font-weight: 400; }
.rate-table tbody th { color: #f0f0f0; font-weight: 600; }
.rate-table .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.rate-table .best td, .rate-table .best th { background: rgba(34,197,94,0.05); }
.rate-table .rate { font-weight: 800; color: #22c55e; }
.rate-table .m-only { display: none; }
.rate-table .sub { display: block; font-size: 0.75rem; color: #777; font-weight: 400; margin-top: 0.2rem; }
.table-wrap { overflow-x: auto; border-radius: 12px; border: 1px solid rgba(255,255,255,0.08); margin: 1.25rem 0 1.75rem; }
.info-box { background: rgba(34,197,94,0.06); border: 1px solid rgba(34,197,94,0.2); border-radius: 12px; padding: 1.1rem 1.4rem; margin: 2rem 0 0; }
.info-box p { font-size: 0.85rem; color: #d0d0d0; margin: 0; }
@media (max-width: 600px) {
  .page-header { padding: 1.75rem 5% 1.5rem; }
  .content { padding: 2rem 5%; }
  .rate-table td, .rate-table tbody th { padding: 0.7rem 0.6rem; }
  .rate-table .m-hide { display: none; }
  .rate-table .m-only { display: block; font-size: 0.62rem; font-weight: 700; letter-spacing: 0.07em; text-transform: uppercase; color: #4ade80; margin-bottom: 0.2rem; }
  .rate-table { font-size: 0.8rem; }
  .rate-table thead th, .rate-table thead th.num { white-space: normal; padding: 0.6rem; font-size: 0.62rem; }
  .rate-table .sub { font-size: 0.7rem; }
}
</style>
</head>
<body>

<!-- NAV -->
<nav>
  <a href="/" class="nav-logo">Borrow<span>Clever</span></a>
  <ul class="nav-links">
${navLinks(`/${path}`)}
  </ul>
  <button class="nav-hamburger" id="hamburger" aria-label="Open menu">
    <span></span><span></span><span></span>
  </button>
</nav>

<!-- MOBILE NAV -->
<div class="mobile-nav" id="mobile-nav">
${mobileNavLinks(`/${path}`)}
</div>

<!-- PAGE HEADER -->
<div class="page-header">
  <div class="page-header-inner">
    <div class="eyebrow">${esc(eyebrow)}</div>
    <h1>${esc(h1)}</h1>
    <p class="page-header-sub">${sub}</p>
  </div>
</div>

<!-- CONTENT -->
<div class="content">
${body}
  <div class="info-box">
    <p>Rates checked ${longDate(dateIso)} on lender websites and CCPC.ie. Rankings are by cost alone: no lender pays to appear or to rank higher (<a href="/how-we-make-money.html">how we make money</a>). Always confirm the current rate and terms with the provider before applying. This is general information, not financial advice.</p>
  </div>
</div>

<!-- RELATED GUIDES -->
<div class="related-guides">
  <div class="related-guides-inner">
    <h3>Related guides</h3>
    <div class="guide-links">
      <a href="${parent.href}" class="guide-link">${esc(parent.cta)} →</a>
    </div>
  </div>
</div>

<!-- FOOTER -->
<footer>
  <a href="/" class="footer-logo">Borrow<span>Clever</span></a>
  <div class="footer-links">
    <a href="/about.html">About</a>
    <a href="/contact.html">Contact</a>
    <a href="/guides/">Guides</a>
    <a href="/how-we-make-money.html">How we make money</a>
    <a href="/api-docs.html">API</a>
    <a href="/privacy.html">Privacy Policy</a>
  </div>
  <div class="footer-note">BorrowClever is an independent financial comparison service. Rates sourced from lender websites and CCPC.ie. Always verify with the lender before applying. This is not financial advice. © 2026 BorrowClever.</div>
</footer>

<script>
const hamburger = document.getElementById('hamburger');
const mobileNav = document.getElementById('mobile-nav');
hamburger.addEventListener('click', () => {
  const open = mobileNav.classList.toggle('open');
  hamburger.classList.toggle('open', open);
  hamburger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
});
</script>

${analyticsBeacon()}
</body>
</html>
`;
  return { path, html: applySiteChrome(html, `/${path}`) };
}

const table = (head, rows) => `<div class="table-wrap"><table class="rate-table">
  <thead><tr>${head.map(([h, cls]) => `<th${cls ? ` class="${cls}"` : ""}>${h}</th>`).join("")}</tr></thead>
  <tbody>
${rows.join("\n")}
  </tbody>
</table></div>`;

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

  <h2>Why ${esc(f.best.lenderName)} comes out on top</h2>
  <p>${esc(label(f.best))} has the lowest representative APR of the loans whose rate doesn't depend on your credit score. ${r && revolut ? `Revolut's ${pct(r.low)} is lower on paper, but it is the bottom of a ${pct(r.low)}–${pct(r.high)} range: at ${pct(r.high)} the same loan would cost about ${eur0(r.costAtHigh)} in interest. Get a Revolut quote, then compare it with ${esc(f.best.lenderName)}.` : ""}</p>

  ${f.green ? `<h2>If the loan is for energy upgrades</h2>
  <p>The SBCI Home Energy Upgrade loans are far cheaper: ${esc(label(f.green))} at ${esc(f.green.rate)} APR costs ${esc(f.green.costOfCredit)} on the same loan, ${eur0(f.greenSaving)} less than ${esc(f.best.lenderName)}. You need an SEAI grant, and most of the money must go on qualifying works. See <a href="/guides/seai-green-loan-eligibility.html">who qualifies</a>.</p>` : ""}

  ${f.creditUnion ? `<h2>Credit unions</h2>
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
  const rows = cards.map((c, i) => `    <tr${i === 0 ? ' class="best"' : ""}><td class="m-hide">${i + 1}</td><th scope="row">${esc(c.lender)} ${esc(c.product)}</th><td class="num rate">${pct(c.apr)}</td><td class="num m-hide">${c.annualFee ? `€${c.annualFee}` : "None"}</td><td class="num">${eur0((2000 * c.apr) / 100)}</td></tr>`);
  const fee = f.low.annualFee ? `a €${f.low.annualFee} annual fee` : "no annual card fee";
  const body = `
  <div class="pick">
    <div class="pick-label">Lowest-interest credit card</div>
    <div class="pick-name">${esc(f.low.lender)} ${esc(f.low.product)}, ${pct(f.low.apr)} APR</div>
    <p>Carry €2,000 for a year and you pay about ${eur0(f.interestLow)} in interest, against about ${eur0(f.interestHigh)} on a ${pct(f.high.apr)} card. It has ${fee}, beyond the €30 government stamp duty every Irish card carries.</p>
  </div>

  <h2>Every Irish credit card, lowest APR first</h2>
  <p>The APR only matters for a balance you carry from month to month. Interest on €2,000 is approximate: a year's balance at the card's APR.</p>
  ${table([["#", "m-hide"], ["Card"], ["APR", "num"], ["Annual fee", "num m-hide"], ["Interest on €2,000", "num"]], rows)}

  <h2>Which card is cheapest depends on how you pay</h2>
  <ul>
    <li><strong>You carry a balance:</strong> pick the lowest APR. ${esc(f.low.lender)} ${esc(f.low.product)} at ${pct(f.low.apr)} is the cheapest we list.</li>
    <li><strong>You clear the balance every month:</strong> you pay no interest on any card, so choose on fees and perks. See <a href="/guides/credit-card-benefits-ireland.html">Irish credit card benefits ranked</a>.</li>
    <li><strong>You want to move an existing balance:</strong> a 0% balance-transfer offer can beat any APR, if you clear it before the offer ends. ${f.count22} of the ${f.count} cards we list charge 22% or more afterwards. See <a href="/guides/best-credit-card-balance-transfer-ireland.html">the best balance transfer cards</a>.</li>
  </ul>

  <p><a href="/cards.html">See the full card comparison, with balance-transfer offers →</a></p>`;
  return page({
    slug: "lowest-interest-credit-cards-ireland",
    title: `Lowest Interest Credit Cards in Ireland ${year(f.checked)}`,
    h1: "The lowest-interest credit cards in Ireland",
    description: `Every Irish credit card ranked by APR. Lowest: ${f.low.lender} ${f.low.product} at ${pct(f.low.apr)}, about ${eur0(f.interestLow)} a year on a €2,000 balance against ${eur0(f.interestHigh)} at ${pct(f.high.apr)}.`,
    eyebrow: "Lowest-interest credit cards",
    sub: `All ${f.count} Irish credit cards we track, ranked by representative APR, with what carrying a balance costs in euro. Rates checked ${longDate(f.checked)}.`,
    body,
    faqs: [
      { q: "What is the lowest interest credit card in Ireland?", a: `${f.low.lender} ${f.low.product} at ${pct(f.low.apr)} APR is the lowest we list. Carrying €2,000 for a year costs about ${eur0(f.interestLow)} in interest on it. Rates checked ${longDate(f.checked)}.` },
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

  <h2>Tax and protection</h2>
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
