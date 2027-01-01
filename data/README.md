# /data

Source-of-truth JSON for all rate data. Edit here, run `node build.cjs`, then diff and commit.

## Files

| File | Purpose |
|------|---------|
| `loans.json` | All personal loan products, sorted by APR ascending |
| `cards.json` | Credit card products |
| `savings.json` | Deposit & savings account products (banks, State Savings, credit unions, EU digital banks/marketplaces), grouped by `accountType` |

## Loan record fields

| Field | Type | Notes |
|-------|------|-------|
| `id` | string | Stable slug, e.g. `ptsb-personal` |
| `lender` | string | Display name |
| `product` | string | Product name |
| `icon` | string | Abbreviation shown in icon circles |
| `iconCls` | string | CSS class for icon colour |
| `apr` | number | Effective annual rate (%) — this is the key comparison figure |
| `rateType` | string | `"Fixed"` or `"Variable"` |
| `typeNote` | string | Short feature note shown on homepage card, e.g. `"No conditions"` |
| `green` | boolean | Marks green/energy loan rows |
| `seai` | boolean | Requires SEAI home energy grant |
| `status` | string (optional) | `"paused"` when the lender publishes a rate but is not taking applications. Set it in `products.json` too: paused loans stay in the tables with a label, but are left out of recommendations, the calculator and product markup |
| `creditUnion` | boolean | Credit union product |
| `homepage` | boolean | **Featured on the homepage mini-table** — see below |
| `notes` | string | Footnote text in the full loans table |
| `badgeCheapestOverall` | boolean | Shows "Cheapest overall" badge |
| `badgeBestStandard` | boolean | Shows "Best standard rate" badge |

## Savings record fields

| Field | Type | Notes |
|-------|------|-------|
| `id` | string | Stable slug, e.g. `aib-online-saver` |
| `lender` | string | Display name |
| `product` | string | Product name |
| `accountType` | string | One of `"Instant access"`, `"Regular saver"`, `"Notice account"`, `"Fixed term deposit"`, `"State savings"`, `"Credit union"` — drives table grouping in `savings.html` |
| `aer` | number \| null | Annual Equivalent Rate (%) — the key comparison figure within each `accountType` group. `null` for Prize Bonds, which pay no fixed rate |
| `rateType` | string | `"Fixed"`, `"Variable"`, or a short description for non-standard products |
| `term` | string | Notice period / lock-in / access description |
| `minDeposit` / `maxDeposit` | string | Free text — deposit limits vary too much across product types for a single numeric field |
| `taxAtSource` | boolean | `true` if DIRT (33%) is deducted automatically; `false` if interest is paid gross and must be self-declared. State Savings products are tax-free regardless of this flag |
| `protection` | string | Which deposit guarantee scheme (or sovereign guarantee, for State Savings) applies |
| `crossBorder` | boolean | Marks non-Irish EU providers/marketplaces — styled as `row-cross` in the table |
| `creditUnion` | boolean | Credit union product — styled as `row-cu` |
| `notes` | string | Footnote text in the full savings table |
| `badgeHighestRate` / `badgeBestRegularSaver` / `badgeStateBacked` / `badgeTaxFree` / `badgeNoConditions` | boolean | Table badges |
| `source` | string (optional) | Provider URL used to verify the rate, where confirmed during research |

## One Stop Shop listings (`one-stop-shops.json`)

Shown on the SEAI guide by `scripts/build-one-stop-shops.mjs`. Add an object to `listings`:

| Field | Type | Notes |
|-------|------|-------|
| `slug` | string | `oss-company-name`; the link becomes `/go/oss-company-name`. Don't change it later, clicks are counted against it |
| `name` / `url` | string | Display name and the company's https address |
| `counties` | string[] | County names, e.g. `["Cork", "Kerry"]`. All 26 shows as "Nationwide" |
| `services` | string[] | The wording the company approved |
| `placement` | string | `"free-trial"` or `"paid"`; sets the label |
| `approvedOn` | date \| null | The day the company agreed its wording in writing. **`null` = draft, never published** |
| `registerCheckedOn` | date | The day you confirmed it is on SEAI's register |
| `startsOn` / `endsOn` | date | First and last day shown. Ended listings come off at the next build or fortnightly rate check |

To publish: set the dates, run `npm run deploy` (so `/go/` works) and check the link **before** merging the page change. Click counts per calendar month are on `/stats`.

Drafts in this file are visible in the repository, so don't add a company before it has agreed.

## Car services listings (`car-services.json`)

Shown on the car loans page by `scripts/build-purpose-pages.mjs`, with the disclosure written by `scripts/build-listing-disclosures.mjs`. The fields, the draft rule and the publishing steps are the same as for One Stop Shops, except:

| Field | Type | Notes |
|-------|------|-------|
| `slug` | string | `car-company-name` |
| `type` | string | `"history-check"`, `"inspection"` or `"ev-charger"`; sets the heading it appears under |
| `area` | string | Where it works, in the company's words, e.g. `"Nationwide"`. Replaces `counties` |
| `registerCheckedOn` | | Not used |

## Home energy listings (`home-energy.json`)

Solar installers and BER assessors, shown on the home improvement loans page. Built by the same scripts as car services, and the fields are the same as for One Stop Shops, except:

| Field | Type | Notes |
|-------|------|-------|
| `slug` | string | `home-company-name` |
| `type` | string | `"solar"` or `"ber"`; sets the heading it appears under |
| `area` | string | Where it works, in the company's words, e.g. `"Nationwide"`. Replaces `counties` |
| `registerCheckedOn` | date | The day you confirmed it is on SEAI's register of [solar companies](https://www.seai.ie/grants/find-a-registered-professional/solar-pv-companies) or [BER assessors](https://ndber.seai.ie/PASS/Assessors/Search.aspx). Needed before it can be published |

## Renovation listings (`renovation.json`)

Quantity surveyors, architects and home design services, shown on the home improvement loans page. Built by the same scripts as home energy, and the fields are the same as for One Stop Shops, except:

| Field | Type | Notes |
|-------|------|-------|
| `slug` | string | `reno-company-name` |
| `type` | string | `"surveyor"`, `"architect"` or `"design"` (design advice and drawings); sets the heading it appears under |
| `area` | string | Where it works, in the company's words, e.g. `"Nationwide"`. Replaces `counties` |
| `registerCheckedOn` | date | `surveyor` and `architect` only: the day you confirmed it on the [register of quantity surveyors](https://scsi.ie/the-register/check-the-register/is-your-qs-registered/) or the [register of architects](https://www.riai.ie/work-with-an-architect/register-of-architects). Needed before it can be published |

"Architect" and "surveyor" are protected titles, so a `design` listing can't use either word in its name or services.

## Travel listings (`travel-services.json`)

Airport parking, coaches, travel agents, tour operators and eSIMs, shown on the Aer Credit Card guide. `scripts/build-listing-disclosures.mjs` writes both the section and its disclosure. The fields are the same as for One Stop Shops, except:

| Field | Type | Notes |
|-------|------|-------|
| `slug` | string | `travel-company-name` |
| `type` | string | `"parking"`, `"coach"`, `"agent"` (travel agents and tour operators) or `"esim"`; sets the heading it appears under |
| `area` | string | Where it works, in the company's words, e.g. `"Dublin Airport"`. Replaces `counties` |
| `licenceCheckedOn` | date | `agent` only: the day you confirmed its licence on the [Irish Aviation Authority's list](https://www.iaa.ie/travel-trade/consumer). Needed before it can be published |

`services` can't include insurance, because advertising it has its own rules.

## Homepage hero generation

`index.html`'s hero panel and "Switch and save" callout are generated by `build.cjs` — **do not edit those sections by hand**.

- The featured set is the four loans with `"homepage": true` in `loans.json`: currently `ptsb-personal`, `boi-personal`, `anpost-personal`, `aib-personal`.
- The saving figure derives automatically: `totalInterest(aib-personal) − totalInterest(bestFeatured)`, using the effective monthly rate formula `i = (1 + APR/100)^(1/12) − 1` over 60 months on €10,000.
- Interest figures are not stored — they are recomputed on every build.

## Important: comparison tables are hand-authored, not generated

`build.cjs` only injects JSON-LD, the "last verified" date, and (for `index.html`) the hero saving figure — it does **not** generate the `<tr>` rows in `loans.html`, `cards.html`, or `savings.html`. Those tables are hand-written HTML that must be kept in sync with the JSON files manually. When you add or change a product, update both the JSON file (source of truth, and what feeds `/api/v1/*` via `build-api-data.mjs`) and the corresponding `<tr>` block in the HTML page.

## Update workflow

1. Edit the relevant fields in `loans.json` / `cards.json` / `savings.json`, and update the matching `<tr>` row(s) in `loans.html` / `cards.html` / `savings.html` by hand.
2. Update `meta.last_full_review` in the JSON file you changed.
3. Run `node build.cjs` from the repo root (note: `.cjs`, not `.js` — the repo's `package.json` sets `"type": "module"`, so a plain `.js` file using `require()` won't run).
4. Review the diff — JSON-LD blocks and "last verified" dates will update; `sitemap.xml` and (for loans) the `index.html` hero numbers regenerate too.
5. Commit and open a PR.
