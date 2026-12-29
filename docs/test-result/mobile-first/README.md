# Mobile-first UI: test summary

Branch `feature/mobile-first-uiux`, tested on 2026-12-29 against a **local** Supabase database and a local
production build. Nothing was merged, deployed or changed in the live database.

## Results

| Check | Result |
| --- | --- |
| Unit and API tests (Jest) | 376 of 376 passed (64 suites) |
| Type check, lint, production build | passed |
| Browser tests (Playwright, Chromium) | 44 of 44 passed, in two runs in a row |

| Browser spec | Tests | What it covers |
| --- | --- | --- |
| `e2e/guest-regression.spec.ts` | 10 | G1–G10 from the plan: item remarks reach the kitchen and manager, totals, specials, categories, availability, language, table, failed order, open bill, rating |
| `e2e/cart.spec.ts` | 5 | One-line bar, Back to menu / X / tap outside / phone Back, remark edited in the sheet, last dish removed, no double order |
| `e2e/layout.spec.ts` | 16 | No sideways scrolling, overlap, clipped text or controls under 44 px. Guest and sign-in screens at 360 and 320 px; waiter, cashier, manager, owner, super admin at 360 and 320 px; kitchen at 768 and 1024 px; all in English and Burmese |
| `e2e/states.spec.ts` | 9 | A slow load shows a skeleton; a failed load shows "Try again" and never an empty-state message |
| `e2e/staff-flow.spec.ts` | 1 | Kitchen cooks the order, waiter opens the QR code, cashier takes payment, manager opens the order |
| `e2e/pwa.spec.ts`, `e2e/smoke.spec.ts` | 3 | Existing tests |

`G11` in the plan (take-away) does not apply: take-away is not on this branch.

### Before the change
- G1–G10: 10 of 10 passed on the old screens, so they are a like-for-like baseline.
- Layout check: all 16 failed (14 on layout, 2 on mistakes in the test itself, since fixed). The main faults
  were small buttons on every screen, clipped staff emails and a clipped Burmese "Reject" in the kitchen.

### Faults found and fixed during testing
1. Ordering from the new sheet stayed on the menu instead of opening the confirmation.
2. The kitchen's reject pop-up had a 20 px close button.
3. "Back to menu" was hard to read after a tap.
4. The browser tests shared one database but ran side by side; `playwright.config.ts` now runs them one at a time.

## What changed for users
- Menu: rows with a larger picture and buttons, category shortcuts that stay on screen and mark the current one.
- Cart: a one-line bar; the order, remarks, total and **Place Order** are in a sheet, so ordering takes one more tap.
- Every main screen shows a skeleton while loading. A failed load says so and offers **Try again**.
- A dropped connection no longer shows "Restaurant not found", and a failed tax-rate load no longer bills at 0 %.
- Buttons, inputs, tabs and star ratings are at least 44 px; long names and emails wrap.

## Not done
- Testing on real phones or a real kitchen tablet (phase 5). Screenshots are from desktop Chromium.
- A native Burmese reader has not checked the new wording (`state`, new `menu` and `rating` keys in `my.json`).
- Item detail sheet and menu search (from the options document).
- Planned building blocks not made: `loading.tsx` per route group, `EmptyState`, `AsyncView`. Pages use `useLoad`
  with the skeleton and error components instead.
- The language and install buttons stay in the header below 360 px; they fit, so they were not moved into the menu.
- Only the cashier and manager pop-ups use the new bottom sheet. Kitchen, waiter, owner and super admin keep their
  own pop-ups.
- Not covered by the layout check: accept-invite, reset password, Excel upload, the two manual pages, and the
  owner's and super admin's edit, invite, approve and delete pop-ups, and the refund pop-up.
- The waiter's QR pop-up still says "Table" in English in Burmese mode (unchanged by this work).

## Run it again
```bash
npx supabase start && npm run build && npx playwright test --trace off
```
`apps/web/.env.local` must point at the local Supabase. The tests delete orders, so they refuse any other database.
`e2e/layout.spec.ts` creates a local-only super admin account.

## Screenshots
File names are `<screen>-<width>-<language>.png`.

| Files | Screen |
| --- | --- |
| `01-menu`, `02-menu-chosen` | Guest menu, and with dishes and the one-line bar |
| `03-order-sheet` | The order sheet |
| `04-confirmation`, `05-bill-tracker`, `06-rating`, `07-sign-in` | Confirmation, open bill, rating, sign-in |
| `08-loading-skeleton`, `09-load-failed` | Loading and failed load |
| `10-*`, `11-payment-sheet` | Staff screens and the cashier's payment sheet |
