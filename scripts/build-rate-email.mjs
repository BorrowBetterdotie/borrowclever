// scripts/build-rate-email.mjs
// Writes the fortnightly newsletter: which rates changed between the last two
// merged rate checks, then what today's rates mean in euro. Changes come from
// scripts/lib/rate-changes.mjs; the rest from the same facts as the site's
// "Our analysis" sections (scripts/lib/rate-facts.mjs), so the email can't
// disagree with the site.
//
// .github/workflows/newsletter.yml runs this when a rate-check PR is merged,
// then scripts/send-rate-email.mjs puts it in Brevo as a draft.
//
// Output (git-ignored, never published by GitHub Pages), named by check date:
//   newsletter-drafts/rate-check-YYYY-MM-DD.html  the email, with Brevo's
//       {{ unsubscribe }} tag
//   newsletter-drafts/rate-check-YYYY-MM-DD.txt   the same as plain text
//   newsletter-drafts/rate-check-YYYY-MM-DD.json  subject, preview, change count
//
// Run:  node scripts/build-rate-email.mjs [--first] [--back N]
//   --first  include the one-off "this is the first rate check" welcome line
//   --back   rebuild the change list of an older check (1 = the one before the
//            latest). For testing: the other figures are always today's.
//
// Needs full git history. Our own corrections go in data/newsletter-corrections.json.

import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  loadData, loanFacts, cardFacts, savingsFacts, nextCheckDate,
  eur0, pct, longDate, label,
} from "./lib/rate-facts.mjs";
import { mergedChecks, dataAt, diffRates } from "./lib/rate-changes.mjs";

const SITE = "https://borrowclever.ie";
const args = process.argv.slice(2);
const first = args.includes("--first");
const back = args.includes("--back") ? Number(args[args.indexOf("--back") + 1]) : 0;
if (!Number.isInteger(back) || back < 0) throw new Error("--back takes a whole number");

const repo = fileURLToPath(new URL("../", import.meta.url));
const [check, prevCheck] = mergedChecks(repo, back + 2).slice(back);
if (!check || !prevCheck) throw new Error("need two merged rate checks in the git history (fetch-depth: 0)");
const today = check.date;
const { corrections } = JSON.parse(readFileSync(new URL("../data/newsletter-corrections.json", import.meta.url), "utf8"));
const changes = diffRates(dataAt(repo, prevCheck.sha), dataAt(repo, check.sha), { date: check.date, corrections });
const changeCount = changes.moves.length + changes.corrected.length + changes.added.length + changes.removed.length;

const data = loadData();
const loans = loanFacts(data);
const cards = cardFacts(data);
const savings = savingsFacts(data);
const dayMonth = (iso) => longDate(iso).replace(/ \d{4}$/, "");
const amount = (c, v) => (c.unit === "%" ? pct(v) : v ? `€${v.toFixed(2).replace(/\.00$/, "")}` : "nothing");
const impactText = ({ impact }) => {
  const e = impact && Math.round(Math.abs(impact.euro));
  if (!e) return "";
  const more = impact.euro > 0 ? "more" : "less";
  if (impact.basis === "savings") return ` That's €${e} a year ${more} on €10,000, before tax.`;
  if (impact.basis === "card") return ` That's €${e} a year ${more} in interest on a €2,000 balance.`;
  return ` That's €${e} ${more} in interest on €10,000 over five years.`;
};
const moveText = (c) => `**${c.name}:** ${c.measure} ${c.to < c.from ? "down" : "up"} from ${amount(c, c.from)} to ${amount(c, c.to)}.${impactText(c)}`;

// ── Headline ────────────────────────────────────────────────────────────────
const { moves } = changes;
let subject;
if (moves.length === 1) {
  const [m] = moves;
  subject = `${m.name}: ${m.measure} ${m.to < m.from ? "down" : "up"} to ${amount(m, m.to)}`;
} else if (moves.length) {
  subject = `${moves.length} Irish rates changed this fortnight`;
} else if (changeCount) {
  subject = "This fortnight's Irish rate check: no rates moved, but our list did";
} else {
  subject = "No rate changes this fortnight: review current Irish rates now";
}
const preview = !changeCount ? `We checked again and nothing has moved since ${dayMonth(prevCheck.date)}. Here are the rates to beat.` : `${moves.length ? `What moved since ${dayMonth(prevCheck.date)}, w` : "W"}hat €10,000 costs at each lender${cards.low ? `, the ${pct(cards.low.apr)} card` : ""}, and where savings actually earn something.`;

