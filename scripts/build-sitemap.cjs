#!/usr/bin/env node
'use strict';

// Regenerates sitemap.xml from the static page list plus every file in
// guides/, examples/ and news/. Runs standalone (content-agent workflow) and
// from build.cjs, without touching any other page.

const fs   = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const BASE = 'https://borrowclever.ie';

function today() {
  return new Date().toISOString().split('T')[0];
}

// lastmod must reflect when a page's content really changed, or search engines
// learn to ignore it. It's the date of the last commit that changed the page's
// content: commits that only touched the shared chrome (everything in <head>,
// nav, mobile nav, footer, analytics beacon, guide byline) are skipped, so a
// site-wide nav or analytics change doesn't re-date every page. A file whose
// content has uncommitted changes counts as changed today. Needs full git
// history: the workflows check out with fetch-depth: 0.
function contentOf(html) {
  return String(html)
    .replace(/^[\s\S]*?<body[^>]*>/i, '')
    .replace(/<nav[\s\S]*?<\/nav>/gi, '')
    .replace(/<div class="mobile-nav"[\s\S]*?\n<\/div>/g, '')
    .replace(/<footer[\s\S]*?<\/footer>/gi, '')
    .replace(/<!-- bc:analytics:start -->[\s\S]*?<!-- bc:analytics:end -->/g, '')
    .replace(/<!-- Cloudflare Web Analytics -->[\s\S]*?<!-- End Cloudflare Web Analytics -->/g, '')
    .replace(/<p class="page-header-byline"[\s\S]*?<\/p>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function lastModified(relPath) {
  const git = (args) =>
    execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
  const at = (rev) => { try { return git(['show', `${rev}:${relPath}`]); } catch { return null; } };
  try {
    const commits = git(['log', '--format=%H %cs', '--', relPath]).trim().split('\n').filter(Boolean)
      .map((line) => { const [sha, date] = line.split(' '); return { sha, date }; });
    if (!commits.length) return today();
    const working = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
    if (contentOf(working) !== contentOf(at(commits[0].sha) ?? '')) return today();
    for (let i = 0; i < commits.length; i++) {
      const before = i + 1 < commits.length ? at(commits[i + 1].sha) : null;
      if (before === null || contentOf(at(commits[i].sha)) !== contentOf(before)) return commits[i].date;
    }
    return commits[commits.length - 1].date;
  } catch {
    return today();
  }
}

// Pages marked noindex (e.g. news roundups) stay out of the sitemap.
function isNoindex(file) {
  return /<meta name="robots" content="[^"]*noindex/.test(fs.readFileSync(file, 'utf8'));
}

function readMeta(file) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', file), 'utf8')).meta;
}

// Pages merged into another URL are kept as meta-refresh stubs (GitHub Pages
// can't send a 301). They must stay out of the sitemap.
function isRedirectStub(file) {
  return /<meta\s+http-equiv=["']refresh["']/i.test(fs.readFileSync(file, 'utf8'));
}

const loansMeta = readMeta('loans.json');
const cardsMeta = readMeta('cards.json');
const savingsMeta = readMeta('savings.json');

// A folder's index.html is listed by its folder URL (/guides/), matching the
// page's canonical tag.
const pagePath = (file) => (file === 'index.html' ? '' : file);

function buildSitemap() {
  const pages = [
    { loc: '/',             lastmod: lastModified('index.html'),                    changefreq: 'weekly',  priority: '1.0' },
    { loc: '/loans.html',   lastmod: loansMeta.last_full_review,   changefreq: 'weekly',  priority: '0.9' },
    { loc: '/cards.html',   lastmod: cardsMeta.last_full_review,   changefreq: 'weekly',  priority: '0.9' },
    { loc: '/savings.html', lastmod: savingsMeta.last_full_review, changefreq: 'weekly',  priority: '0.9' },
    { loc: '/rate-tracker/', lastmod: lastModified('rate-tracker/index.html'),                   changefreq: 'weekly',  priority: '0.8' },
    { loc: '/calculator/',   lastmod: lastModified('calculator/index.html'),                   changefreq: 'monthly', priority: '0.8' },
    { loc: '/about.html',   lastmod: lastModified('about.html'),                    changefreq: 'monthly', priority: '0.4' },
    { loc: '/how-we-make-money.html', lastmod: lastModified('how-we-make-money.html'),          changefreq: 'monthly', priority: '0.4' },
    { loc: '/api-docs.html', lastmod: lastModified('api-docs.html'),                   changefreq: 'monthly', priority: '0.4' },
    { loc: '/privacy.html', lastmod: lastModified('privacy.html'),                    changefreq: 'monthly', priority: '0.2' },
  ];

  // Auto-pick up any guide pages, so new guides don't need a manual sitemap edit.
  const guidesDir = path.join(ROOT, 'guides');
  if (fs.existsSync(guidesDir)) {
    for (const file of fs.readdirSync(guidesDir).sort()) {
      if (!file.endsWith('.html')) continue;
      if (isNoindex(path.join(guidesDir, file))) continue;
      if (isRedirectStub(path.join(guidesDir, file))) continue;
      pages.push({ loc: `/guides/${pagePath(file)}`, lastmod: lastModified(`guides/${file}`), changefreq: 'monthly', priority: '0.7' });
    }
  }

  // Same for the worked-example pages generated by scripts/build-worked-examples.mjs.
  const examplesDir = path.join(ROOT, 'examples');
  if (fs.existsSync(examplesDir)) {
    for (const file of fs.readdirSync(examplesDir).sort()) {
      if (!file.endsWith('.html')) continue;
      if (isNoindex(path.join(examplesDir, file))) continue;
      if (isRedirectStub(path.join(examplesDir, file))) continue;
      pages.push({ loc: `/examples/${pagePath(file)}`, lastmod: lastModified(`examples/${file}`), changefreq: 'monthly', priority: '0.7' });
    }
  }

  // Same for news/ articles written by scripts/content-agent/draft-article.js.
  const newsDir = path.join(ROOT, 'news');
  if (fs.existsSync(newsDir)) {
    for (const file of fs.readdirSync(newsDir).sort()) {
      if (!file.endsWith('.html')) continue;
      if (isNoindex(path.join(newsDir, file))) continue;
      if (isRedirectStub(path.join(newsDir, file))) continue;
      pages.push({ loc: `/news/${pagePath(file)}`, lastmod: lastModified(`news/${file}`), changefreq: 'monthly', priority: '0.6' });
    }
  }

  const xml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    pages.map(p =>
      `  <url>\n` +
      `    <loc>${BASE}${p.loc}</loc>\n` +
      `    <lastmod>${p.lastmod}</lastmod>\n` +
      `    <changefreq>${p.changefreq}</changefreq>\n` +
      `    <priority>${p.priority}</priority>\n` +
      `  </url>`
    ).join('\n') +
    `\n</urlset>\n`;

  fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), xml, 'utf8');
  console.log(`[build] sitemap.xml: ${pages.length} pages | loans ${loansMeta.last_full_review} | cards ${cardsMeta.last_full_review}`);
}

buildSitemap();
