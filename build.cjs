#!/usr/bin/env node
'use strict';

const fs   = require('fs');
const path = require('path');

// ── helpers ───────────────────────────────────────────────────────────────────

// Inject content between <!-- TAG_START --> and <!-- TAG_END --> (all occurrences)
function inject(html, tag, content) {
  const re = new RegExp(`<!-- ${tag}_START -->[\\s\\S]*?<!-- ${tag}_END -->`, 'g');
  const before = html;
  html = html.replace(re, `<!-- ${tag}_START -->${content}<!-- ${tag}_END -->`);
  if (html === before) console.warn(`[build] WARNING: marker ${tag} not found`);
  return html;
}

function fmtNum(n) {
  return n.toLocaleString('en-IE');
}

// "2026-06-25" → "25 June 2026"
function fmtDateLong(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IE', { day: 'numeric', month: 'long', year: 'numeric' });
}

function today() {
  return new Date().toISOString().split('T')[0];
}

// ── load data ──────────────────────────────────────────────────────────────────
const loansData = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/loans.json'), 'utf8'));
const cardsData = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/cards.json'), 'utf8'));
const savingsData = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/savings.json'), 'utf8'));
const loans = loansData.loans;
const loansMeta = loansData.meta;
const cardsMeta = cardsData.meta;
const savingsMeta = savingsData.meta;

// ── FAQ content (mirrors on-page footnote text exactly) ───────────────────────
const LOANS_FAQ = [
  {
    q: 'What are green loan rates and how do I qualify?',
    a: 'SBCI green loan rates are only for homeowners getting an SEAI home energy grant, with the work done through an SEAI-registered One Stop Shop or a Community Project Co-ordinator. At least 75% of the loan must go on that work. Of the lenders we list, Bank of Ireland and PTSB offer the loan; AIB has paused applications.',
  },
  {
    q: 'How do credit union loan rates work in Ireland?',
    a: 'Credit union rates vary significantly by institution, loan amount, and individual member circumstances. The ILCU average is based on a survey of affiliated credit unions conducted in July/August 2025. The maximum legal rate for Irish credit unions is 12.68% APR.',
  },
  {
    q: 'How are the loan cost figures calculated?',
    a: 'All figures are calculated on €10,000 borrowed over 60 months (5 years) using the standard compound interest formula. Monthly repayments and total interest are rounded to the nearest cent. Results are for comparison purposes only — your actual rate may differ. Monthly repayments are derived from each lender\'s nominal interest rate; the APR column is the all-in comparison figure, so monthly cost may not track APR exactly.',
  },
];

const SAVINGS_FAQ = [
  {
    q: 'What is AER and why do you use it to rank savings accounts?',
    a: 'AER (Annual Equivalent Rate) shows what a variable or compounding rate would return over a full year, so accounts that pay interest monthly, quarterly or on maturity can be compared on a like-for-like basis. It is the standard comparison figure used across the Irish and EU savings market.',
  },
  {
    q: 'Do I have to pay tax on savings interest in Ireland?',
    a: 'Most savings interest earned in Ireland is subject to DIRT (Deposit Interest Retention Tax) at 33%. Irish banks and some EU providers deduct it automatically before paying you interest. Many EU-based platforms pay interest gross, meaning you must declare it yourself and pay the DIRT due via Revenue. State Savings products from An Post/NTMA are the main exception — all returns are entirely tax-free. People aged 65+ on a low income may qualify for a DIRT exemption or refund.',
  },
  {
    q: 'Is my money protected if I save with an EU bank instead of an Irish one?',
    a: "Yes, in principle. Every EU-licensed bank — Irish or otherwise — is covered by a national Deposit Guarantee Scheme protecting up to €100,000 per person, per institution. An EU provider's protection comes from its home country's scheme rather than Ireland's, but the coverage level is the same. Always confirm which scheme applies and that the provider is properly licensed before depositing money.",
  },
];

