# Renovation listings: design

Requested by the owner on 1 January 2027, following the home energy design (`2027-01-01-home-energy-listings-design.md`).

**Why:** people borrowing for an extension or kitchen need to know what the work will cost before they decide how much to borrow. Listings may later earn money.

**Approaches**
- *A section of its own on the home improvement loans page (used):* same rules as the other listings, with advice now and companies once approved.
- *Add these companies to the home energy section:* rejected, because that advice is about SEAI grants and its registers.

**Design**
- A "Planning an extension or renovation? Check these first" section after the personal loans table, because those are the loans these readers use. The solar section stays below it.
- The planning limit (45 square metres since 27 July 2026) is from Citizens Information, read 1 January 2027.
- Data in `data/renovation.json`, grouped by type using the shared cards in `scripts/lib/listings.mjs`.
- `registerCheckedOn` is required for quantity surveyors and architects, whose titles are protected by the Building Control Act 2007. Design services can't use those titles.
- Links use `/go/reno-…`, counted by month on `/stats`.

**Left out:** builders and attic conversion firms (no reliable register to check), and kitchen and bathroom shops that sell on finance.
