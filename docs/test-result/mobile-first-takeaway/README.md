# Mobile-first UI with take-away: test summary

Branch `feature/mobile-first-uiux` after merging `development` (`161f90b`, take-away), tested on 2026-12-29
against a **local** Supabase database and a local production build. Nothing was merged into `development` or
`main`, deployed, or changed in the live database.

## Results

| Check | Result |
| --- | --- |
| Unit and API tests (Jest) | 396 of 396 passed (67 suites) |
| Browser tests (Playwright, Chromium) | 50 of 50 passed, in two runs in a row on a freshly reset database |
| Type check, lint, production build | passed (lint has React hook warnings) |

| Browser spec | Tests | What it covers |
| --- | --- | --- |
| `e2e/guest-regression.spec.ts` | 10 | The 10 guest checks G1–G10, including a remark on each dish |
| `e2e/takeaway.spec.ts` | 6 | G11: choice → menu → sheet → name and remarks → cashier → kitchen → hand-over, at 360 and 320 px in English and Burmese; refund due; failed status load |
| `e2e/cart.spec.ts` | 5 | One-line bar, Back to menu / X / tap outside / phone Back, remarks, no double order |
| `e2e/layout.spec.ts` | 16 | Guest, sign-in and staff screens: no sideways scrolling, overlap, clipped text or controls under 44 px |
| `e2e/states.spec.ts` | 9 | Skeleton while loading; "Try again" after a failed load |
| `e2e/staff-flow.spec.ts` | 1 | Dine-in order through kitchen, waiter, cashier and manager |
| `e2e/pwa.spec.ts`, `e2e/smoke.spec.ts` | 3 | Existing tests |

## How the merge was resolved
- Both branches had a `components/menu/CustomerMenu.tsx`. The mobile-first one is the base, with take-away added:
  the dine-in or take-away choice, the take-away order call, no table lookup, and the optional name in the cart sheet.
- Kitchen and waiter keep the take-away filters and the new "failed load" handling.
- Both sets of new English and Burmese wording are kept.

## Brought up to the mobile-first rules
- Take-away status page: skeleton while loading, and "Try again" if it cannot load.
- Cashier take-away panel: skeleton, "Try again" and "may be out of date" instead of silently disappearing;
  a lost connection during a payment no longer leaves the buttons disabled.

## Faults found and fixed
1. The Burmese pick-up number overlapped the status text.
2. At 320 px the name field pushed the second dish's remark out of view; with a keyboard open the dish list could
   shrink to nothing.

The layout check did not catch either one by itself; the first was seen in the screenshots. The take-away spec now
checks the height of the dish list.

## Test changes
- `openMenu` now taps **Dine in**, because a table with no open bill is asked first.
- The "tap outside" check waits for the sheet to finish opening. It tapped within 2 ms, before the dialog listens
  for outside taps, and failed about 1 run in 10.

## Not done
- Testing on real phones or a real kitchen tablet, and a native Burmese reader's check of the wording.
- The cashier take-away panel's own failed-load message has no dedicated browser test.

## Screenshots
`<screen>-<width>-<language>.png`; the kitchen is `09-kitchen-768-<language>.png`.

| Files | Screen |
| --- | --- |
| `01-choice` | Dine in or take away |
| `02-dine-in-menu`, `03-dine-in-sheet`, `04-dine-in-confirmation` | Dine-in |
| `05-takeaway-menu`, `06-takeaway-sheet`, `07-pay-at-counter` | Take-away order |
| `08-cashier-to-pay`, `09-kitchen`, `10-ready`, `11-cashier-ready` | Payment, cooking and pick-up |
