# Take-away screens matching dine-in: test summary

Branch `feature/takeaway`, tested on 2026-12-29 and 30 against a **local** Supabase database and a local
production build. `development`, `main`, the live database and Vercel were not changed.

## Before and after

| Guest screen | Before | After (same as dine-in) |
| --- | --- | --- |
| After ordering | One card with the pick-up number, state and items | The dine-in confirmation: order number, preparation time, place, summary, **Track Order** |
| Order status | A line of text | The dine-in tracker: status badge and the five steps, **Order more**, bill total and paid badge |
| Updates | Asked the server every 5 s | Live, with a 15 s fallback as in dine-in |
| Cancelled | A line of text | The dine-in cancelled card with **Back to Menu** |

Take-away keeps what only it needs: the pick-up number and a line saying what to do (pay, wait, collect, refund).
Earlier screenshots of the old status screen are `../mobile-first-takeaway/07-pay-at-counter-*` and `10-ready-*`.

The menu, cart bar and order sheet were already shared.

## How it works
- Dine-in and take-away now use the same components: `components/order/OrderConfirmation.tsx`,
  `OrderStatusCard.tsx` and `BillCard.tsx`.
- **New migration** `20261229000001_takeaway_order_broadcast.sql`. Guests cannot read take-away orders in the
  database, so dine-in's subscription would send them nothing. A trigger sends an empty "changed" message on a
  channel named after the order's random id, and the page reads the order again through the API.
  **It must be applied to the live database before this is deployed.** Without it the page still updates, but only
  every 15 s.

## Results

| Check | Result |
| --- | --- |
| Unit and API tests (Jest) | 397 of 397 passed (67 suites) |
| Browser tests (Playwright) | 53 of 53 passed; the earlier 52 also passed twice in a row |
| Type check, lint, production build | passed (lint has React hook warnings) |

The new checks: the database message reaches a signed-out listener and carries no order data; each take-away
status change and a cancellation appear within 4 s; dine-in still updates within 4 s (8 repeats); the existing
take-away walk-through at 360 and 320 px in English and Burmese now includes the confirmation and tracker.

## Differences that remain
- No rating after a take-away order. The database only accepts ratings for orders with a table session, so this
  needs its own change.
- Take-away is paid first, so there is no "payment successful" hand-off to a rating page.
- A dine-in order changed in the first seconds after its page opens can show up only at the 15 s fallback,
  while the database change feed starts. This is existing behaviour.
- "Completed" wraps under the last step at 360 px in English, in both order types.
- Dine-in still crashes when a dish on an open bill has been made unavailable. Not part of this change.

## Screenshots
`<dine-in|takeaway>-<step>-<width>-<language>.png`, at 360 and 320 px in English and Burmese:
`1-confirmation`, `2-tracker-pending`, `3-tracker-preparing`, `4-tracker-ready`.
