// scripts/lib/product-schema.mjs
// schema.org markup for the rates we publish: one LoanOrCredit, CreditCard or
// DepositAccount per product, with its APR or AER, provider and the date it
// was checked, wrapped in an ItemList in the page's own ranking order.
//
// Answer engines (ChatGPT, Perplexity, Google AI Overviews) can then quote
// "PTSB Personal Loan, 7.20% APR, checked 2 December 2026" straight from the
// markup instead of parsing the table. Used by build-best-pages.mjs,
// build-lender-pages.mjs (through articlePage's extraLd) and
// build-product-schema.mjs (loans.html, cards.html, savings.html).
//
// Averages (the credit-union average loan and savings rate) are not products,
// so they are left out.

import { money, rateNum, longDate, label, loanFacts, isPaused } from "./rate-facts.mjs";

const BASE = "https://borrowclever.ie";
const LOAN = { amount: 10000, months: 60 };
const isAverage = (s) => /average/i.test(s || "");

const provider = (name) => ({ "@type": "BankOrCreditUnion", name });

// The first sentence of a products.json / savings.json note, or "" for a dash.
const firstNote = (notes) => {
  const s = String(notes || "").split(" · ")[0].split(/(?<=\.)\s/)[0].trim().replace(/\.$/, "");
  return /^[—–-]?$/.test(s) ? "" : s;
};
const GREEN = new Set(["sbci-energy", "green-personal", "green-car-home"]);

// Conditions a reader must know before quoting a loan's rate.
function loanCondition(p, revolutRange) {
  if (GREEN.has(p.product)) return firstNote(p.notes);
  if (p.slug === "revolut-loan-personal" && revolutRange) return `Representative APR: your rate depends on your credit profile, from ${revolutRange.low}% to ${revolutRange.high}% APR`;
  if (/^Max APR/.test(firstNote(p.notes))) return `Representative APR; ${firstNote(p.notes).replace(/^Max/, "maximum")}`;
  return "";
}

/** Standard and green loans open to applications, from products.json, cheapest total cost first. */
export function loanItems(d) {
  const checked = longDate(d.loansData.meta.last_full_review);
  const { revolutRange } = loanFacts(d);
  return d.products
    .filter((p) => p.category === "loan" && !isPaused(p) && money(p.costOfCredit) && rateNum(p.rate) && !isAverage(p.slug))
    .sort((a, b) => money(a.costOfCredit) - money(b.costOfCredit))
    .map((p) => ({
      "@type": "LoanOrCredit",
      name: label(p),
      provider: provider(p.lenderName),
      annualPercentageRate: rateNum(p.rate),
      amount: { "@type": "MonetaryAmount", value: LOAN.amount, currency: "EUR" },
      loanTerm: { "@type": "QuantitativeValue", value: LOAN.months, unitCode: "MON" },
      currency: "EUR",
      areaServed: { "@type": "Country", name: "Ireland" },
      description: [
        `${p.rate} APR${p.rateType ? ` (${p.rateType.toLowerCase()})` : ""}.`,
        loanCondition(p, revolutRange) && `${loanCondition(p, revolutRange)}.`,
        `On €10,000 over 5 years: ${p.monthly} a month, ${p.costOfCredit} in interest, ${p.totalRepayable} repaid in total. Rate checked ${checked}.`,
      ].filter(Boolean).join(" "),
      ...(p.url ? { url: p.url } : {}),
    }));
}

/** Credit cards from products.json, lowest APR first. */
export function cardItems(d) {
  const checked = longDate(d.cardsData.meta.last_full_review);
  return d.products
    .filter((p) => p.category === "card" && rateNum(p.apr))
    .sort((a, b) => rateNum(a.apr) - rateNum(b.apr))
    .map((p) => ({
      "@type": "CreditCard",
      name: p.name,
      provider: provider(p.lenderName),
      annualPercentageRate: rateNum(p.apr),
      ...(rateNum(p.purchaseRate) ? { interestRate: rateNum(p.purchaseRate) } : {}),
      currency: "EUR",
      areaServed: { "@type": "Country", name: "Ireland" },
      description: [
        `${p.apr} APR`,
        p.purchaseRate && `${p.purchaseRate} purchase rate`,
        p.balanceTransfer && `balance transfer: ${p.balanceTransfer.replace(/\.$/, "")}`,
        p.annualFee && `annual fee: ${p.annualFee}`,
        firstNote(p.notes),
      ].filter(Boolean).join("; ") + `. Rate checked ${checked}.`,
      ...(p.url ? { url: p.url } : {}),
    }));
}

/** Savings accounts from data/savings.json, highest AER first. */
export function savingsItems(d) {
  const checked = longDate(d.savingsData.meta.last_full_review);
  const urls = new Map(d.products.filter((p) => p.category === "savings").map((p) => [p.slug, p.url]));
  return d.savingsData.savings
    .filter((s) => typeof s.aer === "number" && !isAverage(s.lender))
    .sort((a, b) => b.aer - a.aer)
    .map((s) => ({
      "@type": "DepositAccount",
      name: `${s.lender} ${s.product}`,
      provider: provider(s.lender),
      interestRate: s.aer,
      currency: "EUR",
      areaServed: { "@type": "Country", name: "Ireland" },
      description: [
        `${s.aer}% AER`,
        s.rateType && s.rateType.toLowerCase(),
        // term often repeats the account type ("Instant access"): keep one.
        s.term && s.term.toLowerCase().startsWith(String(s.accountType).toLowerCase()) ? s.term : `${s.accountType}${s.term ? `, ${s.term}` : ""}`,
        s.taxAtSource === false ? "interest paid gross (you pay DIRT yourself)" : "DIRT deducted at source",
        firstNote(s.notes),
      ].filter(Boolean).join("; ") + `. Rate checked ${checked}.`,
      ...(urls.get(s.id) ? { url: urls.get(s.id) } : {}),
    }));
}

/** An ItemList of products for one page, in the page's ranking order. */
export function productList({ name, path, items, order = "https://schema.org/ItemListOrderAscending" }) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    url: `${BASE}/${path}`,
    itemListOrder: order,
    numberOfItems: items.length,
    itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, item })),
  };
}

export const DESCENDING = "https://schema.org/ItemListOrderDescending";
