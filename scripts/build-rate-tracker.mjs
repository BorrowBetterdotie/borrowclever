// scripts/build-rate-tracker.mjs
// Generates the public /rate-tracker/ page from rates/rate-history.json.
//
// Everything on the page is derived from data at build time — the summary
// sentences, the SVG charts, and the per-snapshot tables. Nothing is hardcoded,
// so the page stays current as the fortnightly workflow appends snapshots.
// Charts are hand-rolled SVG (no CDN dependency, crawlable, fast); each chart
// is paired with a plain table of the same data for accessibility and search.
//
// Run:  node scripts/build-rate-tracker.mjs   (part of npm run build; the
// fortnightly workflow runs it after append-rate-history.mjs)

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { navLinks, mobileNavLinks, socialImageMeta, analyticsBeacon } from "./lib/site-chrome.mjs";

const BASE = "https://borrowclever.ie";
const history = JSON.parse(readFileSync(new URL("../rates/rate-history.json", import.meta.url), "utf8"));
const products = JSON.parse(readFileSync(new URL("../products.json", import.meta.url), "utf8"));

const snapshots = [...history.snapshots].sort((a, b) => a.date.localeCompare(b.date));
if (snapshots.length === 0) throw new Error("rate-history.json has no snapshots");
const firstDate = snapshots[0].date;
const lastDate = snapshots.at(-1).date;
const DATA_FILE = "irish-rate-history"; // rate-tracker/<this>.csv and .json, CC BY 4.0

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtRate = (v) => `${v.toFixed(2)}%`;
// "2026-06-28" -> "28 Jun" (axis) / "28 June 2026" (prose)
const fmtShort = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IE", { day: "numeric", month: "short", timeZone: "UTC" });
};
const fmtLong = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
};

// ── group products into chart categories ────────────────────────────────
const bySlug = new Map(products.map((p) => [p.slug, p]));
const label = (p) => {
  let s = p.name || "";
  if (p.lenderName && s.startsWith(p.lenderName)) s = s.slice(p.lenderName.length).trim();
  return `${p.lenderName} · ${s || p.product}`;
};

const isCU = (p) => p.lender === "cu" || p.lender === "firstchoice";
const isGreen = (p) => /sbci|green/.test(p.product || "");
const loans = products.filter((p) => p.category === "loan");
const cards = products.filter((p) => p.category === "card");

const GROUPS = [
  {
    id: "standard-loans",
    heading: "Standard personal loans",
    intro: "Bank and fintech personal loans with no green or membership conditions — the products most borrowers compare first.",
    slugs: loans.filter((p) => !isCU(p) && !isGreen(p)).map((p) => p.slug),
  },
  {
    id: "green-loans",
    heading: "Green & SBCI energy loans",
    intro: "SEAI-conditional SBCI energy upgrade loans and green personal loans. Cheaper than any standard product, but only for qualifying energy works.",
    slugs: loans.filter((p) => isGreen(p)).map((p) => p.slug),
  },
  {
    id: "credit-union-loans",
    heading: "Credit union rates",
    intro: "The cheapest confirmed credit union band rate we track, alongside the ILCU national average for affiliated credit unions.",
    slugs: loans.filter((p) => isCU(p)).map((p) => p.slug),
  },
];

// ── series extraction ───────────────────────────────────────────────────
function seriesFor(slugs) {
  return slugs
    .map((slug) => {
      const p = bySlug.get(slug);
      const points = snapshots
        .filter((s) => s.rates[slug] !== undefined)
        .map((s) => ({ date: s.date, value: s.rates[slug] }));
      return p && points.length ? { slug, label: label(p), lenderName: p.lenderName, points } : null;
    })
    .filter(Boolean);
}

function niceStep(raw) {
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const m of [1, 2, 2.5, 5, 10]) if (raw <= m * mag) return m * mag;
  return 10 * mag;
}

// ── chart card ──────────────────────────────────────────────────────────
// Each chart is a static SVG generated here (crawlable, readable without JS)
// plus a small inline script (CHART_SCRIPT) that adds a hover tooltip and
// click-to-isolate. Two SVGs are emitted per chart: a wide one with lender
// labels at the line ends, and a compact one for phones, where the labels
// are replaced by a tappable legend. CSS shows one or the other.
//
// Lenders whose rate moved get a colour and a change marker; flat lenders
// are drawn muted so the moves stand out.
const MOVED_COLORS = ["#22c55e", "#f59e0b", "#60a5fa", "#a78bfa", "#f472b6", "#38bdf8"];
const FLAT_COLOR = "#6b6b6b";
const fmtPp = (d) => `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(2)}pp`;
const n1 = (v) => Number(v.toFixed(1));

