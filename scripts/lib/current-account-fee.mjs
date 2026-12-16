// scripts/lib/current-account-fee.mjs
// Turns CCPC's "Maintaining the account (quarterly fee):" value into a
// monthly fee in euro, the unit data/current-accounts.json uses.
//
//   "€18.00 **"                      → 6      (quarterly ÷ 3)
//   "€12.00*"                        → 4
//   "€11.97 (€3.99 billed monthly)"  → 3.99   (the monthly figure, as given)
//   "€0.00"                          → 0
//
// Returns null for anything else, so a changed format is reported, never guessed.
export function monthlyFeeFromCcpc(value) {
  const s = String(value ?? "").replace(/\s+/g, " ").trim();
  const billed = s.match(/€\s?(\d+(?:\.\d+)?) billed monthly/i);
  if (billed) return Number(billed[1]);
  const q = s.match(/^€\s?(\d+(?:\.\d+)?)\s*\**$/);
  if (q) return Math.round((Number(q[1]) / 3) * 100) / 100;
  return null;
}
