// scripts/build-rate-email.mjs
// Writes the fortnightly BorrowClever rate-check email, ready to paste into
// Brevo, from the same facts as the site's "Our analysis" sections
// (scripts/lib/rate-facts.mjs). Every number comes from products.json,
// data/*.json and rates/rate-history.json, so the email can't disagree with
// the site. Read it before sending: the wording is fixed, the facts are not.
//
// Output (git-ignored, never published by GitHub Pages):
//   newsletter-drafts/rate-check-YYYY-MM-DD.html  → Brevo: new campaign →
//       "Paste your code" editor. Includes Brevo's {{ unsubscribe }} tag.
//   newsletter-drafts/rate-check-YYYY-MM-DD.txt   → subject, preview text and
//       the plain-text version.
//
// Run:  node scripts/build-rate-email.mjs [--first] [--date YYYY-MM-DD]
//   --first  include the one-off "this is the first rate check" welcome line
//   --date   the send date (default: today), used for the file name and the
//            "next check" line

import { mkdirSync, writeFileSync } from "node:fs";
import {
  loadData, loanFacts, cardFacts, savingsFacts, rateMoves, nextCheckDate,
  eur0, pct, longDate, label,
} from "./lib/rate-facts.mjs";

const SITE = "https://borrowclever.ie";
const args = process.argv.slice(2);
const first = args.includes("--first");
const dateArg = args[args.indexOf("--date") + 1];
const today = args.includes("--date") && /^\d{4}-\d{2}-\d{2}$/.test(dateArg || "") ? dateArg : new Date().toISOString().slice(0, 10);

const data = loadData();
const loans = loanFacts(data);
const cards = cardFacts(data);
const savings = savingsFacts(data);
const dayMonth = (iso) => longDate(iso).replace(/ \d{4}$/, "");
const moveText = (m) => `${m.name} ${m.to < m.from ? "fell" : "rose"} from ${pct(m.from)} to ${pct(m.to)}`;

// ── Headline ────────────────────────────────────────────────────────────────
const loanMoves = loans.changes?.moves || [];
const cardMoves = cards.changes?.moves || [];
let subject;
if (loanMoves.length || cardMoves.length) {
  const n = loanMoves.length + cardMoves.length;
  subject = `${n === 1 ? "One rate moved" : `${n} rates moved`} this fortnight. Here's what it means in euro`;
} else if (loans.changes?.lastMove) {
  subject = `No loan rate has moved since ${dayMonth(loans.changes.lastMove.date)}. Here's what it costs to pick the wrong one`;
} else {
  subject = "This fortnight's Irish loan, card and savings rates, in euro";
}
const preview = `What €10,000 costs at each lender${cards.low ? `, the ${pct(cards.low.apr)} card` : ""}, and where savings actually earn something.`;

// ── Body, as paragraphs in a tiny markdown: **bold**, [text](url), "- " bullets ──
const blocks = [];
const h = (text) => blocks.push({ h: text });
const p = (text) => text && blocks.push({ p: text });
const ul = (items) => items.filter(Boolean).length && blocks.push({ ul: items.filter(Boolean) });
const link = (text, path) => blocks.push({ link: { text, url: SITE + path } });

p("Hi,");
p(first
  ? "This is the first BorrowClever rate check. After each fortnightly check of every Irish personal loan, credit card and savings rate, you'll get a short email: what moved, and what it means in euro. No news roundups and no sponsored picks."
  : `Here's the BorrowClever rate check: every Irish personal loan, credit card and savings rate we track, checked again, and what it means in euro.`);

// Loans
if (loanMoves.length) {
  h(`Loans: ${loanMoves.length === 1 ? "one rate moved" : `${loanMoves.length} rates moved`} since ${dayMonth(loans.changes.prevDate)}`);
  ul(loanMoves.map((m) => moveText(m)));
} else if (loans.changes?.lastMove) {
  const last = loans.changes.lastMove;
  h(`Loans: nothing has moved since ${dayMonth(last.date)}`);
  const year = today.slice(0, 4);
  const earlier = rateMoves(data, "loan").filter((m) => m.date.startsWith(year) && m !== last && m.date !== last.date);
  const biggest = earlier.sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from))[0];
  p(`None of the ${loans.changes.tracked} personal loan rates we track has changed since the ${longDate(last.date)} check, when ${moveText(last)}.${biggest ? ` The biggest move this year was ${biggest.name}, from ${pct(biggest.from)} to ${pct(biggest.to)} APR in ${longDate(biggest.date).replace(/^\d+ /, "")}.` : ""}`);
}
if (loans.gap !== null) {
  p("Whatever the rates do, the choice matters. On €10,000 over five years:");
  ul([
    `**${label(loans.best)}, ${loans.best.rate} APR:** ${eur0(loans.best.costOfCredit.replace(/[€,]/g, ""))} in interest. This is the cheapest standard loan we list.`,
    `**${label(loans.worst)}, ${loans.worst.rate} APR:** ${eur0(loans.worst.costOfCredit.replace(/[€,]/g, ""))}. That's ${eur0(loans.gap)} more for the same loan.`,
    loans.green && `**${label(loans.green)}, ${loans.green.rate} APR:** ${eur0(loans.green.costOfCredit.replace(/[€,]/g, ""))}, if the money is for energy upgrades and you have an SEAI grant.`,
  ]);
}
if (loans.revolutRange) {
  const r = loans.revolutRange;
  p(`One catch: Revolut's ${pct(r.low)} is the bottom of a ${pct(r.low)}–${pct(r.high)} range set by your credit score. At the top of that range, the same loan costs about ${eur0(r.costAtHigh)}.`);
}
link("All loans, ranked by total cost", "/loans.html");

