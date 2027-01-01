# Credit union loan rate check, 2027-01-01

Figures in data/credit-unions.json (last checked by hand 2026-12-16) against each credit union's own page.

**2 of 20 need review.** For each CHANGED row, open the page, find the personal loan APR and update data/credit-unions.json (apr, rate, note, match), then run node scripts/build-purpose-pages.mjs.

| Credit union | Our APR | Status | On the page now |
|---|---|---|---|
| [East Coast Credit Union](https://eastcoastcu.ie/loans/) | 7.12% | OK |  |
| [North East Credit Union](https://northeastcu.ie/personal-loan/) | 7.99% | OK |  |
| [Health Services Staffs Credit Union](https://www.hsscu.ie/loans/) | 8.83% | OK |  |
| [TUI Credit Union](https://tuicu.ie/loans/personal-loan/) | 8.99% | UNREACHABLE | TypeError |
| [Life Credit Union](https://lifecu.ie/standard-personal-loans/) | 9.11% | OK |  |
| [People First Credit Union](https://peoplefirstcu.ie/personal-loan/) | 9.2% | OK |  |
| [Kildare Credit Union](https://kildarecu.ie/loans/standard-loan/) | 9.27% | OK |  |
| [Capital Credit Union](https://capitalcu.ie/loan/personal-loan/) | 9.28% | OK |  |
| [Phoenix Credit Union](https://www.phoenixcu.ie/loans/personal-loan/) | 9.33% | OK |  |
| [Listowel Credit Union](https://www.listowelcu.ie/Personal-Loan) | 9.42% | OK |  |
| [First Choice Credit Union](https://www.firstchoicecreditunion.ie/loans/personal-loans) | 9.82% | OK |  |
| [Cairde Credit Union](https://www.cairdecu.ie/loans/standard-loan/) | 10.46% | OK |  |
| [Killarney Credit Union](https://www.killarneycu.ie/loans/personal-loan/) | 10.5% | OK |  |
| [Ashbourne Credit Union](https://ashbournecu.ie/our-loans/standard-loan/) | 10.52% | OK |  |
| [Progressive Credit Union](https://progressivecu.ie/loans/personal-loan/) | 10.75% | OK |  |
| [North West Credit Union](https://www.nwcu.ie/loans/personal-loan/) | 11.02% | OK |  |
| [Nenagh Credit Union](https://nenaghcu.ie/borrow/standard-loan/) | 11.02% | OK |  |
| [Claddagh Credit Union](https://hub.claddaghcu.ie/personal-2021/) | 11.02% | UNREACHABLE | HTTP 403 |
| [Elevate Credit Union](https://elevatecu.ie/loans/personal-loan/) | 11.5% | OK |  |
| [Premier Credit Union](https://premiercu.ie/loans/standard-loan/) | 12.68% | OK |  |
