// scripts/build-related-links.mjs
// Writes the "Related guides" block on the comparison pages and the guides
// from one map (RELATED below), so every guide gets links from the pages
// that need it and no guide is left with one inbound link.
//
// Two block styles exist and each page keeps its own:
//   cards: <div class="related-guides-grid"> … <a class="related-guide-card">   (loans, cards, savings)
//   links: <div class="guide-links"> … <a class="guide-link">                    (guides)
// Link text is the target page's own <title> (minus " | BorrowClever"), so
// it follows title changes and stamp-years.mjs's yearly rollover. The money
// pages and tools use the short labels in LABELS instead.
//
// Pages built by their own generators (rate tracker, calculator, worked
// examples) keep the related links in those generators' templates.
//
// Run:  node scripts/build-related-links.mjs [--check]   (part of npm run build)

import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const check = process.argv.includes("--check");

const G = (slug) => `guides/${slug}.html`;
const E = (slug) => `examples/${slug}.html`;
const AER = G("aer-credit-card-withdrawal-ireland");
const BT = G("best-credit-card-balance-transfer-ireland");
const BENEFITS = G("credit-card-benefits-ireland");
const CU = G("credit-union-vs-bank-loan-ireland");
const DEBT = G("debt-consolidation-loans-ireland");
const INVEST = G("irish-investment-account-explained");
const APR = G("representative-apr-explained-ireland");
const SEAI = G("seai-green-loan-eligibility");
const TCC = G("total-cost-of-credit-explained");
const EX10K = E("10000-loan-5-years-bank-vs-credit-union-vs-avant");
const EXDEBT = E("debt-consolidation-worked-example");
const EXAPR = E("representative-apr-vs-what-you-pay");
const BEST_LOANS = "best/cheapest-personal-loans-ireland.html";
const BEST_CARDS = "best/lowest-interest-credit-cards-ireland.html";
const BEST_SAVINGS = "best/best-savings-accounts-ireland.html";
const CAR = "loans-for/car-loans-ireland.html";
const HOME = "loans-for/home-improvement-loans-ireland.html";
const CU_LOANS = "loans-for/credit-union-loans-ireland.html";
const C_BORROW = "calculator/how-much-can-i-borrow.html";
const C_PAYOFF = "calculator/credit-card-payoff.html";
const C_BT = "calculator/balance-transfer.html";
const C_DIRT = "calculator/savings-after-dirt.html";

// page → the pages it links to, most relevant first.
export const RELATED = {
  "loans.html": [BEST_LOANS, CAR, HOME, CU_LOANS, C_BORROW, CU, TCC, SEAI, DEBT, EX10K, "examples/index.html"],
  "cards.html": [BEST_CARDS, C_PAYOFF, C_BT, BENEFITS, BT, AER, APR],
  "savings.html": [BEST_SAVINGS, C_DIRT, INVEST, "current-accounts.html"],
  [AER]: [BENEFITS, BEST_CARDS, BT, C_PAYOFF, "cards.html"],
  [BT]: [C_BT, BENEFITS, APR, DEBT, "cards.html"],
  [BENEFITS]: [BT, AER, APR, EXAPR, "cards.html"],
  [CU]: [CU_LOANS, EX10K, TCC, DEBT, SEAI, "loans.html"],
  [DEBT]: [EXDEBT, BT, TCC, CU, "calculator/index.html", "loans.html"],
  [INVEST]: ["savings.html", C_DIRT, TCC, CU],
  [APR]: [EXAPR, TCC, BT, BENEFITS, "cards.html"],
  [SEAI]: [HOME, CU, TCC, EX10K, "loans.html"],
  [TCC]: [EXAPR, CU, APR, DEBT, "calculator/index.html", "loans.html"],
};

const LABELS = {
  "loans.html": "Compare all personal loan rates",
  "cards.html": "Compare all Irish credit cards",
  "savings.html": "Compare Irish savings and deposit rates",
  "current-accounts.html": "Compare Irish current account fees",
  "calculator/index.html": "Loan repayment and debt consolidation calculator",
  "rate-tracker/index.html": "Irish rate tracker: every rate change since June 2026",
  [C_BORROW]: "How much can I borrow? calculator",
  [C_PAYOFF]: "Credit card payoff calculator",
  [C_BT]: "Balance transfer calculator",
  [C_DIRT]: "Savings interest after DIRT calculator",
};

const KIND = (p) => (p.startsWith("best/") ? "Best in Ireland" : p.startsWith("loans-for/") ? "Loans for" : p.startsWith("guides/") ? "Guide" : p.startsWith("examples/") ? "Worked example" : p in LABELS && /\.html$/.test(p) && !p.includes("/") ? "Compare" : "Tool");

