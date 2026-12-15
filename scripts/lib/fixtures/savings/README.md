# Savings parser fixtures

Trimmed, simplified copies of each provider's rate page, kept to the markup the parsers
in `scripts/lib/savings-parsers.mjs` read plus nearby figures they must
ignore (base rates, other plans, other terms, script blobs). Taken from the
live pages on 2026-12-15. Used by `scripts/lib/savings-parsers.test.mjs`;
the tests never touch the network.

When a provider redesigns its page and the live check starts reporting
PARSE_FAILED, the raw HTML is saved to `rates/debug/savings-<id>-<date>.html`:
update the parser, then refresh the fixture from that file the same way.
