// scripts/build-purpose-pages.mjs
// Writes loan-purpose pages under loans-for/, generated from products.json so
// they move with each fortnightly rate check (this replaces the hand-coded
// approach in docs/superpowers/plans/2026-08-12-purpose-loan-pages.md, which
// had July rates baked in).
//
//   loans-for/car-loans-ireland.html
//   loans-for/home-improvement-loans-ireland.html
//   loans-for/credit-union-loans-ireland.html
//
// Only purposes where the data says something specific get a page: a green
// car loan, SBCI energy loans, home-improvement loans and lenders' maximum
// amounts and terms, and credit unions (membership rules, the legal rate cap
// and how their rates sit against the banks'). Wedding/holiday/education pages would just repeat the
// personal-loan table, so they are deliberately not built (thin pages).
//
// Costs are on €10,000 over five years, the band every listed rate is quoted
// for; lenders' loan limits and maximum terms come from each product's notes.
//
// Run:  node scripts/build-purpose-pages.mjs [--check]
// (part of npm run build, and run by the fortnightly rate check)

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { articlePage, table } from "./lib/article-page.mjs";
import { loadData, loanFacts, esc, eur0, pct, money, rateNum, longDate, label } from "./lib/rate-facts.mjs";
import { amortize } from "../lib/amortization.mjs";
import * as carServices from "./lib/car-services.mjs";
import * as homeEnergy from "./lib/home-energy.mjs";
import * as renovation from "./lib/renovation.mjs";

const root = new URL("../", import.meta.url);
const check = process.argv.includes("--check");
const data = loadData();
const L = loanFacts(data);
const checked = data.loansData.meta.last_full_review;
const year = checked.slice(0, 4);

const loans = data.products.filter((p) => p.category === "loan" && money(p.costOfCredit));
const byCost = (a, b) => money(a.costOfCredit) - money(b.costOfCredit);
const standard = loans.filter((p) => p.product === "personal" || p.product === "home-improve").sort(byCost);

// "€1k–€75k, up to 84 months" → { min: 1000, max: 75000, months: 84 }
const amt = (s, k) => Number(s.replace(/,/g, "")) * (k ? 1000 : 1);
function limits(p) {
  const m = /€([\d.,]+)(k)?\s*[–-]\s*€([\d.,]+)(k)?,?\s*up to (\d+) months/.exec(p.notes || "");
  return m ? { min: amt(m[1], m[2]), max: amt(m[3], m[4]), months: Number(m[5]) } : null;
}
const fmtLimits = (p) => {
  const l = limits(p);
  return l ? `${eur0(l.max)} · ${l.months / 12 === Math.round(l.months / 12) ? `${l.months / 12} yrs` : `${l.months} mths`}` : "Ask lender";
};
const go = (p) => `<a href="/go/${p.slug}" target="_blank" rel="nofollow noopener noreferrer">Check rate</a>`;
const defaultSub = (p) => p.slug === "revolut-loan-personal" && L.revolutRange ? `Advertised rate; up to ${pct(L.revolutRange.high)} by credit score`
  : /credit union/i.test(p.badge || "") ? "Credit union: members only" : "";
const row = (p, i, sub = defaultSub(p)) => `    <tr${i === 0 ? ' class="best"' : ""}><th scope="row">${esc(label(p))}${sub ? `<span class="sub">${sub}</span>` : ""}</th><td class="num rate">${esc(p.rate)}</td><td class="num">${esc(p.costOfCredit)}</td><td class="num m-hide">${fmtLimits(p)}</td><td class="num">${go(p)}</td></tr>`;
const HEAD = [["Loan"], ["APR", "num"], ["Interest on €10k / 5 yrs", "num"], ["Max amount · term", "num m-hide"], ["", "num"]];
const crumbs = [{ name: "Personal Loans", href: "/loans.html" }];
const related = [{ href: "/loans.html", label: "Compare all personal loan rates" }, { href: "/best/cheapest-personal-loans-ireland.html", label: "The cheapest personal loans in Ireland" }];