const CARDS_FAQ = [
  {
    // scripts/build-page-analysis.mjs rewrites this answer from data/cards.json
    // (it also runs in the fortnightly rate check), naming the current cheapest card.
    q: 'Which Irish credit card has the lowest overall cost?',
    a: 'If you carry a balance, the card with the lowest representative APR in our table costs least. If you clear your balance in full every month, you pay no interest on any card.',
  },
  {
    q: 'What does representative APR mean for Irish credit cards?',
    a: 'Every Irish credit card issuer is legally required by the CCPC to publish a representative APR. It assumes a €1,500 balance repaid over 12 months including the mandatory €30 government stamp duty. It is the only standardised total-cost metric available for credit cards — because a card has no fixed term or balance, a "total cost of credit" figure like the loans page uses is not meaningful here.',
  },
  {
    q: 'How do balance-transfer offers work?',
    a: 'An introductory balance-transfer offer lets you move debt from another card at a lower rate for a set period. Offers vary widely: some are 0% (Revolut: up to 6 months; PTSB Ice: 6 months; Avant Everyday+: 6 months; BOI Classic/Platinum Advantage/Aer: 7 months; Avant One Card: 9 months; An Post Money Classic: 12 months) while others are a reduced rate rather than 0% (AIB Platinum: 3.83% variable for 12 months; BOI Affinity: 2.9% fixed for 12 months). Several BOI offers are new-customer-only and an either/or choice with a 0% purchase offer. Some require the transfer within a deadline (Avant and An Post Money Classic: 90 days from opening). Some have a balance cap (AIB Platinum: €5,000). All terms change frequently — always confirm directly with the issuer before applying.',
  },
  {
    q: 'What annual fees do Irish credit cards charge?',
    a: 'All Irish credit cards carry the government stamp duty of €30 per year — this applies to every card on this page. Most cards have no additional annual card fee beyond the stamp duty. Exceptions: Bank of Ireland Platinum Advantage charges approximately €76.18/year, and the BOI Aer Credit Card charges approximately €78/year. Bank of Ireland will withdraw the Aer card and its benefits on 30 November 2027. Confirm current fee amounts with Bank of Ireland directly.',
  },
  {
    q: 'What is the cheapest way to use a credit card?',
    a: 'If you clear your full balance every month, you pay zero interest — regardless of the APR on the card. The representative APR only matters if you carry a balance. This is why a card with strong rewards can beat a low-APR card for disciplined payers, while the APR ranking is the correct metric for anyone who expects to carry a balance.',
  },
  {
    q: 'Which credit card providers are included in this comparison?',
    a: 'This table covers all issuers with live credit cards in the Irish market: AIB, Bank of Ireland, PTSB, An Post Money, Avant Money, and Revolut. Monzo and N26 operate in Ireland but do not currently offer a credit card here. KBC and Ulster Bank have exited the Irish market — any older comparison that includes them is out of date.',
  },
  {
    q: 'What is the government stamp duty on Irish credit cards?',
    a: 'A €30 government stamp duty applies to all Irish credit cards each year. Avant Money Everyday+ refunds it the same day. It is charged once per card per year — not per transaction — and is collected by your card issuer on behalf of Revenue. The €30 is built into the representative APR of every other card shown here, so the APR figures already account for it.',
  },
];

// ── JSON-LD builders ──────────────────────────────────────────────────────────

const BASE = 'https://borrowclever.ie';

function org() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'BorrowClever',
    url: BASE,
    logo: `${BASE}/logo.svg`,
    sameAs: ['https://www.instagram.com/borrowclever/'],
    description: "Ireland's independent personal loan, credit card and savings comparison service. Rates verified periodically from provider websites and CCPC.ie.",
  };
}

function webpage(url, name, description, dateModified) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    url,
    name,
    description,
    dateModified,
    inLanguage: 'en-IE',
    isPartOf: { '@type': 'WebSite', url: BASE, name: 'BorrowClever' },
  };
}

function breadcrumb(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

function faqPage(faqs) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(f => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
}

function dataset(name, description, url, dateModified) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name,
    description,
    url,
    dateModified,
    creator: { '@type': 'Organization', name: 'BorrowClever', url: BASE },
    spatialCoverage: { '@type': 'Place', name: 'Ireland' },
    inLanguage: 'en-IE',
  };
}

function ldScript(blocks) {
  return `\n<script type="application/ld+json">\n${JSON.stringify(
    Array.isArray(blocks) ? blocks : [blocks],
    null, 2
  )}\n</script>\n`;
}

// ── Step 1: sitemap.xml ───────────────────────────────────────────────────────
require('./scripts/build-sitemap.cjs');

