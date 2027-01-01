# Home energy listings: design

Requested by the owner on 1 January 2027, following the car services design (`2027-01-01-car-services-listings-design.md`).

**Why:** some people on the home improvement loans page are borrowing for solar panels. They need an SEAI-registered installer, and a BER to claim the grant. Listings may later earn money.

**Approaches**
- *Same rules as car services (used):* advice now, and a company only once it has approved its wording.
- *Put them on the SEAI guide with the One Stop Shops:* that guide is about loans that need a One Stop Shop. An installer hired directly doesn't qualify for them, so mixing the two could mislead.

**Design**
- A "Borrowing for solar panels? Check these first" section at the end of `loans-for/home-improvement-loans-ireland.html`, based on SEAI's grant, register and BER pages (read 1 January 2027). Grant amounts are left to SEAI's page, because they change.
- Data in `data/home-energy.json`. Solar installers and BER assessors have separate headings, because SEAI requires assessors to be independent of installers.
- `registerCheckedOn` is required before a company can be published.
- Grouped cards are shared with car services in `scripts/lib/listings.mjs`. `scripts/build-listing-disclosures.mjs` replaces `build-car-services.mjs` and writes both disclosures.
- Links use `/go/home-…`, counted by month on `/stats`.

**Left out:** companies that sell or arrange finance for homeowners, because that competes with the loans compared.
