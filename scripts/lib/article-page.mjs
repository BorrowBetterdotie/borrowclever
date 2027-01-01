// scripts/lib/article-page.mjs
// The page shell shared by the generated "best in Ireland" pages
// (build-best-pages.mjs) and lender pages (build-lender-pages.mjs): same look
// as the worked examples, Article + Breadcrumb + FAQ JSON-LD, and the result
// run through applySiteChrome so apply-site-chrome.mjs --check stays clean.

import { navLinks, mobileNavLinks, socialImageMeta, analyticsBeacon, SITE_CSS_LINK, FONT_PRELOAD, applySiteChrome, BASE } from "./site-chrome.mjs";
import { esc, longDate } from "./rate-facts.mjs";
import { SAME_AS } from "./same-as.mjs";

export function articlePage({ path, title, h1, description, eyebrow, sub, body, faqs, crumbs, related, dateIso, extraLd = [], css = "" }) {
  const url = `${BASE}/${path.replace(/(^|\/)index\.html$/, "$1")}`; // a folder index is canonical at its folder URL
  const jsonld = [
    { "@context": "https://schema.org", "@type": "Article", headline: h1, url, description, dateModified: dateIso, inLanguage: "en-IE",
      author: { "@type": "Person", name: "Luke Watters", url: `${BASE}/about.html` },
      publisher: { "@type": "Organization", name: "BorrowClever", url: BASE, sameAs: SAME_AS } },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${BASE}/` },
      ...crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 2, name: c.name, item: `${BASE}${c.href}` })),
      { "@type": "ListItem", position: crumbs.length + 2, name: eyebrow, item: url } ] },
    ...(faqs.length ? [{ "@context": "https://schema.org", "@type": "FAQPage",
      mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }] : []),
    ...extraLd,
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
${FONT_PRELOAD}
${SITE_CSS_LINK}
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
${css}</style>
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
    <p>Rates checked ${longDate(dateIso)} on lender websites and CCPC.ie (<a href="/how-we-check-rates.html">how we check rates</a>). Rankings are by cost alone: no lender pays to appear or to rank higher (<a href="/how-we-make-money.html">how we make money</a>). Always confirm the current rate and terms with the provider before applying. This is general information, not financial advice.</p>
  </div>
</div>

<!-- RELATED GUIDES -->
<div class="related-guides">
  <div class="related-guides-inner">
    <h3>Related guides</h3>
    <div class="guide-links">
${related.map((r) => `      <a href="${r.href}" class="guide-link">${esc(r.label)} →</a>`).join("\n")}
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
  <div class="footer-note">BorrowClever is an independent financial comparison service. Rates sourced from lender websites and CCPC.ie. Always verify with the lender before applying. This is not financial advice. © 2027 BorrowClever.</div>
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

export const table = (head, rows) => `<div class="table-wrap"><table class="rate-table">
  <thead><tr>${head.map(([h, cls]) => `<th${cls ? ` class="${cls}"` : ""}>${h}</th>`).join("")}</tr></thead>
  <tbody>
${rows.join("\n")}
  </tbody>
</table></div>`;

