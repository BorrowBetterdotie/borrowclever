// scripts/build-lender-pages.mjs
// Writes one page per lender under lenders/ (e.g. lenders/aib.html): every
// loan, credit card and savings account we list from that lender, where each
// ranks against the whole market, and every rate change we have recorded for
// it since tracking began.
//
// Everything comes from products.json, data/savings.json and
// rates/rate-history.json (via scripts/lib/rate-facts.mjs), so the pages move
// with each fortnightly rate check. Pages are dated by the data's review
// date, never today. Shell: scripts/lib/article-page.mjs.
//
// Run:  node scripts/build-lender-pages.mjs [--check]
// (part of npm run build, and run by the fortnightly rate check)

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { articlePage, table } from "./lib/article-page.mjs";
import { loadData, loanFacts, cardFacts, interestText, rateMoves, esc, eur0, pct, money, rateNum, longDate, label } from "./lib/rate-facts.mjs";
import { loanItems, cardItems, savingsItems, productList } from "./lib/product-schema.mjs";

const root = new URL("../", import.meta.url);
const check = process.argv.includes("--check");
const data = loadData();
const L = loanFacts(data);
const C = cardFacts(data);

// lenderName in products.json → page slug, and the name savings.json uses.
export const LENDERS = [
  { name: "AIB", slug: "aib", savings: ["AIB"] },
  { name: "Bank of Ireland", slug: "bank-of-ireland", savings: ["Bank of Ireland"] },
  { name: "PTSB", slug: "ptsb", savings: ["PTSB"] },
  { name: "An Post Money", slug: "an-post-money", savings: [] },
  { name: "Avant Money", slug: "avant-money", savings: [] },
  { name: "Revolut", slug: "revolut", savings: ["Revolut"] },
];

const GREEN = new Set(["sbci-energy", "green-personal", "green-car-home"]);
const loansAll = data.products.filter((p) => p.category === "loan" && money(p.costOfCredit));
const standard = loansAll.filter((p) => !GREEN.has(p.product)).sort((a, b) => money(a.costOfCredit) - money(b.costOfCredit));
const cardsAll = data.products.filter((p) => p.category === "card" && rateNum(p.apr)).sort((a, b) => rateNum(a.apr) - rateNum(b.apr));
const firstDate = data.history[0]?.date;
const latest = (a, b) => (a > b ? a : b);
const short = (p) => label(p).replace(new RegExp(`^${p.lenderName}\\s+`), "");
const go = (p, text) => `<a href="/go/${p.slug}" target="_blank" rel="nofollow noopener noreferrer">${text}</a>`;

// Bank of Ireland's cards, one short section each. APR, fee and offer come from
// data/cards.json; "suits" is editorial. Salary minimums were read on
// personalbanking.bankofireland.com/borrow/credit-cards/compare-credit-cards/ on 1 January 2027.
const BOI_CARDS = [
  ["boi-classic", "€16,000", "You want a card with no annual fee and can clear a transferred balance, or a big purchase, inside the 0% period."],
  ["boi-platinum-advantage", "€40,000", "You clear the card every month and travel enough to use the insurance, which applies when you pay at least half of the fare with the card."],
  ["boi-affinity", "€16,000", "You need a full year at a low rate on a transferred balance, or want your card linked to a charity. No Bank of Ireland card without an annual fee has a lower APR."],
  ["boi-student", null, "You are a full-time student, or finished within the last two years, and have held a Bank of Ireland student or graduate current account for six months. It includes travel insurance, and the credit limit is €600 in your first two years, then up to €1,000."],
  ["boi-aer", "€16,000", "You fly Aer Lingus and would spend €5,000 a year on the card, the level that earns two return flights to Europe (you pay taxes and charges). You would have the benefits only until the card is withdrawn."],
];
const sentenceOf = (s, re) => String(s || "").split(/(?<=\.)\s+/).find((x) => re.test(x)) || "None.";
const boiCards = () => BOI_CARDS.map(([id, salary, suits]) => {
  const c = data.cardsData.cards.find((x) => x.id === id);
  if (!c) throw new Error(`lender pages: ${id} is not in data/cards.json`);
  const offer = (c.balanceTransferOffer || sentenceOf(c.notes, /0% on purchases/i)).replace(/,? then reverts to standard rate/i, "").replace(/ Then reverts to standard rate\./i, "").replace(/ Annual fee billed.*$/, "");
  return { c, salary, suits, offer: offer.replace(/\.*$/, ".") };
});
const aerWithdrawal = () => {
  const aer = data.cardsData.cards.find((c) => c.id === "boi-aer");
  return aer?.withdrawn ? `Bank of Ireland will withdraw the Aer Credit Card and its benefits on ${longDate(aer.withdrawn)}.` : "";
};
const boiSection = () => `
  ${aerWithdrawal() ? `<p><strong>${esc(aerWithdrawal())}</strong> If you have one, see <a href="/guides/aer-credit-card-withdrawal-ireland.html">what to do before it ends</a>.</p>` : ""}
${boiCards().map(({ c, salary, suits, offer }) => `  <h3>${esc(c.product)}</h3>
  <ul>
    <li><strong>APR:</strong> ${pct(c.apr)} (purchase rate ${esc(c.purchaseRate)})</li>
    <li><strong>Annual fee:</strong> ${c.annualFee ? `€${Number(c.annualFee).toFixed(2).replace(/\.00$/, "")}` : "none"}, plus €30 stamp duty</li>
    <li><strong>Intro offer:</strong> ${esc(offer)}</li>