// ── Car loans ──────────────────────────────────────────────────────────────
function carPage() {
  const greenCar = loans.find((p) => p.product === "green-car-home");
  const services = carServices.liveListings(carServices.loadListings(), carServices.todayIso());
  const five = amortize(10000, rateNum(L.best.rate), 60), seven = amortize(10000, rateNum(L.best.rate), 84);
  const longest = standard.map((p) => [p, limits(p)]).filter(([, l]) => l).sort((a, b) => b[1].months - a[1].months)[0];
  const body = `
  <div class="pick">
    <div class="pick-label">Cheapest way to borrow for a car, from a bank</div>
    <div class="pick-name">${greenCar ? `${esc(label(greenCar))}, ${esc(greenCar.rate)} APR` : `${esc(label(L.best))}, ${esc(L.best.rate)} APR`}</div>
    <p>${greenCar ? `For an electric or plug-in hybrid car: ${esc(greenCar.costOfCredit)} interest on €10,000 over five years. For any other car, the cheapest standard personal loan we list is ${esc(label(L.best))} at ${esc(L.best.rate)} APR (${esc(L.best.costOfCredit)}).` : `${esc(L.best.costOfCredit)} interest on €10,000 over five years.`}</p>
  </div>

  <h2>Car loans from Irish banks, cheapest first</h2>
  <p>Irish banks don't price a separate "car loan": you borrow on a personal loan, or on a green loan if the car is electric or a plug-in hybrid. Rates are for the €10,000 band; some lenders charge less on bigger loans (see the notes on the <a href="/loans.html">full loan table</a>).</p>
  ${table(HEAD, [greenCar && row(greenCar, 0, "Electric or plug-in hybrid only"), ...standard.map((p, i) => row(p, greenCar ? i + 1 : i))].filter(Boolean))}

  <h2>Loan, PCP or hire purchase?</h2>
  <p>Dealers often offer PCP (personal contract plan) or hire purchase. With both, the finance company owns the car until the last payment, and PCP ends with a large optional final payment. A personal loan makes you the owner from day one, and you can sell the car or clear the loan early. We don't compare PCP or hire purchase deals, so ask the dealer for the APR and total cost of credit and compare them with the table above.</p>

  <h2>How long can you borrow for?</h2>
  <p>${longest ? `The longest term we list is ${longest[1].months} months, at ${esc(longest[0].lenderName)}.` : ""} A longer term lowers the monthly repayment but raises the total interest: €10,000 at ${esc(L.best.rate)} costs ${eur0(five.monthly)} a month and ${eur0(five.totalInterest)} in interest over five years, or ${eur0(seven.monthly)} a month and ${eur0(seven.totalInterest)} over seven. Try other amounts in our <a href="/calculator/">loan calculator</a>.</p>

  ${carServices.sectionHtml(services)}`;
  return articlePage({
    path: "loans-for/car-loans-ireland.html",
    css: carServices.sectionCss(services),
    title: `Car Loans Ireland ${year}: Cheapest Bank Loans for a Car Compared`,
    h1: "Car loans in Ireland, compared",
    description: `Every Irish bank loan you can use to buy a car, ranked by total cost.${greenCar ? ` Electric or plug-in hybrid: ${label(greenCar)} at ${greenCar.rate} APR.` : ""} Any car: ${label(L.best)} at ${L.best.rate} APR.`,
    eyebrow: "Car loans",
    sub: `The cheapest ways to borrow for a car from an Irish bank, with the green-car rate, each lender's limits, and how a loan compares with PCP. Rates checked ${longDate(checked)}.`,
    body,
    faqs: [
      { q: "What is the cheapest car loan in Ireland?", a: `${greenCar ? `For an electric or plug-in hybrid, ${label(greenCar)} at ${greenCar.rate} APR. ` : ""}For any car, the cheapest standard personal loan we list is ${label(L.best)} at ${L.best.rate} APR: ${L.best.costOfCredit} in interest on €10,000 over five years. Rates checked ${longDate(checked)}.` },
      { q: "Is a personal loan better than PCP for a car?", a: "A personal loan makes you the owner straight away and has no large final payment; PCP usually has lower monthly payments but you don't own the car unless you make the final payment. Compare the APR and total cost of credit of both before deciding." },
    ],
    crumbs, related, dateIso: checked,
  });
}

