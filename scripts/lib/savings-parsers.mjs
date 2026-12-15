// scripts/lib/savings-parsers.mjs
// Per-provider AER parsers and helpers for scripts/check-savings-pages.mjs.
// Kept apart from the script so the parsers can be tested against saved HTML
// fixtures (scripts/lib/fixtures/savings/) with no network access.
//
// Same rules as the loan/card parsers in check-rates.mjs: deterministic, no
// LLM, and conservative. Every parser anchors on the exact wording or data
// structure a provider uses for the product's AER, and returns a rate string
// ("3.11") or null. null means PARSE_FAILED and prompts a manual check; it is
// never replaced by a guess, because a wrong-but-plausible rate is worse than
// an honest failure.

// ── CSV (no deps; quoted fields with embedded commas) ───────────────────
export function splitCsvLine(line) {
  const cells = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') inQuotes = false;
      else cur += c;
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      cells.push(cur);
      cur = "";
    } else {
      cur += c;
    }
  }
  cells.push(cur);
  return cells;
}

export function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  const header = splitCsvLine(lines[0]);
  return lines.slice(1).filter(Boolean).map((line) => {
    const cells = splitCsvLine(line);
    const row = {};
    header.forEach((h, i) => (row[h] = (cells[i] ?? "").trim()));
    return row;
  });
}

export function ratesEqual(a, b) {
  if (a === null || a === undefined || b === null || b === undefined) return false;
  return Math.abs(parseFloat(a) - parseFloat(b)) < 0.005;
}

