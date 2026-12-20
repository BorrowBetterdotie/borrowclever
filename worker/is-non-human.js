/**
 * Decides whether a /go/{slug} hit is a real person clicking a "Check rate"
 * link on borrowclever.ie, or something that should not be counted.
 *
 * The user-agent check alone was not enough: in Dec 2026 one Google Cloud
 * server posing as Chrome on Windows made 290 of the 300 hits on
 * /go/ptsb-card-ice in a week. So a hit only counts if it also:
 *   - carries the fetch-metadata headers every current browser sends when a
 *     link on our own pages is followed (Sec-Fetch-Site same-origin/same-site,
 *     Sec-Fetch-Mode navigate). Scripts and most headless scrapers omit them.
 *   - does not come from a cloud / hosting network (request.cf.asn).
 *     People browse from home broadband and mobile networks, not data centres.
 *
 * Nothing here is stored: the headers and ASN are read and discarded, in line
 * with the tracker's aggregate-counts-only privacy model.
 */

const BOT_RE = /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|embedly|pinterest|whatsapp|telegram|discord|slackbot|twitterbot|linkedinbot|headless|lighthouse|gtmetrix|pingdom|uptimerobot|monitor|curl|wget|python-requests|node-fetch|go-http-client|okhttp|axios/i;

// Cloud and hosting providers' autonomous systems. Not exhaustive: these are
// the large ones scrapers rent from. Google's crawler network (AS15169) is not
// listed because Google's own bots declare themselves in the user agent.
export const DATACENTRE_ASNS = new Set([
  16509, 14618, // Amazon AWS
  8075,         // Microsoft Azure
  396982,       // Google Cloud
  14061,        // DigitalOcean
  16276,        // OVH
  24940,        // Hetzner
  63949,        // Akamai Linode
  20473,        // Vultr (Choopa)
  31898,        // Oracle Cloud
  45102,        // Alibaba Cloud
  132203,       // Tencent Cloud
  12876,        // Scaleway
  51167,        // Contabo
]);

/**
 * @param {Headers} headers  the incoming request's headers
 * @param {object} [cf]      request.cf (absent in local dev)
 * @returns {boolean} true if the hit should NOT be counted
 */
export function isNonHuman(headers, cf) {
  const ua = headers.get("user-agent") || "";
  if (!ua || BOT_RE.test(ua)) return true;

  const purpose = headers.get("sec-purpose") || headers.get("purpose") || "";
  if (/prefetch|prerender/i.test(purpose)) return true;

  const site = headers.get("sec-fetch-site") || "";
  const mode = headers.get("sec-fetch-mode") || "";
  if (mode !== "navigate") return true;
  if (site !== "same-origin" && site !== "same-site") return true;

  if (cf && DATACENTRE_ASNS.has(Number(cf.asn))) return true;

  return false;
}
