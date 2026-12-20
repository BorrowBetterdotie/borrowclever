import { test } from "node:test";
import assert from "node:assert/strict";
import { isNonHuman } from "./is-non-human.js";

const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

// What Chrome sends when someone clicks a "Check rate" link on borrowclever.ie.
const realClick = {
  "user-agent": CHROME_UA,
  "sec-fetch-site": "same-origin",
  "sec-fetch-mode": "navigate",
  "sec-fetch-dest": "document",
  "sec-fetch-user": "?1",
};
const homeBroadband = { asn: 5466, httpProtocol: "HTTP/2" }; // Eir

const check = (headers, cf = homeBroadband) => isNonHuman(new Headers(headers), cf);

test("a real click from a home connection counts", () => {
  assert.equal(check(realClick), false);
});

test("a real click on a mobile network counts", () => {
  assert.equal(check(realClick, { asn: 15502, httpProtocol: "HTTP/3" }), false); // Vodafone IE
});

test("a click opened in a new tab (no sec-fetch-user) still counts", () => {
  const { "sec-fetch-user": _, ...headers } = realClick;
  assert.equal(check(headers), false);
});

test("missing cf data (local dev) does not block a real click", () => {
  assert.equal(check(realClick, undefined), false);
});

test("the Google Cloud bot posing as Chrome is not counted", () => {
  // 290 of 300 hits on /go/ptsb-card-ice, 14–20 Dec 2026: Chrome UA, HTTP/1.1, no fetch metadata.
  assert.equal(check({ "user-agent": CHROME_UA }, { asn: 396982, httpProtocol: "HTTP/1.1" }), true);
});

test("a browser-like request from a data-centre network is not counted", () => {
  for (const asn of [16509, 14618, 8075, 396982, 14061, 16276, 24940, 63949, 31898, 45102, 132203]) {
    assert.equal(check(realClick, { asn, httpProtocol: "HTTP/2" }), true, `ASN ${asn}`);
  }
});

test("a request without fetch metadata is not counted", () => {
  assert.equal(check({ "user-agent": CHROME_UA }), true);
});

test("a non-navigation fetch is not counted", () => {
  assert.equal(check({ ...realClick, "sec-fetch-mode": "no-cors", "sec-fetch-dest": "image" }), true);
});

test("a hit from another site (hotlink or scraper) is not counted", () => {
  assert.equal(check({ ...realClick, "sec-fetch-site": "cross-site" }), true);
});

test("a typed or pasted link (sec-fetch-site none) is not counted", () => {
  assert.equal(check({ ...realClick, "sec-fetch-site": "none" }), true);
});

test("declared bots, link previews and scripts are not counted", () => {
  for (const ua of [
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ShapBot/0.1.0",
    "Mozilla/5.0 (Macintosh) Chrome/131.0.0.0 Safari/537.36; compatible; OAI-SearchBot/1.4",
    "WhatsApp/2.23.20.0",
    "curl/8.7.1",
    "python-requests/2.32.3",
  ]) {
    assert.equal(check({ ...realClick, "user-agent": ua }), true, ua);
  }
});

test("an empty user agent is not counted", () => {
  assert.equal(check({ ...realClick, "user-agent": "" }), true);
});

test("prefetch and prerender are not counted", () => {
  assert.equal(check({ ...realClick, "sec-purpose": "prefetch;prerender" }), true);
  assert.equal(check({ ...realClick, purpose: "prefetch" }), true);
});