// ── Body, as paragraphs in a tiny markdown: **bold**, [text](url), "- " bullets ──
const blocks = [];
const h = (text) => blocks.push({ h: text });
const p = (text) => text && blocks.push({ p: text });
const ul = (items) => items.filter(Boolean).length && blocks.push({ ul: items.filter(Boolean) });
const link = (text, path) => blocks.push({ link: { text, url: SITE + path } });

p("Hi,");
p(first
  ? "This is the first BorrowClever rate check. After each fortnightly check of the Irish loan, credit card and savings rates we track, you'll get a short email: what changed, and what it means in euro. No news roundups and no sponsored picks."
  : !changeCount
  ? "We've rechecked the Irish loan, credit card and savings rates we track. There are no rate changes this fortnight, so here's where current rates stand, and what they mean in euro."
  : "Here's what changed in the Irish loan, credit card and savings rates we track, and what it means in euro.");

// What changed
h(!changeCount ? "No current rate changes: review current rates now" : moves.length ? `What changed since ${dayMonth(prevCheck.date)}` : `No rates moved since ${dayMonth(prevCheck.date)}`);
const KINDS = [["loan", "Personal loans"], ["creditUnion", "Credit union loans"], ["card", "Credit cards"], ["savings", "Savings"], ["account", "Current accounts"]];
for (const [kind, title] of KINDS) {
  const own = moves.filter((m) => m.kind === kind).sort((a, b) => Math.abs(b.impact?.euro ?? 0) - Math.abs(a.impact?.euro ?? 0));
  if (own.length) { p(`**${title}**`); ul(own.map(moveText)); }
}
if (changes.added.length) {
  p("**Added to our comparison**");
  ul(changes.added.map((a) => `${a.name}: ${amount(a, a.value)} ${a.measure}`));
}
if (changes.removed.length) {
  p("**No longer listed**");
  ul(changes.removed.map((a) => a.name));
}
if (changes.corrected.length) {
  p("**We corrected**");
  p("These were errors on our side, not rate changes by the lender:");
  ul(changes.corrected.map((c) => `${c.name}: we showed ${amount(c, c.from)} ${c.measure}, the right figure is ${amount(c, c.to)}.${c.note ? ` ${c.note}` : ""}`));
}
if (!changeCount) {
  p(`Nothing we track has moved since our ${dayMonth(prevCheck.date)} check. If you've been meaning to compare, these rates are current:`);
  ul([
    `[Personal loans](${SITE}/loans.html)`,
    `[Credit cards](${SITE}/cards.html)`,
    `[Savings accounts](${SITE}/savings.html)`,
    `[Current accounts](${SITE}/current-accounts.html)`,
  ]);
}
link("Every past rate, on the rate tracker", "/rate-tracker/");

// Loans
h("Loans: what €10,000 costs now");
if (loans.gap !== null) {
  p("Over five years:");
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
h("Credit cards: the APR only matters if you carry a balance");
if (cards.low && cards.high && cards.low !== cards.high) {
  p(`If you clear your card in full every month, ignore the APR. If you don't, keeping €2,000 on a card for a year costs about **${eur0(cards.interestLow)}** in interest on ${cards.low.lender} ${cards.low.product} (${pct(cards.low.apr)} APR, the lowest we list) against about **${eur0(cards.interestHigh)}** on ${cards.high.lender} ${cards.high.product}, the dearest. The €30 a year stamp duty is extra${cards.dutyNote ? `, though ${cards.dutyNote}` : ""}.${cards.count22 ? ` ${cards.count22} of the ${cards.count} cards we track charge 22% or more.` : ""}`);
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

p(`The next check is due on ${longDate(nextCheckDate(today))}.`);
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
writeFileSync(new URL(`rate-check-${today}.json`, dir), JSON.stringify({ date: today, since: prevCheck.date, subject, preview, changes: changeCount }, null, 2) + "\n");
console.log(`rate-check email: newsletter-drafts/rate-check-${today}.{html,txt,json}, ${changeCount} change(s) since ${prevCheck.date}`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `date=${today}\n`);
console.log(`subject: ${subject}`);
