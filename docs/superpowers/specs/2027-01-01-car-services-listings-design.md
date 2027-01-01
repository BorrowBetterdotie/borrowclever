# Car services listings: design

Requested by the owner on 1 January 2027, following the One Stop Shop design approved the same day (`2027-01-01-one-stop-shop-listings-design.md`).

**Why:** people on the car loans page also need a history check, an inspection or a home charger. Listings may later earn money.

**Approaches**
- *Same rules as One Stop Shops (used):* a company appears once it has approved its wording. One set of rules to keep, and the same promise as the outreach email.
- *A separate "car services" page:* it would be empty until companies agree, and readers would have to find it.

**Design**
- A "What should you check before you buy a used car?" section at the end of `loans-for/car-loans-ireland.html`, based on CCPC advice. It is useful with no listings, and shows no empty list.
- Data in `data/car-services.json`. Cards are grouped as history checks, inspections and home chargers, and are alphabetical within each group.
- Shared rules are in `scripts/lib/listings.mjs`: approval before publishing, end dates, labels, counted links.
- Links use `/go/car-…`. `/stats` shows each listed company's clicks by month.
- `how-we-make-money.html` says whether any listing is paid.

**Left out:** lenders, dealers and anyone selling finance, because they compete with the loans compared; insurers, because their advertising has its own rules.
