'use strict';
// When did a page's *content* last change? Shared by build-sitemap.cjs
// (sitemap lastmod) and stamp-content-dates.mjs (JSON-LD dateModified).

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const today = () => new Date().toISOString().split('T')[0];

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

function contentLastModified(relPath) {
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

module.exports = { contentOf, contentLastModified };