// Lender name alone, unless two products in the chart share a lender.
function shortLabels(series) {
  const count = new Map();
  for (const s of series) count.set(s.lenderName, (count.get(s.lenderName) || 0) + 1);
  return series.map((s) => {
    if (count.get(s.lenderName) === 1) return clip(s.lenderName, 30);
    // Disambiguate with the start of the product name: "SBCI Home Energy
    // Upgrade" -> "SBCI", "Green Car / Home Improvement" -> "Green Car".
    const rest = s.label.split(" · ").slice(1).join(" ").replace(/\s+Loan\b/gi, "").split("/")[0].trim();
    let tag = "";
    for (const w of rest.split(/\s+/)) {
      const next = tag ? `${tag} ${w}` : w;
      if (tag && (next.length > 16 || s.lenderName.length + 1 + next.length > 28)) break;
      tag = next;
    }
    return clip(tag ? `${s.lenderName} ${tag}` : s.lenderName, 30);
  });
}
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

function decorate(series) {
  const shorts = shortLabels(series);
  let mi = 0;
  return series.map((s, i) => {
    const first = s.points[0].value, last = s.points.at(-1).value;
    const moved = s.points.some((pt) => pt.value !== first);
    return {
      ...s,
      key: `s${i}`,
      short: shorts[i],
      first,
      last,
      moved,
      color: moved ? MOVED_COLORS[mi++ % MOVED_COLORS.length] : FLAT_COLOR,
      changes: s.points
        .slice(1)
        .map((pt, j) => ({ date: pt.date, from: s.points[j].value, to: pt.value }))
        .filter((c) => c.from !== c.to),
    };
  });
}

function chartSvg(series, headingId, { W, H, L, R, T, B, labels, variant }) {
  const PW = W - L - R;
  const dates = snapshots.map((s) => s.date);
  const t0 = Date.parse(dates[0]);
  const t1 = Date.parse(dates.at(-1));
  const x = (date) => (t1 === t0 ? L + PW / 2 : L + ((Date.parse(date) - t0) / (t1 - t0)) * PW);

  const values = series.flatMap((s) => s.points.map((pt) => pt.value));
  let lo = Math.min(...values), hi = Math.max(...values);
  const pad = Math.max((hi - lo) * 0.1, 0.2);
  lo = Math.max(0, lo - pad);
  hi = hi + pad;
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);

  const step = niceStep((hi - lo) / 5);
  let grid = "";
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) {
    const gy = n1(y(v));
    grid += `<line x1="${L}" y1="${gy}" x2="${L + PW}" y2="${gy}"/><text x="${L - 8}" y="${n1(gy + 4)}" text-anchor="end" class="rt-tick">${Number(v.toFixed(2))}%</text>`;
  }

  // x labels: keep first and last, drop any that would collide.
  const minGap = variant === "narrow" ? 64 : 52;
  // The first label is left-aligned and the last right-aligned, so their
  // neighbours need extra clearance.
  const edgeGap = minGap * 1.5;
  const keep = [0];
  for (let i = 1; i < dates.length - 1; i++) {
    const need = keep.length === 1 ? edgeGap : minGap;
    if (x(dates[i]) - x(dates[keep.at(-1)]) >= need) keep.push(i);
  }
  if (dates.length > 1) {
    while (keep.length > 1 && x(dates.at(-1)) - x(dates[keep.at(-1)]) < edgeGap) keep.pop();
    keep.push(dates.length - 1);
  }
  const xLabels = keep
    .map((i) => {
      const anchor = i === 0 ? "start" : i === dates.length - 1 ? "end" : "middle";
      return `<text x="${n1(x(dates[i]))}" y="${H - 10}" text-anchor="${anchor}" class="rt-tick">${fmtShort(dates[i])}</text>`;
    })
    .join("");

  // End labels: spread apart so close rates stay legible.
  const GAP = 19;
  const lab = series.map((s) => ({ key: s.key, y: y(s.last) })).sort((a, b) => a.y - b.y);
  for (let k = 0; k < 80; k++)
    for (let i = 1; i < lab.length; i++) {
      const gap = lab[i].y - lab[i - 1].y;
      if (gap < GAP) {
        const push = (GAP - gap) / 2;
        lab[i].y += push;
        lab[i - 1].y -= push;
      }
    }
  const labelY = new Map(lab.map((l) => [l.key, l.y]));

  const ex = L + PW;
  const body = [...series]
    .sort((a, b) => a.moved - b.moved) // movers drawn on top
    .map((s) => {
      let d = `M${n1(x(s.points[0].date))},${n1(y(s.points[0].value))}`;
      for (let i = 1; i < s.points.length; i++) d += `H${n1(x(s.points[i].date))}V${n1(y(s.points[i].value))}`;
      const changes = s.changes
        .map((c) => {
          const cx = n1(x(c.date)), cy = n1(y(c.to)), up = c.to > c.from;
          return `<circle cx="${cx}" cy="${cy}" r="4.5" fill="${s.color}" class="rt-dot"/>` +
            `<text x="${n1(cx + 8)}" y="${n1(cy + (up ? -9 : 17))}" class="rt-chg ${up ? "up" : "down"}">${fmtPp(c.to - c.from)}</text>`;
        })
        .join("");
      const ey = n1(y(s.last));
      let label = "";
      if (labels) {
        const ly = n1(labelY.get(s.key));
        label =
          `<path class="rt-leader" d="M${ex + 6},${ey}C${ex + 18},${ey} ${ex + 14},${ly} ${ex + 26},${ly}"/>` +
          `<text class="rt-label" x="${ex + 30}" y="${n1(ly + 4.5)}" data-key="${s.key}" tabindex="0" role="button" aria-pressed="false">` +
          `<tspan class="rt-rate"${s.moved ? ` style="fill:${s.color}"` : ""}>${fmtRate(s.last)}</tspan> ${esc(s.short)}</text>`;
      }
      return `<g class="rt-series ${s.moved ? "moved" : "flat"}" data-key="${s.key}"><title>${esc(s.label)}: ${fmtRate(s.first)} → ${fmtRate(s.last)}</title>` +
        `<path class="rt-line" d="${d}" stroke="${s.color}"/>${changes}<circle cx="${ex}" cy="${ey}" r="3.5" fill="${s.color}" class="rt-dot"/>${label}</g>`;
    })
    .join("\n      ");

  const xs = dates.map((dt) => n1(x(dt)));
  return `<svg viewBox="0 0 ${W} ${H}" class="chart rt-svg rt-${variant}" role="img" aria-labelledby="${headingId}" data-xs="${xs.join(",")}" data-w="${W}">
      <g class="rt-grid">${grid}</g>${xLabels}
      ${body}
      <line class="rt-cross" x1="${L}" x2="${L}" visibility="hidden" y1="${T}" y2="${H - B}"/>
      <rect class="rt-hit" x="${L}" y="${T}" width="${PW}" height="${H - T - B}" fill="transparent"/>
    </svg>`;
}

