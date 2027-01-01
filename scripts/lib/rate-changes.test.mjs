import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dataAt, diffRates, mergedChecks } from "./rate-changes.mjs";
import { publish } from "../send-rate-email.mjs";

const loan = (rate) => ({ slug: "a-loan", category: "loan", lenderName: "Bank A", name: "Bank A Loan", rate });
const card = (apr, purchaseRate, annualFee = "None") => ({ slug: "a-card", category: "card", lenderName: "Bank A", name: "Classic", apr, purchaseRate, annualFee });
const data = (products, aer = 2, fee = 6) => ({
  products,
  savings: { savings: [{ id: "s", lender: "Bank A", product: "Saver", aer }] },
  accounts: { accounts: [{ id: "c", provider: "Bank A", account: "Current", monthlyFee: fee }] },
  creditUnions: null,
});

test("reports each kind of change with its effect in euro", () => {
  const { moves } = diffRates(data([loan("7.20%"), card("22.1%", "16%")]), data([loan("7.50%"), card("20%", "14%", "€78")], 2.5, 5));
  const by = Object.fromEntries(moves.map((m) => [m.id, m]));
  assert.deepEqual(Object.keys(by).sort(), ["a-card", "a-card:fee", "a-loan", "c", "s"]);
  assert.ok(by["a-loan"].impact.euro > 70 && by["a-loan"].impact.euro < 90);
  assert.equal(by["a-card"].impact.euro, -40); // purchase rate, not APR
  assert.equal(by.s.impact.euro, 50);
  assert.equal(by["a-card:fee"].from, 0);
  assert.equal(by["a-card"].name, "Bank A Classic");
});

test("a loan rate changed without its stored cost fails", () => {
  const at = (rate, costOfCredit) => data([{ ...loan(rate), costOfCredit }]);
  assert.throws(() => diffRates(at("7.20%", "€1,873.02"), at("7.50%", "€1,873.02")), /costOfCredit is still/);
  assert.equal(diffRates(at("7.20%", "€1,873.02"), at("7.50%", "€1,952.73")).moves.length, 1);
});

test("formatting differences are not changes", () => {
  assert.deepEqual(diffRates(data([loan("3%")]), data([loan("3.00%")])).moves, []);
});

test("added and removed products are not rate moves, and a newly tracked category is neither", () => {
  const r = diffRates(data([loan("7%")]), data([card("20%", "14%")]));
  assert.deepEqual([r.moves.length, r.added.length, r.removed.map((x) => x.id)], [0, 0, ["a-loan"]]);
  const both = diffRates(data([loan("7%"), card("20%", "14%")]), data([loan("7%"), card("20%", "14%"), { ...card("22%", "16%"), slug: "b" }]));
  assert.deepEqual(both.added.map((x) => x.id), ["b"]);
});

test("our own corrections are listed apart, and a mistyped one fails", () => {
  const args = [data([loan("8.41%")]), data([loan("6.5%")])];
  const r = diffRates(...args, { date: "2027-01-15", corrections: [{ date: "2027-01-15", id: "a-loan", note: "x" }, { date: "2026-01-01", id: "old" }] });
  assert.deepEqual([r.moves.length, r.corrected.length], [0, 1]);
  assert.throws(() => diffRates(...args, { date: "2027-01-15", corrections: [{ date: "2027-01-15", id: "typo" }] }), /match no change: typo/);
});

test("compares merged checks, includes edits made between them, and refuses partial history", () => {
  const dir = mkdtempSync(join(tmpdir(), "rc-"));
  try {
    const g = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...a], { cwd: dir, stdio: "pipe" });
    const commit = (date, rate) => {
      mkdirSync(join(dir, "data"), { recursive: true });
      writeFileSync(join(dir, "data/loans.json"), JSON.stringify({ meta: { last_full_review: date }, rate }));
      writeFileSync(join(dir, "products.json"), JSON.stringify([loan(rate)]));
      g("add", "."); g("commit", "-qm", date + rate);
    };
    g("init", "-q");
    commit("2027-01-01", "7%"); commit("2027-01-01", "7.1%"); commit("2027-01-15", "7.3%"); commit("2027-01-15", "7.9%");
    const [now, prev] = mergedChecks(dir);
    assert.deepEqual([now.date, prev.date], ["2027-01-15", "2027-01-01"]);
    const { moves } = diffRates(dataAt(dir, prev.sha), dataAt(dir, now.sha));
    assert.deepEqual([moves[0].from, moves[0].to], [7, 7.3]);
    const shallow = join(dir, "shallow");
    execFileSync("git", ["clone", "-q", "--depth", "1", `file://${dir}`, shallow], { stdio: "pipe" });
    assert.throws(() => mergedChecks(shallow), /partial git history/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ── Brevo ───────────────────────────────────────────────────────────────────
const issue = { date: "2027-01-15", subject: "S", preview: "P", html: "<p>x</p>", changes: 1 };
const env = { BREVO_API_KEY: "k", BREVO_LIST_ID: "3", NEWSLETTER_SENDER: "a@b.ie" };
const fake = (campaigns = [], fail) => {
  const calls = [];
  const fetchImpl = async (url, o) => {
    const path = url.replace("https://api.brevo.com/v3", "");
    calls.push([o.method, path, o.body && JSON.parse(o.body)]);
    if (fail && path.includes(fail)) return new Response('{"message":"bad t@t.ie"}', { status: 400 });
    return o.method === "GET" ? Response.json({ campaigns }) : path === "/emailCampaigns" ? Response.json({ id: 9 }, { status: 201 }) : new Response(null, { status: 204 });
  };
  return { calls, opts: { fetchImpl, log: () => {} } };
};

test("creates a draft and sends nothing by default", async () => {
  const f = fake();
  assert.equal((await publish(issue, env, f.opts)).action, "draft");
  assert.deepEqual(f.calls.map((c) => c[0] + c[1].split("?")[0]), ["GET/emailCampaigns", "POST/emailCampaigns"]);
  assert.deepEqual(f.calls[1][2].recipients, { listIds: [3] });
  assert.equal(f.calls[1][2].scheduledAt, undefined);
});

test("a re-run never creates or sends a second campaign", async () => {
  const f = fake([{ id: 5, name: "Rate check 2027-01-15", status: "sent" }]);
  assert.equal((await publish(issue, { ...env, NEWSLETTER_MODE: "send" }, f.opts)).action, "exists");
  assert.equal(f.calls.length, 1);
});

test("sends only in send mode; a failed test copy is a warning that hides the address", async () => {
  const f = fake([], "sendTest");
  const lines = [];
  const r = await publish(issue, { ...env, NEWSLETTER_MODE: "send", NEWSLETTER_TEST_EMAIL: "t@t.ie" }, { ...f.opts, log: (s) => lines.push(s) });
  assert.equal(r.action, "sent");
  assert.ok(f.calls.at(-1)[1].endsWith("/9/sendNow"));
  assert.ok(!lines.join().includes("t@t.ie"));
});

test("refuses missing settings, an unknown mode and API errors", async () => {
  for (const bad of [{ BREVO_API_KEY: "" }, { BREVO_LIST_ID: "" }, { NEWSLETTER_SENDER: "" }, { NEWSLETTER_MODE: "Send!" }]) {
    await assert.rejects(publish(issue, { ...env, ...bad }, fake().opts));
  }
  await assert.rejects(publish(issue, env, fake([], "emailCampaigns").opts), /HTTP 400/);
});
