// scripts/indexnow-submit.mjs
//
// Tells Bing (and the other IndexNow engines: Yandex, Seznam, Naver…) which
// pages changed, so they recrawl within minutes instead of whenever they next
// visit. AI answer tools that search with Bing (ChatGPT search, Copilot) then
// see the new content sooner.
//
// Cloudflare's Crawler Hints already sends IndexNow pings, but only for files
// Cloudflare caches (fonts, CSV, robots.txt). HTML pages aren't cached there
// (cf-cache-status: DYNAMIC), so page changes were never sent. This fills that gap.
//
// Which pages: .html files changed between two commits whose visible content,
// <title> or meta description changed (shared nav/footer/head edits such as the
// site.css version tag don't count, the same rule as the sitemap's lastmod),
// and that are listed in sitemap.xml (so redirect stubs, fixtures and
// noindexed pages are never sent).
//
// The key is public by design: IndexNow checks that https://borrowclever.ie/<key>.txt
// contains it, proving we control the site. The script checks that first.
//
// Run:  node scripts/indexnow-submit.mjs <from-sha> <to-sha> [--dry-run]
//       node scripts/indexnow-submit.mjs --urls https://borrowclever.ie/a,https://… [--dry-run]
//
// Exit codes: 0 = submitted (or nothing to send); 3 = key file not live yet or
// IndexNow refused the batch (reported, not a crash); anything else = broke.

import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const { contentOf } = createRequire(import.meta.url)("./lib/content-date.cjs");

export const INDEXNOW_KEY = "4c7e24877979f8460c96b8fea9103911";
const BASE = "https://borrowclever.ie";
const ENDPOINT = "https://api.indexnow.org/indexnow";
const KEY_LOCATION = `${BASE}/${INDEXNOW_KEY}.txt`;

export function fileToUrl(path) {
  if (path === "index.html") return `${BASE}/`;
  if (path.endsWith("/index.html")) return `${BASE}/${path.slice(0, -"index.html".length)}`;
  return `${BASE}/${path}`;
}

export function sitemapUrls(xml) {
  return new Set([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()));
}

// What a search engine would want to re-read: the body content plus the title
// and meta description from <head>.
export function searchableContent(html) {
  const s = String(html ?? "");
  const title = (s.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] ?? "";
  const desc = (s.match(/<meta name="description" content="([^"]*)"/i) || [])[1] ?? "";
  return `${title}\n${desc}\n${contentOf(s)}`;
}

export function changedPageUrls(files, sitemap, contentChanged = () => true) {
  return [...new Set(files.filter((f) => f.endsWith(".html") && contentChanged(f)).map(fileToUrl))].filter((u) => sitemap.has(u));
}

function fileAt(sha, path) {
  try { return execFileSync("git", ["show", `${sha}:${path}`], { encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] }); }
  catch { return null; } // added or deleted in this range
}

async function keyIsLive() {
  try {
    const res = await fetch(`${KEY_LOCATION}?cb=${Date.now()}`, { signal: AbortSignal.timeout(10000) });
    return res.ok && (await res.text()).trim() === INDEXNOW_KEY;
  } catch {
    return false;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const sitemap = sitemapUrls(readFileSync(new URL("../sitemap.xml", import.meta.url), "utf8"));
  let urls;
  const i = args.indexOf("--urls");
  if (i >= 0) {
    urls = args[i + 1].split(",").map((u) => u.trim()).filter(Boolean);
  } else {
    const [from, to] = args.filter((a) => !a.startsWith("--"));
    if (!from || !to) throw new Error("usage: indexnow-submit.mjs <from-sha> <to-sha> [--dry-run]");
    const files = execFileSync("git", ["diff", "--name-only", from, to], { encoding: "utf8" }).split("\n").filter(Boolean);
    urls = changedPageUrls(files, sitemap, (f) => {
      const before = fileAt(from, f), after = fileAt(to, f);
      if (after === null) return false; // deleted
      return before === null || searchableContent(before) !== searchableContent(after);
    });
  }
  if (urls.length === 0) {
    console.log("IndexNow: no changed pages to submit.");
    return;
  }
  console.log(`IndexNow: ${urls.length} page(s):\n  ${urls.join("\n  ")}`);
  if (dryRun) return;

  if (!(await keyIsLive())) {
    console.log(`IndexNow: key file ${KEY_LOCATION} is not live yet; nothing sent.`);
    process.exitCode = 3;
    return;
  }
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: "borrowclever.ie", key: INDEXNOW_KEY, keyLocation: KEY_LOCATION, urlList: urls.slice(0, 10000) }),
    signal: AbortSignal.timeout(20000),
  });
  // 200 = accepted, 202 = accepted, key validation pending.
  console.log(`IndexNow: HTTP ${res.status} ${res.status === 200 || res.status === 202 ? "accepted" : await res.text()}`);
  if (res.status !== 200 && res.status !== 202) process.exitCode = 3;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(e); process.exitCode = 1; });
}
