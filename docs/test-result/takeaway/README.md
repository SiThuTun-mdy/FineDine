# Take-away ordering: test summary

Branch `feature/takeaway`, run on 2026-12-29 against a local Supabase with migration
`20261229000000_takeaway_orders.sql` and the seed data. Nothing was run against the live database.

`development` has no commits that this branch lacks, so these results are also what merging would give.

## Results

| Check | Result |
|-------|--------|
| Jest (unit, API, database) | 394 / 394 passed, 66 suites |
| Type check, lint, production build | Passed |
| Playwright end-to-end | 3 / 3 passed |
| Browser walk-through (below) | 14 / 14 passed, no page errors |

## Walk-through and screenshots

Guest screens at 360 px, cashier at 1100 px, kitchen on a 1024 px tablet.

| Step | Screenshot |
|------|------------|
| Scan: choose Dine in or Take away | [01](01-guest-choice.png) |
| Take-away menu, no table, optional name | [02](02-guest-takeaway-menu.png) |
| Pick-up number, asked to pay | [03](03-guest-pay-at-counter.png) |
| Kitchen does not see the unpaid order | checked, no screenshot |
| Cashier takes payment | [04](04-cashier-to-pay.png) |
| Guest sees Paid | [05](05-guest-paid.png) |
| Kitchen sees the paid order | [06](06-kitchen-tablet.png) |
| Guest sees Ready | [07](07-guest-ready.png) |
| Cashier hands over | [08](08-cashier-ready-for-pickup.png) |
| Guest sees Collected | [09](09-guest-collected.png) |
| Paid order rejected by the kitchen: guest is told | [10](10-guest-refund-due.png) |
| Cashier refunds it | [11](11-cashier-refund-due.png) |
| 320 px, Burmese: no sideways scroll | [12](12-guest-choice-320-my.png) |
| Dine-in order still works | checked, no screenshot |

## Found and fixed during this run

A paid order that was cancelled showed **0 Ks** to the guest and the cashier, because the bill
calculation leaves out cancelled orders. Both now show the amount; a unit test and two walk-through
checks cover it.

## Not covered

- Real phones, tablets and iOS Safari (Chromium emulation only).
- Burmese wording needs a native speaker's review.
- Card and mobile-wallet payments are recorded only; there is no online payment.
- The cart bar shows "1 items" for a single item (this predates take-away).

## Before release

Apply the migration and deploy the app together, and reload staff screens that are already open.