function chartCard(rawSeries, headingId) {
  const series = decorate(rawSeries);
  const movers = series.filter((s) => s.moved).sort((a, b) => Math.abs(b.last - b.first) - Math.abs(a.last - a.first));
  const stat = movers.length
    ? `<strong>${movers.length} of ${series.length}</strong> rate${series.length === 1 ? "" : "s"} moved since ${fmtShort(firstDate)}`
    : `<strong>No changes</strong> since ${fmtShort(firstDate)}`;
  const pills = movers
    .map((s) => {
      const net = Math.round((s.last - s.first) * 100) / 100;
      const [cls, text] =
        net === 0 ? ["flat", `↕ ${esc(s.short)} back to ${fmtRate(s.last)}`]
        : net < 0 ? ["down", `↓ ${esc(s.short)} ${fmtPp(net)}`]
        : ["up", `↑ ${esc(s.short)} ${fmtPp(net)}`];
      return `<button type="button" class="rt-move ${cls}" data-key="${s.key}" aria-pressed="false">${text}</button>`;
    })
    .join("");
  const legendItems = [...series]
    .sort((a, b) => a.last - b.last)
    .map((s) => `<li><button type="button" data-key="${s.key}" aria-pressed="false"><span class="dot" style="background:${s.color}"></span>${esc(s.short)} <b>${fmtRate(s.last)}</b></button></li>`)
    .join("");
  const payload = {
    dates: snapshots.map((s) => fmtLong(s.date)),
    series: series.map((s) => {
      const byDate = new Map(s.points.map((pt) => [pt.date, pt.value]));
      return { key: s.key, name: s.short, color: s.color, values: snapshots.map((snap) => byDate.get(snap.date) ?? null) };
    }),
  };

  return `<figure class="rt-card" data-chart="${esc(JSON.stringify(payload))}">
    <div class="rt-head"><span class="rt-stat">${stat}</span>${pills}</div>
    <div class="rt-plot">
    ${chartSvg(series, headingId, { W: 760, H: 340, L: 44, R: 232, T: 18, B: 34, labels: true, variant: "wide" })}
    ${chartSvg(series, headingId, { W: 360, H: 260, L: 40, R: 14, T: 14, B: 30, labels: false, variant: "narrow" })}
    <div class="rt-tip" aria-hidden="true"></div>
    </div>
    <ul class="rt-legend">${legendItems}</ul>
    <figcaption class="rt-hint">Hover or tap for rates on each date · select a lender to highlight it</figcaption>
  </figure>`;
}

