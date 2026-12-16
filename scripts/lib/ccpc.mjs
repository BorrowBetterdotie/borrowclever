// scripts/lib/ccpc.mjs
// Shared client for the CCPC (Competition and Consumer Protection Commission)
// comparison tool backend at compare.ccpc.ie. Used by check-rates-ccpc.mjs
// (loan cross-check) and check-rates.mjs (fallback for lender pages that block
// automated requests — AIB and PTSB sit behind Akamai bot protection, Revolut
// behind a Cloudflare challenge).
//
// These are CCPC's own internal endpoints, NOT a published or supported API —
// see docs/ccpc-endpoint-notes.md before treating failures as urgent.
//
// Each fetch returns { ok: true, data } or
// { ok: false, runStatus: "UNREACHABLE" | "CCPC_SCHEMA_CHANGED_OR_UNAVAILABLE", detail }.

const USER_AGENT = "BorrowClever-CrossCheck/1.0 (+https://borrowclever.ie)";
const FETCH_TIMEOUT_MS = 8000;

export const CCPC_LOANS_URL = "https://compare.ccpc.ie/loan/get-loans";
export const CCPC_CARDS_URL = "https://compare.ccpc.ie/credit-card/get-credit-cards";

// Matches the site's own published methodology (see loans.html): all figures
// are quoted on €10,000 borrowed over 60 months (5 years). CCPC's `Amount`
// tiers rates for several lenders (confirmed in docs/ccpc-endpoint-notes.md),
// so this must match exactly, not just be "a reasonable loan size".
export const CCPC_AMOUNT = 10000;
export const CCPC_TERM_YEARS = 5;
const CCPC_LOAN_TYPE_ID = 5; // personal loans — confirmed by content in docs/ccpc-endpoint-notes.md
const CCPC_CARD_TYPE_ID = 3; // credit cards (4 = student cards, not tracked)

async function postJsonArray(url, body) {
  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": USER_AGENT },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (e) {
    const reason = e && e.name === "TimeoutError" ? "timeout" : (e && e.message) || String(e);
    return { ok: false, runStatus: "UNREACHABLE", detail: reason };
  }

  if (!res.ok) {
    return { ok: false, runStatus: "UNREACHABLE", detail: `HTTP ${res.status}` };
  }

  // A wrong/moved endpoint returns HTTP 200 with the Angular app's HTML
  // shell, not JSON — confirmed in docs/ccpc-endpoint-notes.md. Status alone
  // is not enough to trust the response.
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    return { ok: false, runStatus: "CCPC_SCHEMA_CHANGED_OR_UNAVAILABLE", detail: `unexpected content-type: ${contentType || "(none)"}` };
  }

  let data;
  try {
    data = await res.json();
  } catch (e) {
    return { ok: false, runStatus: "CCPC_SCHEMA_CHANGED_OR_UNAVAILABLE", detail: "response was not valid JSON" };
  }

  if (!Array.isArray(data)) {
    return { ok: false, runStatus: "CCPC_SCHEMA_CHANGED_OR_UNAVAILABLE", detail: "response was not a JSON array" };
  }
  if (data.length === 0) {
    return { ok: false, runStatus: "CCPC_SCHEMA_CHANGED_OR_UNAVAILABLE", detail: `response array was empty — expected products at TypeId ${body.TypeId ?? body.typeId}` };
  }
  return { ok: true, data };
}

// `amount` defaults to the €10k baseline; scripts/fetch-loan-bands.mjs passes
// other amounts to record each lender's rate band.
export async function fetchCcpcLoans(amount = CCPC_AMOUNT) {
  const result = await postJsonArray(CCPC_LOANS_URL, { Amount: amount, Term: CCPC_TERM_YEARS, TypeId: CCPC_LOAN_TYPE_ID });
  if (!result.ok) return result;
  const missing = result.data.filter(
    (item) => typeof item.ProviderName !== "string" || typeof item.ProductName !== "string" || typeof item.Rate !== "number"
  );
  if (missing.length > 0) {
    return { ok: false, runStatus: "CCPC_SCHEMA_CHANGED_OR_UNAVAILABLE", detail: `${missing.length} of ${result.data.length} entries missing expected fields (ProviderName/ProductName/Rate) — CCPC's response shape may have changed, see docs/ccpc-endpoint-notes.md` };
  }
  return result;
}

// Card entries carry their figures as numeric-keyed attribute objects
// ({ Name: "APR:", Value: "22.9" }), not top-level fields — the keys are
// CCPC-internal ids, so attributes are looked up by Name.
export function ccpcAttr(item, name) {
  for (const v of Object.values(item)) {
    if (v && typeof v === "object" && v.Name === name) return v.Value;
  }
  return undefined;
}

export async function fetchCcpcCards() {
  const result = await postJsonArray(CCPC_CARDS_URL, { TypeId: CCPC_CARD_TYPE_ID });
  if (!result.ok) return result;
  const missing = result.data.filter(
    (item) => typeof item.ProviderName !== "string" || typeof item.ProductName !== "string" || !/^\d+(\.\d+)?$/.test(String(ccpcAttr(item, "APR:") ?? ""))
  );
  if (missing.length > 0) {
    return { ok: false, runStatus: "CCPC_SCHEMA_CHANGED_OR_UNAVAILABLE", detail: `${missing.length} of ${result.data.length} card entries missing ProviderName/ProductName/"APR:" — CCPC's response shape may have changed, see docs/ccpc-endpoint-notes.md` };
  }
  return result;
}

