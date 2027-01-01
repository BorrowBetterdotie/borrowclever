// scripts/send-rate-email.mjs
// Puts the newsletter written by scripts/build-rate-email.mjs into Brevo.
// By default it only creates a DRAFT campaign: a person sends it from Brevo.
//
// Run:  node scripts/send-rate-email.mjs [--date YYYY-MM-DD] [--quiet-ok]
//   --quiet-ok  create the campaign even when nothing changed
//
// Environment:
//   BREVO_API_KEY          required
//   BREVO_LIST_ID          required: id of the subscriber list in Brevo
//   NEWSLETTER_SENDER      required: a sender address verified in Brevo
//   NEWSLETTER_TEST_EMAIL  optional: also send a test copy to this address
//   NEWSLETTER_MODE        "draft" (default) or "send" (to the whole list)
//
// Exit codes: 0 done or nothing to do, 1 failed.

import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const API = "https://api.brevo.com/v3";

export async function publish(issue, env, { api = API, fetchImpl = fetch, log = console.log } = {}) {
  const { BREVO_API_KEY: key, NEWSLETTER_SENDER: sender, NEWSLETTER_TEST_EMAIL: testEmail } = env;
  const mode = env.NEWSLETTER_MODE || "draft";
  const listId = Number(env.BREVO_LIST_ID);
  if (!key) throw new Error("BREVO_API_KEY is not set");
  if (!Number.isInteger(listId) || listId < 1) throw new Error("BREVO_LIST_ID must be the list's number");
  if (!sender) throw new Error("NEWSLETTER_SENDER is not set");
  if (mode !== "draft" && mode !== "send") throw new Error(`NEWSLETTER_MODE must be "draft" or "send", not "${mode}"`);

  const call = async (method, path, body) => {
    const res = await fetchImpl(api + path, {
      method,
      headers: { "api-key": key, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(20000),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Brevo ${method} ${path.split("?")[0]}: HTTP ${res.status} ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : {};
  };

  // One campaign per check: a re-run must never create, or send, a second one.
  const name = `Rate check ${issue.date}`;
  const { campaigns = [] } = await call("GET", "/emailCampaigns?limit=50&sort=desc&excludeHtmlContent=true");
  const existing = campaigns.find((c) => c.name === name);
  if (existing) {
    log(`"${name}" is already in Brevo (${existing.status}). Nothing created. Delete that draft to rebuild it.`);
    return { action: "exists", id: existing.id };
  }

  const { id } = await call("POST", "/emailCampaigns", {
    name,
    subject: issue.subject,
    previewText: issue.preview,
    sender: { name: "BorrowClever", email: sender },
    replyTo: sender,
    htmlContent: issue.html,
    recipients: { listIds: [listId] },
  });
  log(`Draft "${name}" created in Brevo.`);
  if (testEmail) {
    // The draft is what matters: a failed test copy is a warning.
    try { await call("POST", `/emailCampaigns/${id}/sendTest`, { emailTo: [testEmail] }); log("Test copy sent."); }
    catch (e) { log(`::warning title=Newsletter::Test copy not sent: ${e.message.split(testEmail).join("<test address>")}`); }
  }
  if (mode === "send") {
    await call("POST", `/emailCampaigns/${id}/sendNow`);
    log("Campaign sent to the list.");
    return { action: "sent", id };
  }
  return { action: "draft", id };
}

async function main() {
  const args = process.argv.slice(2);
  const date = args.includes("--date") ? args[args.indexOf("--date") + 1] : new Date().toISOString().slice(0, 10);
  const dir = new URL("../newsletter-drafts/", import.meta.url);
  const issue = JSON.parse(readFileSync(new URL(`rate-check-${date}.json`, dir), "utf8"));
  issue.html = readFileSync(new URL(`rate-check-${date}.html`, dir), "utf8");
  const note = (s) => { console.log(s); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${s}\n\n`); };
  if (!issue.changes && !args.includes("--quiet-ok")) {
    note("Nothing changed since the last check, so no newsletter was created.");
    return;
  }
  await publish(issue, process.env, { log: note });
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  main().catch((e) => { console.error(`::error title=Newsletter::${e.message}`); process.exit(1); });
}
