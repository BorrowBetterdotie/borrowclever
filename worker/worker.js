/**
 * borrowclever.ie — "Check Rate" click tracker + lender redirect (per-product)
 *
 * The product list is NOT in this file. It is generated from products.json:
 *     edit products.json  ->  node build-products.mjs  ->  wrangler deploy
 * so adding a provider/card never means editing this Worker by hand.
 *
 * Routes:
 *   /go/{slug}  -> counts a real click (background; bots filtered in is-non-human.js) and 302-redirects to the product page
 *   /stats      -> token-protected dashboard (HTML, or ?format=json)
 *
 * Data model: one row per (slug, day), with lender/category/product columns so
 * you can slice in SQL (one product, one lender, loans-vs-cards, etc.).
 * Privacy: aggregate counts only — no IPs, cookies, or per-user trail.
 */

import { PRODUCTS } from "./products.generated.js";
import { generateApiKey, hashApiKey, authenticateApiKey, getUsageThisMonth, usageIncrementStatement, secondsUntilNextUTCMonth } from "./api-auth.js";
import { API_DATA } from "./api-data.generated.js";

import { isNonHuman } from "./is-non-human.js";

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

async function handleStats(request, env) {
  const url = new URL(request.url);
  const key = url.searchParams.get("key") || "";
  if (!env.STATS_TOKEN || key !== env.STATS_TOKEN) {
    return new Response("Unauthorized", { status: 401 });
  }

  const rows = await env.DB.prepare(
    "SELECT slug, lender, category, product, " +
    "SUM(CASE WHEN day >= date('now','start of month') THEN count ELSE 0 END) AS this_month, " +
    "SUM(CASE WHEN day >= date('now','-30 days')        THEN count ELSE 0 END) AS last_30d, " +
    "SUM(count) AS all_time " +
    "FROM clicks GROUP BY slug, lender, category, product " +
    "ORDER BY lender, category, product"
  ).all();

  const byMonth = await env.DB.prepare(
    "SELECT substr(day,1,7) AS month, category, SUM(count) AS clicks " +
    "FROM clicks GROUP BY month, category ORDER BY month DESC, category"
  ).all();

  // Each listed company is sent its own clicks per calendar month.
  const listings = await env.DB.prepare(
    "SELECT substr(day,1,7) AS month, category, slug, SUM(count) AS clicks " +
    "FROM clicks WHERE category IN ('one-stop-shop', 'car-service', 'home-energy', 'travel-service', 'renovation') GROUP BY month, category, slug ORDER BY month DESC, category, slug"
  ).all();

  if (url.searchParams.get("format") === "json") {
    return Response.json({ generated: new Date().toISOString(), per_product: rows.results, by_month: byMonth.results, listings_by_month: listings.results });
  }

  const productRows = (rows.results || []).map((r) => {
    const meta = PRODUCTS[r.slug];
    const label = meta ? meta.name : r.slug;
    return `<tr>
      <td>${esc(label)}</td>
      <td>${esc(r.lender)}</td>
      <td>${esc(r.category)}</td>
      <td class="n">${r.this_month}</td>
      <td class="n">${r.last_30d}</td>
      <td class="n">${r.all_time}</td>
    </tr>`;
  }).join("");

  const monthRows = (byMonth.results || []).map((r) =>
    `<tr><td>${esc(r.month)}</td><td>${esc(r.category)}</td><td class="n">${r.clicks}</td></tr>`
  ).join("");

  const listingRows = (listings.results || []).map((r) =>
    `<tr><td>${esc(r.month)}</td><td>${esc(r.category)}</td><td>${esc(PRODUCTS[r.slug]?.name || r.slug)}</td><td class="n">${r.clicks}</td></tr>`
  ).join("");

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>borrowclever — click stats</title>
<style>
  body { font: 15px/1.5 system-ui, sans-serif; margin: 2rem auto; max-width: 860px; padding: 0 1rem; color: #1a1a1a; }
  h1 { font-size: 1.25rem; } h2 { font-size: 1rem; margin-top: 2rem; }
  table { border-collapse: collapse; width: 100%; margin-top: .5rem; }
  th, td { text-align: left; padding: .45rem .6rem; border-bottom: 1px solid #e5e5e5; }
  th { font-size: .78rem; text-transform: uppercase; letter-spacing: .04em; color: #666; }
  td.n, th.n { text-align: right; font-variant-numeric: tabular-nums; }
  .muted { color: #888; font-size: .85rem; }
</style></head>
<body>
  <h1>"Check Rate" clicks — by product</h1>
  <p class="muted">Real clicks only (bots &amp; prefetch filtered). Generated ${esc(new Date().toUTCString())}.</p>
  <table>
    <thead><tr><th>Product</th><th>Lender</th><th>Type</th><th class="n">This month</th><th class="n">Last 30 days</th><th class="n">All time</th></tr></thead>
    <tbody>${productRows || '<tr><td colspan="6" class="muted">No clicks recorded yet.</td></tr>'}</tbody>
  </table>
  <h2>Monthly totals by type</h2>
  <table>
    <thead><tr><th>Month</th><th>Type</th><th class="n">Clicks</th></tr></thead>
    <tbody>${monthRows || '<tr><td colspan="3" class="muted">No data yet.</td></tr>'}</tbody>
  </table>
  <h2>Company listings by month</h2>
  <table>
    <thead><tr><th>Month</th><th>Type</th><th>Company</th><th class="n">Clicks</th></tr></thead>
    <tbody>${listingRows || '<tr><td colspan="4" class="muted">No data yet.</td></tr>'}</tbody>
  </table>
</body></html>`;

  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

// Default monthly request allowance per tier. Enterprise has no default:
// the limit is agreed per customer and passed as monthly_limit.
const TIER_LIMITS = { free: 100, paid: 10000, enterprise: null };

async function handleIssueKey(request, env) {
  const token = request.headers.get("x-admin-token") || "";
  if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
    return new Response("Unauthorized", { status: 401 });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: { code: "bad_request", message: "Body must be JSON." } }, { status: 400 });
  }

  const email = String(payload.email || "").trim();
  const tier = Object.hasOwn(TIER_LIMITS, payload.tier) ? payload.tier : "free";
  if (!email) {
    return Response.json({ error: { code: "bad_request", message: "email is required." } }, { status: 400 });
  }

  // Enterprise deals are bespoke, so they must say how many calls they include.
  let monthlyLimit = TIER_LIMITS[tier];
  if (payload.monthly_limit !== undefined) {
    monthlyLimit = Number(payload.monthly_limit);
    if (!Number.isInteger(monthlyLimit) || monthlyLimit <= 0) {
      return Response.json({ error: { code: "bad_request", message: "monthly_limit must be a positive integer." } }, { status: 400 });
    }
  }
  if (monthlyLimit === null) {
    return Response.json({ error: { code: "bad_request", message: "monthly_limit is required for enterprise keys." } }, { status: 400 });
  }

  const { plaintext, keyPrefix } = generateApiKey();
  const keyHash = await hashApiKey(plaintext);

  await env.DB.prepare(
    "INSERT INTO api_keys (key_hash, key_prefix, email, tier, monthly_limit, status, created_at) VALUES (?, ?, ?, ?, ?, 'active', ?)"
  ).bind(keyHash, keyPrefix, email, tier, monthlyLimit, new Date().toISOString()).run();

  return Response.json({ key: plaintext, key_prefix: keyPrefix, tier, monthly_limit: monthlyLimit });
}

async function handleKeyUsage(request, env) {
  const token = request.headers.get("x-admin-token") || "";
  if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) {
    return new Response("Unauthorized", { status: 401 });
  }

  const rows = await env.DB.prepare(
    "SELECT k.key_prefix, k.email, k.tier, k.monthly_limit, k.status, " +
    "SUM(CASE WHEN u.day >= date('now','start of month') THEN u.count ELSE 0 END) AS this_month, " +
    "SUM(u.count) AS all_time " +
    "FROM api_keys k LEFT JOIN api_usage u ON u.key_hash = k.key_hash " +
    "GROUP BY k.key_hash ORDER BY k.created_at DESC"
  ).all();

  return Response.json({ generated: new Date().toISOString(), keys: rows.results });
}

async function handleApi(request, env, ctx, resource) {
  const auth = await authenticateApiKey(request, env);
  if (!auth.ok) {
    return Response.json(auth.body, { status: auth.status });
  }

  const usedThisMonth = await getUsageThisMonth(env, auth.keyHash);
  if (usedThisMonth >= auth.monthlyLimit) {
    const retryAfter = secondsUntilNextUTCMonth();
    return Response.json(
      {
        error: {
          code: "rate_limited",
          message: `Monthly limit of ${auth.monthlyLimit} requests reached.`,
          reset: new Date(Date.now() + retryAfter * 1000).toISOString(),
        },
      },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
  }

  ctx.waitUntil(
    usageIncrementStatement(env, auth.keyHash).run()
      .catch((e) => console.error("api usage count failed:", e))
  );

  const source = API_DATA[resource];
  const body = {
    meta: {
      generated: API_DATA.generated_at,
      last_full_review: source.last_full_review,
      source: `https://borrowclever.ie/${resource}.html`,
    },
    data: source.items,
  };

  return Response.json(body, { headers: { "Cache-Control": "private, no-store" } });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === "/stats" || url.pathname === "/stats/") {
      return handleStats(request, env);
    }

    if (url.pathname === "/admin/keys" && request.method === "POST") {
      return handleIssueKey(request, env);
    }

    if (url.pathname === "/admin/keys/usage") {
      return handleKeyUsage(request, env);
    }

    if (url.pathname === "/api/v1/loans") {
      return handleApi(request, env, ctx, "loans");
    }

    if (url.pathname === "/api/v1/cards") {
      return handleApi(request, env, ctx, "cards");
    }

    if (url.pathname.startsWith("/api/")) {
      return Response.json({ error: { code: "not_found", message: "Unknown API route." } }, { status: 404 });
    }

    if (url.pathname.startsWith("/admin/")) {
      return Response.json({ error: { code: "not_found", message: "Unknown admin route." } }, { status: 404 });
    }

    const match = url.pathname.match(/^\/go\/([a-z0-9-]+)\/?$/i);
    if (!match) return Response.redirect(url.origin, 302);

    const slug = match[1].toLowerCase();
    const meta = PRODUCTS[slug];
    if (!meta) return Response.redirect(url.origin, 302); // unknown slug -> home, no count

    const redirect = new Response(null, {
      status: 302,
      headers: { "Location": meta.url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
    });

    if (!isNonHuman(request.headers, request.cf)) {
      const day = new Date().toISOString().slice(0, 10);
      ctx.waitUntil(
        env.DB.prepare(
          "INSERT INTO clicks (slug, lender, category, product, day, count) VALUES (?, ?, ?, ?, ?, 1) " +
          "ON CONFLICT(slug, day) DO UPDATE SET count = count + 1"
        ).bind(slug, meta.lender, meta.category, meta.product, day).run()
          .catch((e) => console.error("click count failed:", e))
      );
    }

    return redirect;
  },
};