function titleOf(p) {
  if (LABELS[p]) return LABELS[p];
  // Lender pages: the H1 ("AIB personal loan, credit card and savings rates") reads better than the long title.
  if (p.startsWith("lenders/")) return /<h1>([^<]*)<\/h1>/.exec(read(p))[1].trim();
  // Loan-amount examples: "A €5,000 loan in Ireland, worked out" → "A €5,000 loan, worked out".
  if (/^examples\/\d+-euro-loan-ireland\.html$/.test(p)) return /<h1>([^<]*)<\/h1>/.exec(read(p))[1].replace(" in Ireland", "").trim();
  const m = /<title>([^<]*)<\/title>/.exec(read(p));
  if (!m) throw new Error(`${p}: no <title>`);
  return m[1].replace(/\s*\|\s*BorrowClever\s*$/, "").trim();
}
const href = (p) => "/" + p.replace(/index\.html$/, "");

const GRID = /(<div class="related-guides-grid">)[\s\S]*?(\n    <\/div>\n  <\/div>\n<\/div>)/;
const LINKS = /(<div class="guide-links">)[\s\S]*?(\n    <\/div>\n  <\/div>\n<\/div>)/;

const cardsBlock = (targets) => `<!-- RELATED GUIDES -->
<div class="related-guides">
  <div class="related-guides-inner">
    <h2 class="related-guides-heading">Related guides</h2>
    <div class="related-guides-grid">${targets.map(card).join("")}
    </div>
  </div>
</div>`;
function card(p) {
  return `
      <a href="${href(p)}" class="related-guide-card">
        <span class="related-guide-label">${KIND(p)}</span>
        <span class="related-guide-title">${titleOf(p)}</span>
        <span class="related-guide-arrow">→</span>
      </a>`;
}
const link = (p) => `\n      <a href="${href(p)}" class="guide-link">${titleOf(p)} →</a>`;

let stale = 0;
for (const [page, targets] of Object.entries(RELATED)) {
  for (const t of targets) if (!existsSync(new URL(t, root))) throw new Error(`${page}: related link to missing page ${t}`);
  const html = read(page);
  let out;
  if (GRID.test(html)) out = html.replace(GRID, (_, open, close) => open + targets.map(card).join("") + close);
  else if (LINKS.test(html)) out = html.replace(LINKS, (_, open, close) => open + targets.map(link).join("") + close);
  else if (page === "savings.html") {
    // savings.html had no block: add one (shared card styles in site.css) before the disclaimer.
    if (!html.includes("<!-- DISCLAIMER -->")) throw new Error("savings.html: no <!-- DISCLAIMER --> marker");
    out = html.replace("<!-- DISCLAIMER -->", `${cardsBlock(targets)}\n\n<!-- DISCLAIMER -->`);
  } else throw new Error(`${page}: no related-guides block found`);
  if (out !== html) {
    stale++;
    if (check) console.log(`related links out of date: ${page}`);
    else writeFileSync(new URL(page, root), out);
  }
}
// ── Homepage hub: every page we publish, grouped ───────────────────────────
// Guides and worked examples are listed from their folders, so a new page
// appears on the homepage at the next build.
const listDir = (dir) => readdirSync(new URL(dir + "/", root)).filter((f) => f.endsWith(".html") && f !== "index.html").sort((a, b) => a.localeCompare(b, "en", { numeric: true })).map((f) => `${dir}/${f}`);
const HUB = [
  ["Compare", ["loans.html", "cards.html", "savings.html", "current-accounts.html", ...listDir("best"), ...listDir("loans-for")]],
  ["Tools and data", ["rate-tracker/index.html", "calculator/index.html", C_BORROW, C_PAYOFF, C_BT, C_DIRT, "how-we-check-rates.html", "api-docs.html"]],
  ["Guides", listDir("guides")],
  ["Worked examples", ["examples/index.html", ...listDir("examples")]],
  ["Lenders", ["lenders/index.html", ...listDir("lenders")]],
];
LABELS["lenders/index.html"] ??= "All Irish lenders compared";
LABELS["examples/index.html"] ??= "All worked loan examples";
LABELS["api-docs.html"] ??= "Irish loan and card rates API";
LABELS["how-we-check-rates.html"] ??= "How we check rates";
{
  const html = read("index.html");
  const MARK = /<!-- bc:hub:start -->[\s\S]*?<!-- bc:hub:end -->/;
  if (!MARK.test(html)) throw new Error("index.html: missing <!-- bc:hub:start/end --> markers");
  const cols = HUB.map(([h, pages]) => `
      <div class="hub-col">
        <h3>${h}</h3>
        <ul>${pages.map((p) => `
          <li><a href="${href(p)}">${titleOf(p)}</a></li>`).join("")}
        </ul>
      </div>`).join("");
  const block = `<!-- bc:hub:start -->
<section class="hub" id="all-pages">
  <div class="hub-inner">
    <h2>Everything on BorrowClever</h2>
    <div class="hub-grid">${cols}
    </div>
  </div>
</section>
<!-- bc:hub:end -->`;
  const out = html.replace(MARK, block);
  if (out !== html) {
    stale++;
    if (check) console.log("related links out of date: index.html (hub)");
    else writeFileSync(new URL("index.html", root), out);
  }
}

console.log(`related links: ${stale} of ${Object.keys(RELATED).length + 1} pages ${check ? "out of date" : "updated"}.`);
if (check && stale) process.exit(1);