${salary ? `    <li><strong>Minimum salary:</strong> ${salary}</li>\n` : ""}    <li><strong>Suits you if:</strong> ${esc(suits.charAt(0).toLowerCase() + suits.slice(1))}</li>
  </ul>`).join("\n")}
  <p>Compare them with every other lender's cards on our <a href="/cards.html">best credit cards in Ireland</a> page.</p>`;

function lenderPage(lender) {
  const loans = loansAll.filter((p) => p.lenderName === lender.name).sort((a, b) => money(a.costOfCredit) - money(b.costOfCredit));
  const cards = cardsAll.filter((p) => p.lenderName === lender.name);
  const savings = data.savingsData.savings.filter((s) => lender.savings.includes(s.lender) && typeof s.aer === "number").sort((a, b) => b.aer - a.aer);
  if (!loans.length && !cards.length) throw new Error(`lender pages: no products for ${lender.name}`);
  const slugs = new Set([...loans, ...cards].map((p) => p.slug));
  const moves = [...rateMoves(data, "loan"), ...rateMoves(data, "card")].filter((m) => slugs.has(m.slug)).sort((a, b) => b.date.localeCompare(a.date));
  const dateIso = [data.loansData.meta.last_full_review, data.cardsData.meta.last_full_review, savings.length ? data.savingsData.meta.last_full_review : ""].reduce(latest);

  const kinds = [loans.length && "Personal Loan", cards.length && "Credit Card", savings.length && "Savings"].filter(Boolean);
  const kindsLower = [loans.length && "personal loan", cards.length && "credit card", savings.length && "savings"].filter(Boolean);
  const join = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0]);

  // ── Summary ──
  const bestStd = loans.find((p) => !GREEN.has(p.product));
  const stdRank = bestStd ? standard.indexOf(bestStd) + 1 : 0;
  const cheapestCard = cards[0];
  const cardRank = cheapestCard ? cardsAll.indexOf(cheapestCard) + 1 : 0;
  const summary = [];
  if (bestStd) {
    const vsBest = money(bestStd.costOfCredit) - money(L.best.costOfCredit);
    summary.push(bestStd === L.best
      ? `${esc(lender.name)}'s ${esc(short(bestStd))} is the cheapest standard personal loan we list: ${esc(bestStd.costOfCredit)} in interest on €10,000 over five years.`
      : `${esc(lender.name)}'s cheapest standard personal loan, the ${esc(short(bestStd))} at ${esc(bestStd.rate)} APR, ranks ${stdRank} of ${standard.length} on total cost: ${esc(bestStd.costOfCredit)} on €10,000 over five years, ${eur0(Math.abs(vsBest))} ${vsBest > 0 ? "more" : "less"} than ${esc(label(L.best))}.`);
    if (bestStd.slug === "revolut-loan-personal" && L.revolutRange) {
      const r = L.revolutRange;
      summary.push(`That ${pct(r.low)} is the bottom of a ${pct(r.low)}–${pct(r.high)} range set by your credit score: at ${pct(r.high)} the same loan would cost about ${eur0(r.costAtHigh)}, so get a quote before comparing.`);
    }
  }
  if (cheapestCard) {
    summary.push(cardRank === 1
      ? `Its ${esc(short(cheapestCard))} has the lowest APR of any Irish credit card we list, at ${esc(cheapestCard.apr)}.`
      : `Its lowest-APR credit card, the ${esc(short(cheapestCard))} at ${esc(cheapestCard.apr)}, ranks ${cardRank} of ${cardsAll.length}; the lowest is ${esc(C.low.lender)} ${esc(C.low.product)} at ${pct(C.low.apr)}.`);
  }

  // ── Tables ──
  const loanRows = loans.map((p) => {
    const green = GREEN.has(p.product);
    const rank = green ? "Green loan" : `${standard.indexOf(p) + 1} of ${standard.length}`;
    return `    <tr><th scope="row">${esc(short(p))}${p.status === "paused" ? '<span class="sub">Applications paused</span>' : green ? '<span class="sub">Energy upgrades only</span>' : ""}</th><td class="num rate">${esc(p.rate)}</td><td class="num m-hide">${esc(p.monthly)}</td><td class="num">${esc(p.costOfCredit)}</td><td class="num m-hide">${rank}</td><td class="num">${go(p, "Check rate")}</td></tr>`;
  });
  const cardRows = cards.map((p) => `    <tr><th scope="row">${esc(short(p))}</th><td class="num rate">${esc(p.apr)}</td><td class="num m-hide">${p.annualFee && Number(String(p.annualFee).replace(/[€,]/g, "")) ? esc(p.annualFee) : "None"}</td><td class="num">${interestText(p)}</td><td class="num m-hide">${cardsAll.indexOf(p) + 1} of ${cardsAll.length}</td><td class="num">${go(p, "Check rate")}</td></tr>`);
  const savingsRows = savings.map((s) => `    <tr><th scope="row">${esc(s.product)}</th><td>${esc(s.accountType)}</td><td class="num rate">${pct(s.aer)}</td><td class="num">${eur0(s.aer * 100)}</td></tr>`);

  // ── Rate history ──
  const history = moves.length
    ? `<ul>\n${moves.map((m) => `    <li><strong>${longDate(m.date)}:</strong> ${esc(m.name.replace(new RegExp(`^${lender.name}\\s+`), ""))} ${m.to < m.from ? "fell" : "rose"} from ${pct(m.from)} to ${pct(m.to)}.</li>`).join("\n")}\n  </ul>`
    : `<p>None of ${esc(lender.name)}'s loan or card rates has changed since we started tracking on ${longDate(firstDate)}.</p>`;

  const body = `
  <div class="pick">
    <div class="pick-label">${esc(lender.name)} at a glance</div>
    <p>${summary.join(" ")}</p>
  </div>

  ${loans.length ? `<h2>${esc(lender.name)} personal loans</h2>
  <p>Cost of €10,000 over five years. Rank is among the ${standard.length} standard personal loans we list, cheapest first.</p>
  ${table([["Loan"], ["APR", "num"], ["Monthly", "num m-hide"], ["Total interest", "num"], ["Rank", "num m-hide"], ["", "num"]], loanRows)}` : ""}

  ${cards.length ? `<h2 id="credit-cards">${esc(lender.name)} credit cards</h2>
  <p>Interest assumes a €2,000 balance held all year at the card's purchase rate. The €30 a year government stamp duty and any annual fee, which are part of the APR, are extra.${cards.some((p) => data.cardsData.cards.some((c) => c.stampDutyRefunded && `${c.lender} ${c.product}` === p.name)) ? ` ${esc(C.dutyNote.replace(/ it$/, " the stamp duty"))}.` : ""}</p>
  ${table([["Card"], ["APR", "num"], ["Annual fee", "num m-hide"], ["Interest on €2,000", "num"], ["Rank", "num m-hide"], ["", "num"]], cardRows)}${lender.slug === "bank-of-ireland" ? boiSection() : ""}` : ""}

  ${savings.length ? `<h2>${esc(lender.name)} savings accounts</h2>
  <p>What €10,000 earns in a year, before 33% DIRT. Compare with <a href="/best/best-savings-accounts-ireland.html">the best rate in each type of account</a>.</p>
  ${table([["Account"], ["Type"], ["AER", "num"], ["€10,000 for a year", "num"]], savingsRows)}` : ""}

  <h2>${esc(lender.name)} rate changes since ${longDate(firstDate)}</h2>
  ${history}
  <p>See every lender's rates over time on the <a href="/rate-tracker/">rate tracker</a>.</p>

  <p><a href="/loans.html">Compare every Irish personal loan →</a><br><a href="/cards.html">Compare every Irish credit card →</a></p>`;

  const faqs = [];
  if (bestStd) faqs.push({ q: `What is ${lender.name}'s personal loan rate?`, a: `${lender.name}'s ${short(bestStd)} is ${bestStd.rate} APR. On €10,000 over five years that is ${bestStd.monthly} a month and ${bestStd.costOfCredit} in interest, ranking ${stdRank} of ${standard.length} standard personal loans we list. Rates checked ${longDate(data.loansData.meta.last_full_review)}.` });
  if (cheapestCard) faqs.push({ q: `What is the interest rate on ${lender.name} credit cards?`, a: `${cards.length > 1 && rateNum(cards.at(-1).apr) === rateNum(cheapestCard.apr) ? `All ${lender.name} credit cards we list have a ${cheapestCard.apr} APR` : `${lender.name}'s credit cards range from ${cheapestCard.apr} APR (${short(cheapestCard)})${cards.length > 1 ? ` to ${cards.at(-1).apr} (${short(cards.at(-1))})` : ""}`}. The lowest APR of any Irish card we list is ${C.low.lender} ${C.low.product} at ${pct(C.low.apr)}.` });

  if (lender.slug === "bank-of-ireland" && aerWithdrawal()) faqs.push({ q: "Is the Bank of Ireland Aer Credit Card being withdrawn?", a: aerWithdrawal() });

  return articlePage({
    path: `lenders/${lender.slug}.html`,
    title: `${lender.name} ${kinds.join(", ").replace(/, ([^,]*)$/, " & $1")} Rates ${dateIso.slice(0, 4)}: How They Compare`,
    h1: `${lender.name} ${join(kindsLower)} rates`,
    description: `${lender.name}'s ${join(kindsLower)} rates, ranked against every Irish lender, with every rate change since ${longDate(firstDate)}.${lender.slug === "bank-of-ireland" ? " Includes Bank of Ireland credit cards: Classic, Platinum Advantage, Affinity, Student and Aer." : bestStd ? ` Personal loan from ${bestStd.rate} APR.` : ""}`,
    eyebrow: `${lender.name} rates`,
    sub: `Every ${join(kindsLower)} product we list from ${esc(lender.name)}, where each ranks against the whole Irish market, and how its rates have moved. Rates checked ${longDate(dateIso)}.`,
    body,
    faqs,
    crumbs: [{ name: "Lenders", href: "/lenders/" }],
    related: [{ href: "/loans.html", label: "Compare all personal loan rates" }, { href: "/cards.html", label: "Compare all Irish credit cards" }],
    dateIso,
    extraLd: [productList({
      name: `${lender.name} loans, credit cards and savings accounts`,
      path: `lenders/${lender.slug}.html`,
      items: [
        ...loanItems(data).filter((i) => i.provider.name === lender.name),
        ...cardItems(data).filter((i) => i.provider.name === lender.name),
        ...savingsItems(data).filter((i) => lender.savings.includes(i.provider.name)),
      ],
      order: "https://schema.org/ItemListUnordered",
    })],
  });
}

// ── lenders/index.html: a simple list ──────────────────────────────────────
function indexPage() {
  const rows = LENDERS.map((l) => {
    const loan = standard.find((p) => p.lenderName === l.name);
    const card = cardsAll.find((p) => p.lenderName === l.name);
    return `    <tr><th scope="row"><a href="/lenders/${l.slug}.html">${esc(l.name)}</a></th><td class="num">${loan ? esc(loan.rate) : "–"}</td><td class="num">${card ? esc(card.apr) : "–"}</td></tr>`;
  });
  const dateIso = latest(data.loansData.meta.last_full_review, data.cardsData.meta.last_full_review);
  return articlePage({
    path: "lenders/index.html",
    title: "Irish Lenders Compared: Loan and Credit Card Rates by Lender",
    h1: "Irish lenders compared",
    description: "Personal loan and credit card rates for each Irish lender we track, with how each ranks and how its rates have changed.",
    eyebrow: "Lenders",
    sub: `Each lender's lowest standard personal loan and credit card rate. Open a lender for every product and its rate history. Rates checked ${longDate(dateIso)}.`,
    body: `
  <h2>Lowest rate at each lender</h2>
  ${table([["Lender"], ["Personal loan from", "num"], ["Credit card from", "num"]], rows)}
  <p>Credit unions set their own rates, so they don't have a page here: see <a href="/guides/credit-union-vs-bank-loan-ireland.html">credit union vs bank loans</a>.</p>`,
    faqs: [{ q: "Which Irish lender has the cheapest personal loan?", a: `${L.best.lenderName}, at ${L.best.rate} APR, is the cheapest standard personal loan we list: ${L.best.costOfCredit} in interest on €10,000 over five years.` }],
    crumbs: [],
    related: [{ href: "/loans.html", label: "Compare all personal loan rates" }, { href: "/cards.html", label: "Compare all Irish credit cards" }],
    dateIso,
  });
}

// ── Write ──────────────────────────────────────────────────────────────────
mkdirSync(new URL("lenders/", root), { recursive: true });
const pages = [indexPage(), ...LENDERS.map(lenderPage)];
let stale = 0;
for (const { path, html } of pages) {
  const file = new URL(path, root);
  if ((existsSync(file) ? readFileSync(file, "utf8") : "") !== html) {
    stale++;
    if (check) console.log(`lender page out of date: ${path}`);
    else writeFileSync(file, html);
  }
}
console.log(`lender pages: ${stale} of ${pages.length} ${check ? "out of date" : "updated"}.`);
if (check && stale) process.exit(1);