// Progressive enhancement: tooltip + isolate. The chart reads fine without it.
const CHART_SCRIPT = `
document.querySelectorAll('.rt-card').forEach(function (card) {
  var data = JSON.parse(card.dataset.chart), tip = card.querySelector('.rt-tip'), plot = card.querySelector('.rt-plot'), on = null;
  function isolate(key) {
    on = on === key ? null : key;
    card.classList.toggle('isolating', !!on);
    card.querySelectorAll('[data-key]').forEach(function (el) {
      var m = el.dataset.key === on;
      el.classList.toggle('on', m);
      if (el.hasAttribute('aria-pressed')) el.setAttribute('aria-pressed', m);
    });
  }
  card.addEventListener('click', function (e) {
    var t = e.target.closest('[data-key]');
    if (t && !t.classList.contains('rt-series')) isolate(t.dataset.key);
  });
  card.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && on) isolate(on);
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.rt-label')) { e.preventDefault(); isolate(e.target.dataset.key); }
  });
  card.querySelectorAll('.rt-svg').forEach(function (svg) {
    var xs = svg.dataset.xs.split(',').map(Number), w = +svg.dataset.w, cross = svg.querySelector('.rt-cross'), hit = svg.querySelector('.rt-hit');
    function show(evt) {
      var pt = svg.createSVGPoint(); pt.x = evt.clientX; pt.y = evt.clientY;
      var vx = pt.matrixTransform(svg.getScreenCTM().inverse()).x, i = 0;
      xs.forEach(function (px, j) { if (Math.abs(px - vx) < Math.abs(xs[i] - vx)) i = j; });
      cross.setAttribute('x1', xs[i]); cross.setAttribute('x2', xs[i]); cross.setAttribute('visibility', 'visible');
      var rows = data.series.filter(function (s) { return s.values[i] != null && (!on || s.key === on); })
        .sort(function (a, b) { return a.values[i] - b.values[i]; })
        .map(function (s) {
          var prev = i > 0 ? s.values[i - 1] : null, d = prev != null ? s.values[i] - prev : 0;
          var chg = Math.abs(d) > 1e-9 ? '<span class="chg ' + (d < 0 ? 'down' : 'up') + '">' + (d < 0 ? '↓' : '↑') + Math.abs(d).toFixed(2) + '</span>' : '';
          var row = document.createElement('div'); row.className = 'rt-tip-row';
          row.innerHTML = '<span class="dot"></span><span class="nm"></span>' + chg + '<b>' + s.values[i].toFixed(2) + '%</b>';
          row.querySelector('.dot').style.background = s.color;
          row.querySelector('.nm').textContent = s.name;
          return row.outerHTML;
        }).join('');
      tip.innerHTML = '<div class="rt-tip-date">' + data.dates[i] + '</div>' + rows;
      var box = plot.getBoundingClientRect(), sb = svg.getBoundingClientRect();
      var px = (sb.left - box.left) + xs[i] * sb.width / w, tw = tip.offsetWidth;
      tip.style.left = Math.max(4, px + 16 + tw > box.width ? px - tw - 16 : px + 16) + 'px';
      tip.classList.add('show');
    }
    function hide() { tip.classList.remove('show'); cross.setAttribute('visibility', 'hidden'); }
    hit.addEventListener('pointermove', show);
    hit.addEventListener('pointerdown', show);
    hit.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') hide(); });
    document.addEventListener('pointerdown', function (e) { if (!plot.contains(e.target)) hide(); });
  });
});
`;

// One accessible/crawlable table per group: products × snapshot dates.
function historyTable(series, caption) {
  const head = snapshots.map((s) => `<th scope="col">${fmtShort(s.date)} ${s.date.slice(0, 4)}</th>`).join("");
  const rows = series
    .map((s) => {
      const byDate = new Map(s.points.map((pt) => [pt.date, pt.value]));
      const cells = snapshots
        .map((snap) => {
          const v = byDate.get(snap.date);
          return `<td>${v === undefined ? "—" : fmtRate(v)}</td>`;
        })
        .join("");
      return `<tr><th scope="row">${esc(s.label)}</th>${cells}</tr>`;
    })
    .join("\n        ");
  return `<div class="table-wrap">
    <table class="rate-table">
      <caption class="vh">${esc(caption)}</caption>
      <thead><tr><th scope="col">Lender / product</th>${head}</tr></thead>
      <tbody>
        ${rows}
      </tbody>
    </table>
  </div>`;
}

// ── auto-generated plain-language summary ───────────────────────────────
function movementSummary(series) {
  const movers = [];
  let tracked = 0;
  for (const s of series) {
    tracked++;
    const first = s.points[0], last = s.points.at(-1);
    if (first.value !== last.value) {
      movers.push({
        label: s.label,
        from: first.value,
        to: last.value,
        since: first.date,
        dir: last.value < first.value ? "fallen" : "risen",
      });
    }
  }
  return { movers, tracked };
}

const loanSeries = seriesFor(loans.map((p) => p.slug));
const { movers, tracked } = movementSummary(loanSeries);
movers.sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from));

let summary;
if (movers.length === 0) {
  summary = `We have been tracking published loan rates since ${fmtLong(firstDate)}. As of ${fmtLong(lastDate)}, none of the ${tracked} loan rates we track has moved.`;
} else {
  const parts = movers
    .slice(0, 5)
    .map((m) => `${m.label} has ${m.dir} from ${fmtRate(m.from)} to ${fmtRate(m.to)}`);
  summary =
    `Since ${fmtLong(firstDate)}, ${movers.length} of the ${tracked} loan rates we track ${movers.length === 1 ? "has" : "have"} moved. ` +
    parts.join("; ") +
    `.${movers.length > 5 ? ` A further ${movers.length - 5} smaller move${movers.length - 5 === 1 ? "" : "s"} appear in the tables below.` : ""} Rates last verified ${fmtLong(lastDate)}.`;
}