// ── text helpers ────────────────────────────────────────────────────────
// Visible page text: scripts and styles dropped (their JSON is full of stray
// percentages), the entities these pages use decoded, whitespace collapsed.
export function pageText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&#8211;|&ndash;/g, "–")
    .replace(/&euro;|&#8364;/g, "€")
    .replace(/&#0?37;/g, "%")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

export const RATE = String.raw`(\d{1,2}(?:\.\d{1,2})?)\s*%`;
const AMOUNT = String.raw`(?:No minimum|No maximum|€[\d,]+)`;

// The rate captured by `pattern` (one capture group) in the page text. Every
// match must agree: a page quoting two different figures in that wording is
// ambiguous and returns null.
export function rateAfter(html, pattern) {
  const found = [...pageText(html).matchAll(new RegExp(pattern, "gi"))].map((m) => m[1]);
  if (found.length === 0 || found.some((r) => !ratesEqual(r, found[0]))) return null;
  return String(Number(found[0]));
}

// ── bot protection ──────────────────────────────────────────────────────
// A blocked request is reported, never worked around. Akamai answers 403
// "Access Denied" (AIB, PTSB, EBS), Cloudflare a 403 challenge page
// (Trading212, Revolut), and Radware a 200 "loader" page (statesavings.ie),
// so the body is checked as well as the status. None of those are in
// savings-sources.csv (check-savings-ccpc.mjs covers the banks via CCPC), but
// any provider page can start challenging, and a challenge page must show up
// as UNREACHABLE, not as a parse failure or a stray figure.
export function detectBotProtection(status, html) {
  const head = String(html ?? ""); // challenge markers can sit at the end of a 1 MB+ page
  if (/<title>\s*Radware Page/i.test(head) || /radware/i.test(head) && /captcha|loader page/i.test(head)) return "Radware bot challenge";
  if (/challenge-platform|cf-chl|<title>\s*Just a moment/i.test(head)) return "Cloudflare bot challenge";
  if (/<title>\s*Access Denied/i.test(head) && /edgesuite|Reference\s*#/i.test(head)) return "Akamai Access Denied";
  return null;
}

// ── Raisin ──────────────────────────────────────────────────────────────
// raisin.com is a Next.js site: the offers listed on a page are embedded in
// its __NEXT_DATA__ JSON, each with productType ("TERM", "OVERNIGHT"),
// termNormalized.months and interestRates.interestRateEffective (the AER).
export function raisinOffers(html) {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return [];
  let data;
  try { data = JSON.parse(m[1]); } catch { return []; }
  const out = [];
  const seen = new Set();
  (function walk(o) {
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (!o || typeof o !== "object") return;
    const aer = o.interestRates?.interestRateEffective;
    if (o.productType && aer !== undefined && /^\d+(\.\d+)?$/.test(String(aer))) {
      const key = o.id ?? JSON.stringify([o.productType, o.termNormalized, aer]);
      if (!seen.has(key)) {
        seen.add(key);
        out.push({ id: o.id, productType: o.productType, months: o.termNormalized?.months ?? null, aer: String(Number(aer)) });
      }
    }
    for (const k of Object.keys(o)) walk(o[k]);
  })(data);
  return out;
}

// Best (highest) AER among the embedded offers matching the filter.
function bestOffer(html, filter) {
  const rates = raisinOffers(html).filter(filter).map((o) => Number(o.aer));
  return rates.length ? String(Math.max(...rates)) : null;
}

// ── per-provider parsers ────────────────────────────────────────────────
// Keyed by savings-sources.csv's `provider` column, each branching on the
// savings.json id, so a page redesign breaks only that provider's function.
export const PARSERS = {
  // Headline: "Savings account: earn up to 3.11%* variable interest". The base
  // rate (1.61%) is quoted separately; data/savings.json lists the bonus rate.
  "Bunq": (html) => rateAfter(html, String.raw`earn up to ` + RATE + String.raw`\*? variable interest`),

  // "Earn 2.1% AER*" in the title and "Earn 2.1% Interest" in the hero; the
  // page also quotes the 0.14% "Irish Market Average", which this skips.
  "MoCo": (html) => rateAfter(html, String.raw`Earn ` + RATE + String.raw`\*? (?:AER|Interest)`),

  // The footnote lists every plan's rate: "0.30% p.a. for Standard and Smart,
  // 0.50% p.a. for N26 Go, and 1.50% p.a. for Metal". savings.json lists the
  // Standard rate (the headline 1.5% is Metal only).
  "N26": (html) => rateAfter(html, RATE + String.raw` p\.a\. for Standard and Smart`),

  "Raisin": (html, row) => {
    // "Raisin Starter Account - 3.21% AER for new customers" (and the same in
    // the menu). The embedded offers also carry it as the one 3-month OVERNIGHT
    // product; both must agree when both are present.
    if (row.savings_id === "raisin-starter") {
      const text = rateAfter(html, String.raw`Raisin Starter Account (?:- )?` + RATE + String.raw` AER`);
      const data = bestOffer(html, (o) => o.productType === "OVERNIGHT" && o.months === 3);
      if (text && data && !ratesEqual(text, data)) return null;
      return text ?? data;
    }
    // savings.json lists the best 1-year fixed rate on the marketplace: the
    // highest AER among the embedded 12-month TERM offers, which the page
    // states as "3.70% AER on 1-year deposit accounts".
    if (row.savings_id === "raisin-fixed-1yr") {
      const data = bestOffer(html, (o) => o.productType === "TERM" && o.months === 12);
      const text = rateAfter(html, RATE + String.raw` AER on 1-year deposit accounts`);
      if (text && data && !ratesEqual(text, data)) return null;
      return data ?? text;
    }
    return null;
  },

  // The interest-rates page has one table per account; flattened, each row
  // reads "<detail> <minimum balance> <maximum balance> <AER> fixed|variable".
  "Bank of Ireland": (html, row) => {
    switch (row.savings_id) {
      case "boi-super-saver":
        return rateAfter(html, String.raw`For the first 12 months ${AMOUNT} ${AMOUNT} ` + RATE + String.raw` fixed`);
      case "boi-advantage-fixed-term":
        return rateAfter(html, String.raw`(?<!\d)12 months \(up to 25% access\) ${AMOUNT} ${AMOUNT} ` + RATE + String.raw` fixed`);
      case "boi-31-day-notice":
        return rateAfter(html, String.raw`31 days ${AMOUNT} ${AMOUNT} ` + RATE + String.raw` variable`);
      default:
        return null;
    }
  },
};

export function getParser(provider) {
  return PARSERS[provider] ?? null;
}

// ── savings.html ────────────────────────────────────────────────────────
// savings.html is hand-maintained. Each table row links to /go/<savings id>
// and shows its AER in a `<span class="apr …">3.11%</span>` cell ("—" where
// there is no AER, e.g. Prize Bonds). Returns id → AER string or null.
export function pageAers(html) {
  const out = new Map();
  for (const tr of html.split(/<tr[\s>]/).slice(1)) {
    const id = tr.match(/href="\/go\/([a-z0-9-]+)"/)?.[1];
    if (!id) continue;
    const aer = tr.match(/<span class="apr[^"]*">\s*(\d{1,2}(?:\.\d{1,2})?)\s*%/)?.[1];
    out.set(id, aer === undefined ? null : String(Number(aer)));
  }
  return out;
}