// ── Home improvement loans ─────────────────────────────────────────────────
function homePage() {
  // Open loans first: a paused one is listed but never recommended.
  const paused = (p) => p.status === "paused";
  const sbci = loans.filter((p) => p.product === "sbci-energy").sort((a, b) => paused(a) - paused(b) || byCost(a, b));
  const green = loans.filter((p) => p.product === "green-personal" || p.product === "green-car-home").sort(byCost);
  const homeImprove = loans.filter((p) => p.product === "home-improve");
  const services = homeEnergy.liveListings(homeEnergy.loadListings(), homeEnergy.todayIso());
  const renovators = renovation.liveListings(renovation.loadListings(), renovation.todayIso());
  const body = `
  ${sbci[0] ? `<div class="pick">
    <div class="pick-label">Cheapest home-improvement borrowing</div>
    <div class="pick-name">${esc(label(sbci[0]))}, ${esc(sbci[0].rate)} APR</div>
    <p>${esc(sbci[0].costOfCredit)} interest on €10,000 over five years, if you have an SEAI grant and most of the money goes on energy works. Without that, the cheapest standard loan is ${esc(label(L.best))} at ${esc(L.best.rate)} (${esc(L.best.costOfCredit)}).</p>
  </div>` : ""}

  <h2>Energy upgrades with an SEAI grant: SBCI loans</h2>
  <p>The SBCI Home Energy Upgrade loans are government-backed and the cheapest borrowing we list. You need an SEAI grant, the work must be done through an SEAI-registered One Stop Shop or a Community Project Co-ordinator, and at least 75% of the loan must go on qualifying works. See <a href="/guides/seai-green-loan-eligibility.html">who qualifies</a> and <a href="/guides/seai-green-loan-eligibility.html#one-stop-shops">how to find a One Stop Shop</a>.</p>
  ${table(HEAD, sbci.map((p, i) => row(p, i, paused(p) ? "Applications paused" : "SEAI grant required")))}

  ${green.length ? `<h2>Green loans without an SEAI grant</h2>
  <p>Banks' own green loans need part of the money to go on energy-efficiency work, but no grant.</p>
  ${table(HEAD, green.map((p, i) => row(p, -1, esc((p.notes || "").split(" / ")[0]))))}` : ""}

  <h2>Any other home improvement: personal loans</h2>
  <p>For a kitchen, extension or anything else, you borrow on a personal loan.${homeImprove.length ? ` ${homeImprove.map((p) => esc(label(p))).join(", ")} ${homeImprove.length === 1 ? "is" : "are"} sold for home improvements, but ${homeImprove.length === 1 ? "it isn't" : "they aren't"} cheaper than the general personal loans below.` : ""} Some lenders lend for up to ten years on bigger amounts, which lowers the monthly repayment but raises the total interest.</p>
  ${table(HEAD, standard.map((p, i) => row(p, i)))}

  ${renovation.sectionHtml(renovators)}

  ${homeEnergy.sectionHtml(services)}`;
  return articlePage({
    path: "loans-for/home-improvement-loans-ireland.html",
    css: homeEnergy.sectionCss([...services, ...renovators]),
    title: `Home Improvement Loans Ireland ${year}: SBCI, Green and Personal Loans Compared`,
    h1: "Home improvement loans in Ireland, compared",
    description: `Every way to borrow for home improvements from an Irish bank, ranked by total cost.${sbci[0] ? ` With an SEAI grant: ${label(sbci[0])} at ${sbci[0].rate} APR.` : ""} Without: ${label(L.best)} at ${L.best.rate} APR.`,
    eyebrow: "Home improvement loans",
    sub: `SBCI energy-upgrade loans, banks' green loans and personal loans for any home improvement, ranked by what €10,000 over five years costs. Rates checked ${longDate(checked)}.`,
    body,
    faqs: [
      sbci[0] && { q: "What is the cheapest home improvement loan in Ireland?", a: `With an SEAI grant, ${label(sbci[0])} at ${sbci[0].rate} APR (${sbci[0].costOfCredit} on €10,000 over five years). Without a grant, the cheapest standard personal loan we list is ${label(L.best)} at ${L.best.rate} APR. Rates checked ${longDate(checked)}.` },
      { q: "Do I need an SEAI grant for a home energy loan?", a: "For the SBCI Home Energy Upgrade loans, yes, and most of the loan must go on qualifying energy works. Banks' own green loans don't need a grant, but part of the money must go on energy-efficiency improvements." },
    ].filter(Boolean),
    crumbs, related: [...related, { href: "/guides/seai-green-loan-eligibility.html", label: "SEAI green loan eligibility" }], dateIso: checked,
  });
}