// ── Step 2: homepage (index.html) ─────────────────────────────────────────────
(function buildHomepage() {
  const featured = loans
    .filter(l => l.homepage === true)
    .sort((a, b) => a.apr - b.apr);

  if (featured.length === 0) {
    console.error('[build] ERROR: no loans have homepage:true — homepage hero unchanged');
    return;
  }

  const bestFeatured = featured[0];

  // JSON-LD for homepage
  const buildDate = today();
  const jsonld = ldScript([
    org(),
    { '@context': 'https://schema.org', '@type': 'WebSite', url: BASE, name: 'BorrowClever',
      description: "Ireland's independent personal loan and credit card comparison service." },
    webpage(`${BASE}/`, 'Compare Loans, Credit Cards & Savings Ireland | BorrowClever',
      "Compare every Irish personal loan, credit card and savings account by what it really costs or earns. Independent rankings, no lender pays to rank higher. Rates verified fortnightly.",
      buildDate),
  ]);

  const indexPath = path.join(__dirname, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');

  html = inject(html, 'JSONLD', jsonld);

  fs.writeFileSync(indexPath, html, 'utf8');
  console.log(`[build] index.html: best ${bestFeatured.apr.toFixed(2)}%`);
})();

// ── Step 3: loans.html ────────────────────────────────────────────────────────
(function buildLoans() {
  const dateIso  = loansMeta.last_full_review;
  const dateLong = fmtDateLong(dateIso);

  const jsonld = ldScript([
    org(),
    webpage(`${BASE}/loans.html`,
      `Personal Loan Comparison Ireland ${dateIso.slice(0, 4)} | BorrowClever`,
      'Compare personal loans from every Irish lender — banks and credit unions — ranked by total cost of credit on a €10,000 loan. Independently verified.',
      dateIso),
    breadcrumb([
      { name: 'Home', url: `${BASE}/` },
      { name: 'Personal Loans', url: `${BASE}/loans.html` },
    ]),
    faqPage(LOANS_FAQ),
    dataset(
      `Irish Personal Loan Rates ${dateIso.slice(0, 4)}`,
      'Personal loan APRs from all major Irish lenders including banks and credit unions, ranked by total cost of credit on €10,000 over 5 years. Verified fortnightly.',
      `${BASE}/loans.html`,
      dateIso
    ),
  ]);

  const loansPath = path.join(__dirname, 'loans.html');
  let html = fs.readFileSync(loansPath, 'utf8');

  html = inject(html, 'JSONLD', jsonld);
  html = inject(html, 'LAST_VERIFIED', dateLong);

  fs.writeFileSync(loansPath, html, 'utf8');
  console.log(`[build] loans.html: dateModified ${dateIso} | last verified "${dateLong}"`);
})();

// ── Step 4: cards.html ────────────────────────────────────────────────────────
(function buildCards() {
  const dateIso  = cardsMeta.last_full_review;
  const dateLong = fmtDateLong(dateIso);

  const jsonld = ldScript([
    org(),
    webpage(`${BASE}/cards.html`,
      `Best Credit Cards in Ireland ${dateIso.slice(0, 4)}: 16 Cards Compared | BorrowClever`,
      'The best credit cards in Ireland for carrying a balance, balance transfers, purchases, cashback and travel. APRs, fees and 0% offers on 16 cards compared.',
      dateIso),
    breadcrumb([
      { name: 'Home', url: `${BASE}/` },
      { name: 'Credit Cards', url: `${BASE}/cards.html` },
    ]),
    faqPage(CARDS_FAQ),
    dataset(
      `Irish Credit Card Rates ${dateIso.slice(0, 4)}`,
      'Representative APRs and balance-transfer offers for all Irish credit cards, ranked by total cost of credit. Verified fortnightly from CCPC.ie and issuer websites.',
      `${BASE}/cards.html`,
      dateIso
    ),
  ]);

  const cardsPath = path.join(__dirname, 'cards.html');
  let html = fs.readFileSync(cardsPath, 'utf8');

  html = inject(html, 'JSONLD', jsonld);
  html = inject(html, 'LAST_VERIFIED', dateLong);

  fs.writeFileSync(cardsPath, html, 'utf8');
  console.log(`[build] cards.html: dateModified ${dateIso} | last verified "${dateLong}"`);
})();

// ── Step 5: savings.html ──────────────────────────────────────────────────────
(function buildSavings() {
  const dateIso  = savingsMeta.last_full_review;
  const dateLong = fmtDateLong(dateIso);

  const jsonld = ldScript([
    org(),
    webpage(`${BASE}/savings.html`,
      `Savings & Deposit Account Comparison Ireland ${dateIso.slice(0, 4)} | BorrowClever`,
      'Compare every deposit and savings account available to Irish savers — banks, An Post State Savings, credit unions, and EU digital banks — ranked by AER. Independently verified.',
      dateIso),
    breadcrumb([
      { name: 'Home', url: `${BASE}/` },
      { name: 'Savings & Deposit Accounts', url: `${BASE}/savings.html` },
    ]),
    faqPage(SAVINGS_FAQ),
    dataset(
      `Irish Savings & Deposit Account Rates ${dateIso.slice(0, 4)}`,
      'Deposit and savings account AERs from Irish banks, An Post State Savings, credit unions, and EU digital banks and marketplaces available to Irish savers. Verified periodically.',
      `${BASE}/savings.html`,
      dateIso
    ),
  ]);

  const savingsPath = path.join(__dirname, 'savings.html');
  let html = fs.readFileSync(savingsPath, 'utf8');

  html = inject(html, 'JSONLD', jsonld);
  html = inject(html, 'LAST_VERIFIED', dateLong);

  fs.writeFileSync(savingsPath, html, 'utf8');
  console.log(`[build] savings.html: dateModified ${dateIso} | last verified "${dateLong}"`);
})();

// ── Step 6: privacy.html ──────────────────────────────────────────────────────
(function buildPrivacy() {
  const buildDate = today();

  const jsonld = ldScript([
    org(),
    webpage(`${BASE}/privacy.html`,
      'Privacy Policy | BorrowClever',
      'BorrowClever privacy policy. How we collect, use and store your personal data including email addresses.',
      buildDate),
    breadcrumb([
      { name: 'Home', url: `${BASE}/` },
      { name: 'Privacy Policy', url: `${BASE}/privacy.html` },
    ]),
  ]);

  const privacyPath = path.join(__dirname, 'privacy.html');
  let html = fs.readFileSync(privacyPath, 'utf8');

  html = inject(html, 'JSONLD', jsonld);

  fs.writeFileSync(privacyPath, html, 'utf8');
  console.log(`[build] privacy.html: dateModified ${buildDate}`);
})();
