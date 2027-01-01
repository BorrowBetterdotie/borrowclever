# One Stop Shop listings: design

Approved by the owner on 1 January 2027 ("Agreed companies only").

**Why:** SBCI energy loans need an SEAI-registered One Stop Shop or a Community Project Co-ordinator, so readers of the SEAI guide need one before they can apply. Listings may later earn money.

**Approaches considered**
- *Agreed companies only (chosen):* a company appears once it has approved its wording. Sparse at first, but it keeps the promise in the outreach email.
- *All registered companies by county:* useful at once, but it lists companies before they agree and means keeping 32 entries current.

**Design**
- A "Find a One Stop Shop" section in `guides/seai-green-loan-eligibility.html`, after the application steps, linked from the home improvement loans page.
- Data in `data/one-stop-shops.json`. Entries without `approvedOn` are never published. Entries come off after `endsOn` at the next build; the fortnightly rate check runs that build.
- Alphabetical, never ranked, labelled free trial or paid, with a statement that SEAI doesn't endorse BorrowClever. Kept out of `products.json`, so a listing can't reach a loan table.
- With no live listings, the section shows what to ask and SEAI's register, and no empty list.
- Links use `/go/oss-…`, counted by the existing worker. `/stats` shows calendar-month totals for each listing.
- `how-we-make-money.html` explains the listings and says whether any are paid.

**Not now:** a county filter (worth adding at about six companies), self-service sign-up, prices.