// ── Credit union loans ─────────────────────────────────────────────────────
// Credit unions aren't on CCPC's tool, so the named rates come from
// data/credit-unions.json: personal loan APRs read from each credit union's own
// site (checked fortnightly by scripts/check-credit-unions.mjs). The ILCU
// survey average comes from products.json. Every row is costed on €10,000
// over five years. The comparison with banks lives in the CU vs bank guide;
// this page is about getting a credit union loan.
const CU_CAP = 12.68; // Credit Union Act 1997, s.38: 1% a month on the reducing balance
function cuPage() {
  const isCu = (p) => /credit union/i.test(`${p.badge || ""} ${p.lenderName || ""}`);
  const cuData = JSON.parse(readFileSync(new URL("data/credit-unions.json", root), "utf8"));
  const cuChecked = cuData.meta.checked;
  const avg = data.products.find((p) => p.category === "loan" && isCu(p) && /average/i.test(p.lenderName) && rateNum(p.rate));
  const named = cuData.creditUnions.map((c) => ({ ...c, lenderName: c.name, rate: `${c.apr}%`, cu: true })).sort((a, b) => a.apr - b.apr);
  if (!named.length) return null;
  // A lender's own published example where we have one (as on the other
  // pages), otherwise our amortisation of the APR.
  const cost = (apr, p) => p && money(p.costOfCredit) && money(p.monthly) ? { monthly: money(p.monthly), totalInterest: money(p.costOfCredit) } : amortize(10000, apr, 60);
  // Highest APR any bank loan we list can reach ("Max APR 19.9%" in notes, Revolut's range).
  const bankMax = Math.max(...loans.filter((p) => !isCu(p)).map((p) => Number((/Max APR ([\d.]+)%/.exec(p.notes || "") || [])[1]) || 0), L.revolutRange?.high || 0);
  const bankMaxP = loans.find((p) => !isCu(p) && Number((/Max APR ([\d.]+)%/.exec(p.notes || "") || [])[1]) === bankMax);
  // Headline: the lowest rate that isn't a "from" rate, so it's one most members get.
  const bestCu = named.find((c) => !c.from) || named[0];
  const avgNote = (data.loansData.loans.find((l) => l.id === "cu-average")?.notes || "").replace(/\.?\s*Max legal rate.*$/, "");
  const surveyWhen = (/(\w{3}\/\w{3} \d{4}|\w{3}[–-]\w{3} \d{4})/.exec(`${avgNote} ${avg?.notes || ""}`) || [])[1] || "";
  const banksBelow = standard.filter((p) => !isCu(p) && rateNum(p.rate) < rateNum(bestCu.rate));
  const sub = (p) => p === avg ? `ILCU-affiliated, survey${surveyWhen ? ` ${surveyWhen.replace("/", "–")}` : ""}` : p.cu ? [p.area, p.from ? "*Lowest rate in a range" : "", p.note].filter(Boolean).join(". ") : "";
  const visit = (p) => `<a href="${esc(p.url)}" target="_blank" rel="nofollow noopener noreferrer">Source</a>`;
  const cuName = (p) => p === avg ? "Credit union average" : p.lenderName;
  const cuRow = (p, i) => {
    const c = cost(rateNum(p.rate), p);
    return `    <tr${p === bestCu ? ' class="best"' : ""}><th scope="row">${esc(cuName(p))}${sub(p) ? `<span class="sub">${esc(sub(p))}</span>` : ""}</th><td class="num rate">${esc(p.rate)}${p.from ? "*" : ""}</td><td class="num m-hide">${eur0(c.monthly)}</td><td class="num">${eur0(c.totalInterest)}</td><td class="num">${p === avg ? "" : p.cu ? visit(p) : go(p)}</td></tr>`;
  };
  const capRow = (() => { const c = cost(CU_CAP); return `    <tr><th scope="row">Legal maximum<span class="sub">1% a month, any credit union</span></th><td class="num rate">${CU_CAP}%</td><td class="num m-hide">${eur0(c.monthly)}</td><td class="num">${eur0(c.totalInterest)}</td><td class="num"></td></tr>`; })();
  const bankRow = (() => { const c = cost(rateNum(L.best.rate), L.best); return `    <tr><th scope="row">${esc(L.best.lenderName)}<span class="sub">Cheapest bank loan, for comparison</span></th><td class="num rate">${esc(L.best.rate)}</td><td class="num m-hide">${eur0(c.monthly)}</td><td class="num">${eur0(c.totalInterest)}</td><td class="num">${go(L.best)}</td></tr>`; })();
  const CU_HEAD = [["Credit union"], ["APR", "num"], ["Monthly on €10k / 5 yrs", "num m-hide"], ["Interest on €10k / 5 yrs", "num"], ["", "num"]];
  const b = cost(rateNum(bestCu.rate), bestCu), a = avg && cost(rateNum(avg.rate), avg), cap = cost(CU_CAP);
  const body = `
  <div class="pick">
    <div class="pick-label">Lowest standard credit union rate we've found</div>
    <div class="pick-name">${esc(cuName(bestCu))}, ${esc(bestCu.rate)} APR</div>
    <p>${eur0(b.totalInterest)} interest on €10,000 over five years. Open to members in ${esc(bestCu.area)}.${a ? ` The average ILCU credit union charges ${esc(avg.rate)} (${eur0(a.totalInterest)}).` : ""} You can only borrow from a credit union you can join, so your own credit union's rate is the one that counts.</p>
  </div>

  <h2>Credit union loan rates in Ireland</h2>
  <p>Each credit union sets its own rates, and credit unions aren't on the CCPC's comparison tool. These are the personal loan rates ${named.length} credit unions publish on their own websites, checked on ${longDate(cuChecked)}, with the national average and the legal ceiling. Each is costed on €10,000 over five years; * marks the lowest rate in a range. Check who each one is open to before you compare.</p>
  ${table(CU_HEAD, [...named.map((p, i) => cuRow(p, i)), avg && cuRow(avg, named.length ? -1 : 0), capRow, bankRow].filter(Boolean))}
  <p>${banksBelow.length ? `${banksBelow.length === 1 ? "One bank loan we list is" : `${banksBelow.length} bank and fintech loans we list are`} cheaper than ${esc(bestCu.name)}'s ${esc(bestCu.rate)}, the lowest standard credit union rate here, so compare before you borrow: see <a href="/guides/credit-union-vs-bank-loan-ireland.html">credit union vs bank loans</a> or the <a href="/loans.html">full loan table</a>.` : `See how these compare with every bank loan in the <a href="/loans.html">full loan table</a>.`}</p>

  <h2>Who can get a credit union loan?</h2>
  <p>Only members. Every Irish credit union has a <strong>common bond</strong>, usually where you live or work, sometimes an employer or profession, and you can only join one whose bond you share. Most then expect you to save with them, often for a few months, before they'll lend, and some link how much you can borrow to your savings. If you need the money this week, a bank or fintech will usually be faster.</p>

  <h2>What's different about borrowing from a credit union</h2>
  <ul>
    <li><strong>A legal rate cap.</strong> A credit union can't charge more than 1% a month on the reducing balance, which is ${CU_CAP}% APR. Banks and fintechs have no cap${bankMax > CU_CAP ? `: ${bankMaxP ? `${esc(bankMaxP.lenderName)}'s rates go up to ${pct(bankMax)} APR` : `rates on loans we list go up to ${pct(bankMax)} APR`}, depending on your credit record` : ""}.</li>
    <li><strong>Interest on the reducing balance, and no penalty for paying early.</strong> Pay a lump sum off and you stop paying interest on it straight away.</li>
    <li><strong>Loan protection insurance.</strong> Most credit unions include insurance that clears the loan if you die, at no direct cost to you. Ask yours whether it applies and up to what age.</li>
    <li><strong>Your savings can count.</strong> Some credit unions lend against your shares at a lower rate, or let you borrow a multiple of what you've saved.</li>
  </ul>

  <h2>How to apply</h2>
  <ol>
    <li>Find a credit union whose common bond you fall under, on <a href="https://www.creditunion.ie/find-a-credit-union/" target="_blank" rel="noopener noreferrer">creditunion.ie</a>.</li>
    <li>Join: bring photo ID and proof of address, and open a share (savings) account.</li>
    <li>Ask for the APR and total cost of credit on the amount and term you need, and compare it with the banks.</li>
    <li>Apply with recent payslips and bank statements. Many credit unions now take applications online or in their app.</li>
  </ol>
  <p>Try other amounts and terms in our <a href="/calculator/">loan calculator</a>.</p>`;
  return articlePage({
    path: "loans-for/credit-union-loans-ireland.html",
    title: `Credit Union Loans Ireland ${year}: Rates, Rules and How to Apply`,
    h1: "Credit union loans in Ireland",
    description: `Personal loan rates from ${named.length} Irish credit unions, from ${named[0].rate} to ${named[named.length - 1].rate} APR, against the ${avg ? `${avg.rate} ILCU average and the ` : ""}${CU_CAP}% legal cap, plus who can join and how to apply.`,
    eyebrow: "Credit union loans",
    sub: `Personal loan rates from ${named.length} credit unions' own websites, the ILCU average and the legal cap, costed on €10,000 over five years, plus the membership rules and how to apply. Credit union rates checked ${longDate(cuChecked)}.`,
    body,
    faqs: [
      { q: "What is the interest rate on a credit union loan in Ireland?", a: `It depends on the credit union: each sets its own. Of the ${named.length} credit unions whose rates we list, standard personal loans run from ${named[0].rate} APR${named[0].from ? " (a from rate)" : ""} at ${named[0].name} to ${named[named.length - 1].rate} at ${named[named.length - 1].name}${avg ? `, and the ILCU average is ${avg.rate} APR` : ""}. By law no credit union can charge more than ${CU_CAP}% APR (1% a month). Checked ${longDate(cuChecked)}.` },
      { q: "Do I need to be a member to get a credit union loan?", a: "Yes. You must join a credit union whose common bond you share, usually where you live or work, and most want you to save with them for a while before they'll lend." },
      { q: "Can I repay a credit union loan early?", a: "Yes. Interest is charged on the reducing balance and credit unions don't charge a penalty for paying early, so any extra you pay cuts the interest straight away." },
      { q: "Is a credit union loan cheaper than a bank loan?", a: `Not always. ${banksBelow.length ? `${banksBelow.length === 1 ? "One bank loan we list beats" : `${banksBelow.length} bank and fintech loans we list beat`} the lowest standard credit union rate we've found (${bestCu.name}, ${bestCu.rate}). ` : ""}The cheapest standard bank loan is ${label(L.best)} at ${L.best.rate} APR. Ask your credit union for a quote and compare the total cost of credit.` },
    ],
    crumbs, related: [{ href: "/guides/credit-union-vs-bank-loan-ireland.html", label: "Credit union vs bank loans: which is cheaper?" }, ...related], dateIso: checked,
  });
}

// ── Write ──────────────────────────────────────────────────────────────────
mkdirSync(new URL("loans-for/", root), { recursive: true });
const pages = [carPage(), homePage(), cuPage()].filter(Boolean);
let stale = 0;
for (const { path, html } of pages) {
  const file = new URL(path, root);
  if ((existsSync(file) ? readFileSync(file, "utf8") : "") !== html) {
    stale++;
    if (check) console.log(`purpose page out of date: ${path}`);
    else writeFileSync(file, html);
  }
}
console.log(`purpose pages: ${stale} of ${pages.length} ${check ? "out of date" : "updated"}.`);
if (check && stale) process.exit(1);
