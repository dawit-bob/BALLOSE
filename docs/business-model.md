# Business model & financial model

> All prices and projections are **hypotheses to validate with pilots**. They are not market facts or guaranteed results.

## Revenue streams (all implemented in the product)
| # | Stream | How it works in Ballose | Where in code |
|---|---|---|---|
| 1 | Advertising | House/sponsor placements per slot, frequency caps, rewarded ads (capped, adults only). An ad network can plug in through `ad_placements.provider`. | `platform.ts /ads`, `AdSlot` |
| 2 | Premium membership | Ad-free play, premium cosmetics, premium events; monthly and annual plans | `plans`, `subscriptions`, `/premium` |
| 3 | Corporate branded games | Campaign `branded_game`: any original game is recoloured and branded through `Ballose.init().branding` | `business.ts`, engine theming |
| 4 | White-label licensing | Tenants with their own domains, branding, curated catalog and feature flags; partner self-service portal | `tenants`, `/partner/*` |
| 5 | Sponsored entertainment | Sponsored tournaments, live shows, Daily Arena challenges and seasonal events, with sponsor branding | `sponsor_campaign_id` columns |
| 6 | Developer marketplace | Revenue share on ads plus a subscription pool, allocated by valid play time; licensing agreements | `revenue_ledger`, `/admin/revenue/accrue` |
| 7 | Virtual goods | Cosmetic-only store (no pay-to-win); most items earned by levelling | `store_items` |
| 8 | Enterprise packages | Business Starter/Growth plans, invoices, custom quotes | `plans (business, enterprise)`, `invoices` |

## Pricing hypotheses (seeded)
| Package | USD | ETB | KES | EUR |
|---|---|---|---|---|
| Free Player | 0 | 0 | 0 | 0 |
| Premium Player (month) | 2.99 | 99 | 149 | 2.99 |
| Premium Annual | 24.99 | 799 | 1,199 | 24.99 |
| Business Starter (month) | 99 | 9,900 | 12,900 | 99 |
| Business Growth (month) | 299 | 29,900 | 38,900 | 299 |
| Enterprise / White label | quote | quote | quote | quote |

Local prices aim for affordability (purchasing-power adjusted), not exchange-rate parity. Validate willingness to pay with 2–3 price points in pilot cohorts.

## Guardrails (enforced in code, not just policy)
- XP, badges and items have **no cash value** and can't be transferred.
- Real-world prizes need `legal_reviewed = true` and published eligibility (a database CHECK constraint), an admin role, and are blocked for minors.
- No loot boxes, no paid randomness, no pay-to-win. Rewarded ads are capped at 3 a day and give cosmetic-progression XP only.
- Daily play XP is capped (20 sessions a day) to avoid rewarding compulsive grinding.

## Financial model — 36 months, three scenarios
Source: [`financial-model/model.py`](financial-model/model.py) → [`scenarios.csv`](financial-model/scenarios.csv). Edit the assumptions at the top of the script and re-run.

| Scenario | MAU m12 | MAU m36 | Revenue m12 | Revenue m36 | Year-3 revenue | Break-even month | Peak cash need |
|---|---|---|---|---|---|---|---|
| conservative | 10,416 | 27,437 | $1,678/mo | $6,428/mo | $64,019 | not within 36 mo | $858,083 |
| base | 49,610 | 278,924 | $11,038/mo | $46,165/mo | $443,498 | not within 36 mo | $1,132,965 |
| aggressive | 210,572 | 2,886,581 | $60,644/mo | $539,272/mo | $4,336,649 | 22 | $818,919 |

Base-case revenue mix at month 36: ads 21%, subscriptions 15%, business portal 23%, white-label 26%, sponsorship 15%.

### What the model says
1. **Consumer revenue alone won't fund the company** at emerging-market ad rates (blended eCPM of about $0.60–1.60). Even 280k MAU in the base case earns only about $10k a month from ads.
2. **B2B is the economic engine.** White-label, business plans and sponsorships make up about 64% of base-case revenue at month 36, and each deal is worth more than tens of thousands of casual players.
3. **The biggest levers** are, in order: white-label deals (a telecom portal at $4–6k MRR), sponsored events per month, then Premium conversion. Improving eCPM through geo mix matters less than any of these.
4. **Cash need** is about $0.8–1.1M before break-even in the base and conservative cases. Keep the core team lean until the first two B2B contracts are signed.

### Key assumptions (base)
DAU/MAU 20% · 4 sessions per DAU a day · 1.5 ad impressions per session · eCPM $1.00 · Premium conversion 1.2% of MAU at $2.00 blended ARPPU · 15 business clients by m12 at $180 MRR · 3 white-label deals by m36 at $4k MRR · 3 sponsored events a month at $900 · team $30k a month growing 35% a year · infrastructure $0.80 per 1k MAU · marketing 20% of revenue (floor $4k) · payment fees 4% · developer share 20% of ad revenue.

### Unit economics to measure in pilots
CAC by channel (telecom bundling should be close to $0) · D1/D7/D30 retention (dashboard included) · paywall → subscriber conversion (dashboard included) · sponsored event CPM-equivalent (impressions and plays per campaign, included) · white-label sales cycle length.

## Recommendation
Launch the consumer destination to prove engagement (retention and session depth). In parallel, **sell one telecom white-label pilot and two sponsored-event pilots in the first 6 months**. Those contracts decide whether the business works; consumer scale decides how big it gets.