// ── Savings ──────────────────────────────────────────────────────────────
// CCPC's savings tools (ccpc.ie → Compare savings accounts) call these two
// endpoints. Request bodies are copied from that page's own JavaScript
// (checked 2026-12-15); see docs/ccpc-endpoint-notes.md, "Savings endpoints".
// Lump-sum queries use €10,000, the same deposit as savings.html's worked
// figures. Regular-saver queries use €500 a month; the product list is the
// same from €500 to €2,000.
export const CCPC_LUMP_SUM_URL = "https://compare.ccpc.ie/account/get-lump-sum-accounts";
export const CCPC_REGULAR_URL = "https://compare.ccpc.ie/regular-saving/get-regular-savings";
export const CCPC_SAVINGS_DEPOSIT = 10000;

// The term/notice bands are sent as the whole object CCPC's page sends.
// Term bands come from POST /account/get-lump-sum-term-types; notice bands
// are hard-coded in CCPC's page.
export const CCPC_SAVINGS_QUERIES = {
  "instant":      { url: CCPC_LUMP_SUM_URL, body: { typeId: 8, subType: "Instant access", amount: String(CCPC_SAVINGS_DEPOSIT), noticeType: null, termType: null } },
  "regular":      { url: CCPC_REGULAR_URL,  body: { typeId: 7, amount: "500" } },
  "notice-1-21":  { url: CCPC_LUMP_SUM_URL, body: { typeId: 8, subType: "Notice account", amount: String(CCPC_SAVINGS_DEPOSIT), noticeType: { Id: 1, MinValue: 1, MaxValue: 21, Description: "1 - 21 days" }, termType: null } },
  "notice-31-90": { url: CCPC_LUMP_SUM_URL, body: { typeId: 8, subType: "Notice account", amount: String(CCPC_SAVINGS_DEPOSIT), noticeType: { Id: 3, MinValue: 31, MaxValue: 90, Description: "31 - 90 days" }, termType: null } },
  "fixed-7-12":   { url: CCPC_LUMP_SUM_URL, body: { typeId: 8, subType: "Fixed term", amount: String(CCPC_SAVINGS_DEPOSIT), noticeType: null, termType: { Id: 3, MinValue: 7, MaxValue: 12, Description: "7 - 12 months" } } },
  "fixed-25-36":  { url: CCPC_LUMP_SUM_URL, body: { typeId: 8, subType: "Fixed term", amount: String(CCPC_SAVINGS_DEPOSIT), noticeType: null, termType: { Id: 5, MinValue: 25, MaxValue: 36, Description: "Over 2 years(25 - 36 months)" } } },
  "fixed-37-plus": { url: CCPC_LUMP_SUM_URL, body: { typeId: 8, subType: "Fixed term", amount: String(CCPC_SAVINGS_DEPOSIT), noticeType: null, termType: { Id: 6, MinValue: 37, MaxValue: 9999, Description: "Over 3 years(37 months +)" } } },
};

export async function fetchCcpcSavings(queryName) {
  const q = CCPC_SAVINGS_QUERIES[queryName];
  if (!q) throw new Error(`unknown CCPC savings query "${queryName}"`);
  const result = await postJsonArray(q.url, q.body);
  if (!result.ok) return result;
  const missing = result.data.filter(
    (item) => typeof item.ProviderName !== "string" || typeof item.ProductName !== "string" || typeof item.Rate !== "number"
  );
  if (missing.length > 0) {
    return { ok: false, runStatus: "CCPC_SCHEMA_CHANGED_OR_UNAVAILABLE", detail: `${missing.length} of ${result.data.length} savings entries missing ProviderName/ProductName/Rate` };
  }
  return result;
}

// ── Current accounts ─────────────────────────────────────────────────────
// CCPC's "Compare current accounts" page (ccpc.ie, rebuilt 2026) loads every
// listed account from this endpoint with an empty body (found 2026-12-16 from
// that page's own network requests). Fees are Name/Value attributes, read
// with ccpcAttr(); the monthly fee comes from
// "Maintaining the account (quarterly fee):".
export const CCPC_CURRENT_ACCOUNTS_URL = "https://compare.ccpc.ie/account/get-current-accounts";
export const CCPC_CA_FEE = "Maintaining the account (quarterly fee):";

export async function fetchCcpcCurrentAccounts() {
  const result = await postJsonArray(CCPC_CURRENT_ACCOUNTS_URL, {});
  if (!result.ok) return result;
  const missing = result.data.filter(
    (item) => typeof item.Id !== "number" || typeof item.ProviderName !== "string" || ccpcAttr(item, CCPC_CA_FEE) === undefined
  );
  if (missing.length > 0) {
    return { ok: false, runStatus: "CCPC_SCHEMA_CHANGED_OR_UNAVAILABLE", detail: `${missing.length} of ${result.data.length} current accounts missing Id/ProviderName/"${CCPC_CA_FEE}" — CCPC's response shape may have changed, see docs/ccpc-endpoint-notes.md` };
  }
  return result;
}
