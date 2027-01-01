# Travel listings: design

Requested by the owner on 1 January 2027, following the home energy design (`2027-01-01-home-energy-listings-design.md`).

**Why:** people reading the Aer Credit Card guide are using up flights before the card ends on 30 November 2027. Some need parking, a coach, a travel agent or mobile data. Listings may later earn money.

**Approaches**
- *Same rules as the other listings (used):* advice now, and a company only once it has approved its wording.
- *List companies beside the replacement cards:* rejected, because it would blur paid listings with card comparisons.

**Design**
- A "Planning a trip before the card ends? Check these first" section near the end of the guide, after the card comparison and the switching steps.
- Data in `data/travel-services.json`, grouped by type using the shared cards in `scripts/lib/listings.mjs`.
- Travel agents and tour operators need `licenceCheckedOn` before they can be published. Services can't include insurance.
- Links use `/go/travel-…`, counted by month on `/stats`.

**Left out:** insurers, currency cards, and companies that promote paying in instalments.