// Card APRs get a history table (no chart — card APRs move rarely).
const cardSeries = seriesFor(cards.map((p) => p.slug));
const cardMoves = movementSummary(cardSeries).movers;
const cardSummary = cardMoves.length
  ? `Credit card APRs move less often, but they do move: ${cardMoves
      .map((m) => `${m.label} has ${m.dir} from ${fmtRate(m.from)} to ${fmtRate(m.to)}`)
      .join("; ")}.`
  : `Credit card representative APRs have been stable since ${fmtLong(firstDate)}.`;

// ── page sections ───────────────────────────────────────────────────────
const groupSections = GROUPS.map((g) => {
  const series = seriesFor(g.slugs);
  if (!series.length) return "";
  const headingId = `chart-${g.id}`;
  return `
  <h2 id="${headingId}">${esc(g.heading)}</h2>
  <p>${esc(g.intro)}</p>
  ${chartCard(series, headingId)}
  ${historyTable(series, `${g.heading} — published rate at each verification date`)}
`;
}).join("\n  <hr class=\"divider\">\n");

const description =
  "How Irish personal loan and credit union rates have moved over time — a fortnightly-updated tracker of published APRs from every major lender, with full rate history tables. No other Irish comparison site publishes this.";

const jsonld = [
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "BorrowClever",
    url: BASE,
    description: "Ireland's independent personal loan and credit card comparison service. Rates verified fortnightly from lender websites and CCPC.ie.",
  },
  {
    "@context": "https://schema.org",
    "@type": "WebPage",
    url: `${BASE}/rate-tracker/`,
    name: "Irish Loan Rate Tracker | BorrowClever",
    description,
    dateModified: lastDate,
    inLanguage: "en-IE",
    isPartOf: { "@type": "WebSite", url: BASE, name: "BorrowClever" },
  },
  {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${BASE}/` },
      { "@type": "ListItem", position: 2, name: "Rate Tracker", item: `${BASE}/rate-tracker/` },
    ],
  },
  {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: "Irish Personal Loan & Credit Card Rate History",
    description:
      "Fortnightly snapshots of published personal loan rates and credit card representative APRs from all major Irish lenders, recorded since June 2026.",
    url: `${BASE}/rate-tracker/`,
    temporalCoverage: `${firstDate}/${lastDate}`,
    dateModified: lastDate,
    creator: { "@type": "Organization", name: "BorrowClever", url: BASE },
    spatialCoverage: { "@type": "Place", name: "Ireland" },
    inLanguage: "en-IE",
    isAccessibleForFree: true,
    license: "https://creativecommons.org/licenses/by/4.0/",
    keywords: ["Ireland", "personal loan rates", "credit card APR", "interest rates", "consumer credit"],
    variableMeasured: ["Personal loan advertised rate (%)", "Credit card representative APR (%)"],
    distribution: [
      { "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: `${BASE}/rate-tracker/${DATA_FILE}.csv` },
      { "@type": "DataDownload", encodingFormat: "application/json", contentUrl: `${BASE}/rate-tracker/${DATA_FILE}.json` },
    ],
  },
];

// ── downloadable dataset (CC BY 4.0) ────────────────────────────────────
// One row per product per snapshot. Lender/product names come from
// products.json; a product since removed keeps its id with blank names.
const dataRows = snapshots.flatMap((snap) =>
  Object.entries(snap.rates).map(([slug, rate]) => {
    const p = bySlug.get(slug);
    return { date: snap.date, category: p?.category || (/-card-/.test(slug) ? "card" : "loan"), lender: p?.lenderName || "", product: p?.name || "", rate, id: slug };
  })
);
const csvCell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
writeFileSync(
  new URL(`../rate-tracker/${DATA_FILE}.csv`, import.meta.url),
  ["date,category,lender,product,rate_pct,id", ...dataRows.map((r) => [r.date, r.category, r.lender, r.product, r.rate, r.id].map(csvCell).join(","))].join("\n") + "\n"
);
writeFileSync(
  new URL(`../rate-tracker/${DATA_FILE}.json`, import.meta.url),
  JSON.stringify({ title: "Irish personal loan and credit card rate history", source: `${BASE}/rate-tracker/`, license: "CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/): credit BorrowClever and link to the source", notes: "Loans: lender's advertised rate for €10,000 over 5 years. Cards: representative APR. Recorded on each fortnightly check after human review.", from: firstDate, to: lastDate, rows: dataRows }, null, 2) + "\n"
);

// ── full page ───────────────────────────────────────────────────────────
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Irish Loan Rate Tracker — How Rates Have Moved | BorrowClever</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="index, follow">
<link rel="canonical" href="${BASE}/rate-tracker/">
<meta property="og:type" content="website">
<meta property="og:site_name" content="BorrowClever">
<meta property="og:url" content="${BASE}/rate-tracker/">
<meta property="og:title" content="Irish Loan Rate Tracker — How Rates Have Moved">
<meta property="og:description" content="${esc(description)}">
${socialImageMeta()}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Irish Loan Rate Tracker — How Rates Have Moved">
<meta name="twitter:description" content="${esc(description)}">
<script type="application/ld+json">
${JSON.stringify(jsonld, null, 2)}
</script>
<link rel="stylesheet" href="/site.css">
<link rel="preload" href="/fonts/plus-jakarta-sans-latin.woff2" as="font" type="font/woff2" crossorigin>
<style>
/* ── PAGE HEADER OVERRIDES (narrower layout) ── */
.page-header { padding: 4rem 6%; background: #0c0c0c; }
.page-header-inner { max-width: 860px; }
.page-header h1 { font-size: clamp(1.8rem, 3vw, 2.6rem); margin-bottom: 0.75rem; }
.page-header-sub { font-size: 0.95rem; color: rgba(255,255,255,0.6); line-height: 1.65; margin-bottom: 0; }
.eyebrow { display: inline-block; font-size: 0.72rem; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: #4ade80; margin-bottom: 1rem; }

/* ── CONTENT ── */
.content { max-width: 860px; margin: 0 auto; padding: 4rem 6%; }
.content h2 { font-size: 1.15rem; font-weight: 700; color: #f0f0f0; letter-spacing: -0.02em; margin-top: 2.5rem; margin-bottom: 0.75rem; }
.content h2:first-of-type { margin-top: 0; }
.content p { font-size: 0.92rem; color: #888; line-height: 1.75; margin-bottom: 1rem; }
.content p strong { color: #f0f0f0; }
.content a { color: #22c55e; }
.info-box { background: rgba(34,197,94,0.06); border: 1px solid rgba(34,197,94,0.2); border-radius: 12px; padding: 1.25rem 1.5rem; margin: 2rem 0; }
.info-box p { font-size: 0.88rem; color: #f0f0f0; margin: 0; font-weight: 500; }
.divider { border: none; border-top: 1px solid rgba(255,255,255,0.06); margin: 2rem 0; }
.summary-box { background: #141414; border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; padding: 1.25rem 1.5rem; margin: 0 0 2rem; }
.summary-box p { margin: 0; color: #ccc; font-size: 0.95rem; line-height: 1.7; }

/* ── CHART ── */
.rt-card { background: #141414; border: 1px solid rgba(255,255,255,0.08); border-radius: 14px; margin: 1.25rem 0 1.5rem; }
.rt-head { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; padding: 1rem 1.25rem 0; }
.rt-stat { font-size: 0.8rem; color: #888; margin-right: auto; }
.rt-stat strong { color: #f0f0f0; font-weight: 700; }
.rt-move { font: inherit; font-size: 0.75rem; font-weight: 600; border-radius: 999px; padding: 0.3rem 0.7rem; border: 1px solid; cursor: pointer; }
.rt-move.down { color: #4ade80; border-color: rgba(74,222,128,0.3); background: rgba(74,222,128,0.07); }
.rt-move.up { color: #f87171; border-color: rgba(248,113,113,0.3); background: rgba(248,113,113,0.07); }
.rt-move.flat { color: #bbb; border-color: rgba(255,255,255,0.15); background: rgba(255,255,255,0.04); }
.rt-plot { position: relative; padding: 0.25rem 0.5rem 0.5rem; }
.rt-svg { display: block; width: 100%; height: auto; overflow: visible; font-family: 'Plus Jakarta Sans', sans-serif; }
.rt-narrow { display: none; }
.rt-grid line { stroke: rgba(255,255,255,0.06); }
.rt-tick { font-size: 12px; fill: #5c5c5c; font-variant-numeric: tabular-nums; }
.rt-line { fill: none; stroke-width: 2; stroke-linejoin: round; transition: stroke-width .15s; }
.rt-series { transition: opacity .15s; }
.rt-series.flat .rt-line { stroke-width: 1.5; stroke: #3d3d3d; }
.rt-series.moved .rt-line { stroke-width: 2.75; }
.rt-dot { stroke: #141414; stroke-width: 2; }
.rt-chg { font-size: 11.5px; font-weight: 700; }
.rt-chg.down { fill: #4ade80; } .rt-chg.up { fill: #f87171; }
.rt-label { font-size: 12px; fill: #8a8a8a; cursor: pointer; }
.rt-label:focus { outline: none; text-decoration: underline; }
.rt-label .rt-rate { font-weight: 700; fill: #d4d4d4; font-variant-numeric: tabular-nums; }
.rt-series.moved .rt-label { fill: #e5e5e5; }
.rt-leader { stroke: #333; stroke-width: 1; fill: none; }
.rt-card.isolating .rt-series { opacity: 0.15; }
.rt-card.isolating .rt-series.on { opacity: 1; }
.rt-card.isolating .rt-series.on .rt-line { stroke-width: 3.25; }
.rt-card.isolating .rt-series.on.flat .rt-line { stroke: #d4d4d4; }
.rt-card.isolating .rt-move { opacity: 0.45; } .rt-card.isolating .rt-move.on { opacity: 1; }
.rt-cross { stroke: rgba(255,255,255,0.25); stroke-dasharray: 3 3; pointer-events: none; }
.rt-tip { position: absolute; top: 0.5rem; left: 0; pointer-events: none; background: rgba(20,20,20,0.96); border: 1px solid rgba(255,255,255,0.12); border-radius: 10px; padding: 0.6rem 0.75rem; font-size: 0.76rem; min-width: 200px; max-width: 280px; box-shadow: 0 8px 24px rgba(0,0,0,0.5); opacity: 0; transition: opacity .1s; z-index: 2; }
.rt-tip.show { opacity: 1; }
.rt-tip-date { color: #888; font-weight: 600; margin-bottom: 0.4rem; font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.06em; }
.rt-tip-row { display: flex; align-items: center; gap: 0.5rem; padding: 0.12rem 0; color: #aaa; }
.rt-tip-row b { margin-left: auto; padding-left: 0.75rem; color: #f0f0f0; font-variant-numeric: tabular-nums; }
.rt-tip-row .dot, .rt-legend .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; display: inline-block; }
.rt-tip-row .chg { font-size: 0.68rem; font-weight: 700; }
.rt-tip-row .chg.down { color: #4ade80; } .rt-tip-row .chg.up { color: #f87171; }
.rt-legend { display: none; list-style: none; margin: 0; padding: 0 1rem 1rem; flex-wrap: wrap; gap: 0.4rem; }
.rt-legend button { font: inherit; font-size: 0.74rem; color: #aaa; background: #1b1b1b; border: 1px solid rgba(255,255,255,0.08); border-radius: 999px; padding: 0.35rem 0.7rem; display: inline-flex; align-items: center; gap: 0.4rem; cursor: pointer; }
.rt-legend button b { color: #f0f0f0; font-variant-numeric: tabular-nums; }
.rt-card.isolating .rt-legend button { opacity: 0.4; } .rt-card.isolating .rt-legend button.on { opacity: 1; border-color: rgba(255,255,255,0.3); }
.rt-hint { font-size: 0.72rem; color: #555; padding: 0 1.25rem 0.9rem; }
@media (max-width: 640px) {
  .rt-wide { display: none; }
  .rt-narrow { display: block; }
  .rt-legend { display: flex; }
  .rt-head { padding: 0.9rem 1rem 0; }
  .rt-stat { width: 100%; }
}

/* ── RATE TABLE ── */
.rate-table { width: 100%; border-collapse: collapse; font-size: 0.875rem; margin: 0; }
.rate-table thead th { background: #141414; padding: 0.75rem 1rem; text-align: left; font-size: 0.7rem; font-weight: 700; letter-spacing: 0.07em; text-transform: uppercase; color: #555; border-bottom: 1px solid rgba(255,255,255,0.06); white-space: nowrap; }
.rate-table tbody tr { border-bottom: 1px solid rgba(255,255,255,0.04); }
.rate-table tbody tr:last-child { border-bottom: none; }
.rate-table td, .rate-table tbody th { padding: 0.85rem 1rem; color: #888; vertical-align: middle; text-align: left; font-weight: 400; }
.rate-table tbody th { color: #f0f0f0; font-weight: 600; white-space: nowrap; }
.rate-table td { font-variant-numeric: tabular-nums; white-space: nowrap; }
.table-wrap { overflow-x: auto; border-radius: 12px; border: 1px solid rgba(255,255,255,0.08); margin: 0 0 1.5rem; }
.vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }

/* ── RELATED GUIDES ── */
.related-guides { background: #111111; border-top: 1px solid rgba(255,255,255,0.06); padding: 2.5rem 6%; }
.related-guides-inner { max-width: 860px; margin: 0 auto; }
.related-guides h3 { font-size: 0.9rem; font-weight: 700; color: #f0f0f0; margin-bottom: 1rem; }
.guide-links { display: flex; flex-direction: column; gap: 0.6rem; }
.guide-link { font-size: 0.88rem; color: #22c55e; text-decoration: none; }
.guide-link:hover { text-decoration: underline; }

@media (max-width: 900px) {
  .content { padding: 3rem 5%; }
  .related-guides { padding: 2rem 5%; }
}
</style>
</head>
<body>

<!-- NAV -->
<nav>
  <a href="/" class="nav-logo">Borrow<span>Clever</span></a>
  <ul class="nav-links">
${navLinks("/rate-tracker/")}
  </ul>
  <button class="nav-hamburger" id="hamburger" aria-label="Open menu">
    <span></span><span></span><span></span>
  </button>
</nav>

<!-- MOBILE NAV -->
<div class="mobile-nav" id="mobile-nav">
${mobileNavLinks("/rate-tracker/")}
</div>

<!-- PAGE HEADER -->
<div class="page-header">
  <div class="page-header-inner">
    <div class="eyebrow">Rate Tracker</div>
    <h1>How Irish loan rates have moved</h1>
    <p class="page-header-sub">Published rates from every lender we compare, recorded at each fortnightly verification since ${esc(fmtLong(firstDate))} · Last updated ${esc(fmtLong(lastDate))}</p>
  </div>
</div>

<!-- CONTENT -->
<div class="content">

  <div class="summary-box">
    <p>${esc(summary)}</p>
  </div>

  <p>Every fortnight we verify the rate each lender actually publishes and record it here. Most comparison sites show you today's rate; this page shows you the direction of travel — whether a lender has been cutting, holding, or quietly raising its rates. Current rates and full product details are on the <a href="/loans.html">loan comparison</a> and <a href="/cards.html">credit card comparison</a> pages.</p>

  <hr class="divider">
${groupSections}
  <hr class="divider">

  <h2>Credit card representative APRs</h2>
  <p>${esc(cardSummary)}</p>
  ${historyTable(cardSeries, "Credit card representative APRs — published APR at each verification date")}

  <hr class="divider">

  <h2>Download and reuse the data</h2>
  <p>The full history is free to download and reuse under <a href="https://creativecommons.org/licenses/by/4.0/" rel="license noopener">Creative Commons Attribution 4.0</a>: use it in articles, research or your own charts, as long as you credit BorrowClever and link to this page. One row per product per check date, ${dataRows.length.toLocaleString("en-IE")} rows from ${esc(fmtLong(firstDate))} to ${esc(fmtLong(lastDate))}, updated after every fortnightly check.</p>
  <ul>
    <li><a href="/rate-tracker/${DATA_FILE}.csv" download>${DATA_FILE}.csv</a>: date, category, lender, product, rate (%), product id</li>
    <li><a href="/rate-tracker/${DATA_FILE}.json" download>${DATA_FILE}.json</a>: the same data as JSON</li>
  </ul>
  <p>Suggested citation: <em>BorrowClever, Irish loan and credit card rate tracker, borrowclever.ie/rate-tracker/, data to ${esc(fmtLong(lastDate))}.</em> For live rates in your own app, see the <a href="/api-docs.html">rates API</a>.</p>

  <h2>How this data is collected</h2>
  <p>A scheduled job checks each lender's published rate page (cross-checked against CCPC.ie) on the 1st and 15th of every month. Any discrepancy is reviewed by a person before the published figure changes — nothing on this site is updated by a bot unsupervised. The history above records the verified, published rate on each check date. Loans show the nominal advertised rate; credit cards show the representative APR.</p>

  <div class="info-box">
    <p>BorrowClever is an independent information service. This is not financial advice. Historical rates are shown for context only — always confirm the current rate, fees, and terms directly with the lender before applying.</p>
  </div>

</div>

<!-- RELATED GUIDES -->
<div class="related-guides">
  <div class="related-guides-inner">
    <h3>Keep exploring</h3>
    <div class="guide-links">
      <a href="/loans.html" class="guide-link">Compare all current personal loan rates →</a>
      <a href="/cards.html" class="guide-link">Compare all current credit card APRs →</a>
      <a href="/examples/10000-loan-5-years-bank-vs-credit-union-vs-avant.html" class="guide-link">Worked example: €10,000 over 5 years, lender by lender →</a>
      <a href="/guides/credit-union-vs-bank-loan-ireland.html" class="guide-link">Credit Union vs Bank Loan in Ireland: Which Is Cheaper? (2026) →</a>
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
    <a href="/how-we-check-rates.html">How we check rates</a>
    <a href="/api-docs.html">API</a>
    <a href="/privacy.html">Privacy Policy</a>
  </div>
  <div class="footer-note">BorrowClever is an independent financial comparison service. Rates sourced from lender websites and CCPC.ie. Always verify with the lender before applying. This is not financial advice. © 2026 BorrowClever.</div>
</footer>

<script>${CHART_SCRIPT}</script>

<script>
const hamburger = document.getElementById('hamburger');
const mobileNav = document.getElementById('mobile-nav');
hamburger.addEventListener('click', () => {
  const open = mobileNav.classList.toggle('open');
  hamburger.classList.toggle('open', open);
  hamburger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
});
mobileNav.querySelectorAll('a').forEach(a => {
  a.addEventListener('click', () => {
    mobileNav.classList.remove('open');
    hamburger.classList.remove('open');
  });
});
</script>

${analyticsBeacon()}
</body>
</html>
`;

mkdirSync(new URL("../rate-tracker/", import.meta.url), { recursive: true });
writeFileSync(new URL("../rate-tracker/index.html", import.meta.url), html);
console.log(
  `rate-tracker/index.html: ${snapshots.length} snapshots (${firstDate} → ${lastDate}), ${loanSeries.length} loan series, ${cardSeries.length} card series, ${movers.length} loan rate move(s).`
);