// Cards
h(cardMoves.length
  ? `Credit cards: ${cardMoves.length === 1 ? "one rate moved" : `${cardMoves.length} rates moved`}`
  : "Credit cards: the APR only matters if you carry a balance");
if (cardMoves.length) ul(cardMoves.map((m) => moveText(m)));
if (cards.low && cards.high && cards.low !== cards.high) {
  p(`If you clear your card in full every month, ignore the APR. If you don't, keeping €2,000 on a card for a year costs about **${eur0(cards.interestLow)}** in interest on ${cards.low.lender} ${cards.low.product} (${pct(cards.low.apr)} APR, the lowest we list) against about **${eur0(cards.interestHigh)}** on a ${pct(cards.high.apr)} APR card, plus €30 stamp duty on either.${cards.count22 ? ` ${cards.count22} of the ${cards.count} cards we track charge 22% or more.` : ""}`);
}
link("All cards, ranked by APR", "/cards.html");

// Savings
h(`Savings: checked ${dayMonth(savings.checked)}`);
if (savings.ongoing && savings.lowest && savings.ongoing !== savings.lowest) {
  p(`€10,000 earns about **${eur0(savings.ongoing.aer * 100)} a year** at ${pct(savings.ongoing.aer)} in ${savings.ongoing.lender} ${savings.ongoing.product}, the best rate we list without an intro or bonus condition. In ${savings.lowest.lender} ${savings.lowest.product} at ${pct(savings.lowest.aer)}, it earns **${eur0(savings.lowest.aer * 100)}**. Both figures are before 33% DIRT.`);
}
if (savings.bond) {
  p(`If you can lock money away, the State's ${savings.bond.product} pays ${pct(savings.bond.aer)} tax-free. That matches about ${pct(savings.bondEquivalent)} from a taxed account.`);
}
link("All savings accounts", "/savings.html");

p(`Every past check is charted on the [rate tracker](${SITE}/rate-tracker/). The next check is due on ${longDate(nextCheckDate(today))}.`);
p(`Luke\nBorrowClever · [How we make money](${SITE}/how-we-make-money.html)`);

const footer = "General information, not financial advice. Always confirm rates with the lender before applying.";

// ── Render ──────────────────────────────────────────────────────────────────
const escHtml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const inlineHtml = (s) => escHtml(s)
  .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
  .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" style="color:#1a6e42;">$1</a>')
  .replace(/\n/g, "<br>");
const inlineText = (s) => s.replace(/\*\*(.+?)\*\*/g, "$1").replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, "$1 ($2)");

const P = 'style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#1a202c;"';
const htmlBody = blocks.map((b) => {
  if (b.h) return `<h2 style="margin:26px 0 10px;font-size:18px;line-height:1.3;color:#0d1b2a;">${inlineHtml(b.h)}</h2>`;
  if (b.p) return `<p ${P}>${inlineHtml(b.p)}</p>`;
  if (b.ul) return `<ul style="margin:0 0 14px;padding-left:20px;">${b.ul.map((i) => `<li style="margin:0 0 6px;font-size:15px;line-height:1.6;color:#1a202c;">${inlineHtml(i)}</li>`).join("")}</ul>`;
  if (b.link) return `<p ${P}><a href="${b.link.url}" style="color:#1a6e42;font-weight:bold;">→ ${escHtml(b.link.text)}</a></p>`;
}).join("\n");

const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f5f7;">
<span style="display:none;max-height:0;overflow:hidden;">${escHtml(preview)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:10px;font-family:Arial,Helvetica,sans-serif;">
<tr><td style="padding:22px 28px;border-bottom:1px solid #eef0f3;font-size:20px;font-weight:bold;color:#0d1b2a;">Borrow<span style="color:#1a6e42;">Clever</span> <span style="font-size:13px;font-weight:normal;color:#718096;">rate check · ${escHtml(longDate(today))}</span></td></tr>
<tr><td style="padding:22px 28px 8px;">
${htmlBody}
</td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid #eef0f3;font-size:12px;line-height:1.5;color:#718096;">${escHtml(footer)}<br><a href="{{ unsubscribe }}" style="color:#718096;">Unsubscribe</a></td></tr>
</table></td></tr></table>
</body></html>
`;

const text = [
  `Subject: ${subject}\nPreview: ${preview}`,
  "--",
  ...blocks.map((b) => {
    if (b.h) return `${b.h.toUpperCase()}`;
    if (b.p) return inlineText(b.p);
    if (b.ul) return b.ul.map((i) => `- ${inlineText(i)}`).join("\n");
    if (b.link) return `→ ${b.link.text}: ${b.link.url}`;
  }),
  "--",
  `${footer}\nUnsubscribe: {{ unsubscribe }}`,
].join("\n\n");

const dir = new URL("../newsletter-drafts/", import.meta.url);
mkdirSync(dir, { recursive: true });
writeFileSync(new URL(`rate-check-${today}.html`, dir), html);
writeFileSync(new URL(`rate-check-${today}.txt`, dir), text + "\n");
console.log(`rate-check email: newsletter-drafts/rate-check-${today}.{html,txt}`);
console.log(`subject: ${subject}`);
