# Reports for owner and manager

Status: done on `feature/reports`, not merged or deployed. See `docs/workflows/reports.md` and
`docs/test-result/reports/README.md`. Built on `development` at `1de6922`, with the recommended
answer to each decision below. The research that follows was done before building, on `2b35078`.

## Request

A Reports screen for the restaurant owner and the manager.

Spec: `feature-spec.md` asks for daily, weekly and monthly sales, popular items and peak hours.
Its permission matrix says:

| Action | Super admin | Owner | Manager | Others |
| --- | --- | --- | --- | --- |
| View sales reports and popular items | any restaurant | own | own | no |
| Export reports | any restaurant | own | no | no |

## Research

### Data available

| Area | Source | Useful for |
| --- | --- | --- |
| Payments | `payments`: `total_amount`, `tax_amount`, `discount_amount`, `payment_method`, `payment_status`, `processed_by`, `created_at`, `updated_at`, `bill_id`, `order_id` | money taken, tax, discounts, refunds, method, cashier |
| Orders | `orders`: `order_type`, `status`, `payment_status`, `table_id`, `bill_id`, `pickup_number`, `created_at` | counts, peak hours, cancellations |
| Order lines | `order_items`: `menu_item_id`, `quantity`, `unit_price` (price at order time), `special_instructions` | items sold |
| Menu | `menu_items`, `categories` | item and category names |
| Tables | `tables`, `bills` (`created_at`, `closed_at`, `status`) | sales and bills per table, time from first order to payment |
| Take-away | `orders.order_type = 'TAKEAWAY'`, paid before cooking, no bill | dine-in and take-away split |
| Ratings | `order_ratings` | not in this plan |

### How money is recorded

- Dine-in: one payment settles the whole bill (`process_payment`). `payments.order_id` is only the
  order it was taken from, so item reports must join through `bill_id`.
- Take-away: one payment per order (`pay_takeaway_order`), with no `bill_id`.
- `total_amount` already includes tax and has the discount taken off. In the current functions
  `amount` equals `total_amount`, despite the column comment. Reports must not use `amount`.
- A refund changes the payment row to `REFUNDED`. There is no `refunded_at`. `updated_at` is the
  refund time, because signed-in users cannot update payments and a payment is refunded once.
- A paid take-away order can still be cancelled without a refund. The money is then still held.
- A dine-in order can reach `COMPLETED` without being paid.

### What exists today

| Screen | Shows | How it counts |
| --- | --- | --- |
| Owner dashboard | all-time revenue, order counts, staff count | sum of `COMPLETED` payments, tax included |
| Manager dashboard | today's revenue, average order, orders | item totals of served orders, no tax, by order time, in the browser's time zone |
| Manager `TopDishesCard` | top 10 this week and month | servings ordered, paid or not |

There is no report screen, date range or export.

### What cannot be reported

- Preparation or serving time: no status history, only `updated_at`.
- Profit: no cost data.
- Why or by whom an order was cancelled: not stored.
- An item's name or category at the time of sale: only the price is kept. Reports use current names.

## Problems found while researching

These exist today. They are not caused by this work. None was reproduced on a running system.

1. **Deleting a table deletes its sales history.** `orders.table_id` is `ON DELETE CASCADE`, and
   `payments.order_id` cascades from orders. The owner's Delete table button calls a plain delete.
   Past reports would lose that money. Suggested fix: refuse the delete when the table has orders
   and offer to deactivate it (`is_active = false`). Recommended before reports are relied on.
2. **Owner "total revenue" is probably wrong after 1,000 payments.** It sums rows in the browser and
   the API returns at most 1,000 (`max_rows` in `supabase/config.toml`; the hosted setting was not
   checked).
3. **Deactivated staff may still read orders and payments** through the API, because those `SELECT`
   policies do not check `profiles.is_active`.

Fixing them is not part of this plan. Each would be its own branch.

## Design

### Definitions

The sales date is when the money was taken (`payments.created_at`). Days are calendar days in
`Asia/Yangon`. Weeks start on Monday.

| Figure | Formula |
| --- | --- |
| Gross sales | `total_amount - tax_amount + discount_amount` |
| Discounts | `discount_amount` |
| Net sales (before tax) | `total_amount - tax_amount` |
| Tax | `tax_amount` |
| Received | `total_amount` |
| Refunds | `total_amount` of `REFUNDED` payments, dated by `updated_at` |
| Received after refunds | Received - Refunds |
| Paid bills | number of payments (one dine-in bill or one take-away order) |
| Average bill | Net sales / Paid bills |

Sales include payments that are `COMPLETED` or `REFUNDED`. A refund counts on the day it was made,
so past days do not change.

Items sold come from the same payments: for dine-in, the non-cancelled orders on the paid bill; for
take-away, the paid order whatever its status. Item amounts are before tax and discount, so their
total equals Gross sales. Payments made before server-side amount checks may not reconcile.

### Screen

Periods: Today, Yesterday, This week, Last week, This month, Last month, custom (366 days at most).
The trend groups by day, week or month.

1. Summary: the figures above.
2. Sales trend.
3. Dine-in and take-away: paid bills and net sales.
4. Payment methods.
5. Items and categories: quantity and amount.
6. Tables: paid bills, net sales, average minutes from first order to payment.
7. Peak hours: orders by hour and by weekday, using order time. Cancelled and unpaid take-away
   orders are left out.
8. Needs attention: cancelled orders (count and value), served but unpaid, paid but cancelled and
   not refunded.

Charts are simple CSS bars with the numbers in text. No chart library, so the stack stays as it is.
Every chart has a table or label a screen reader can read. All text is added to `en.json` and
`my.json`, and money and dates use `useFormat()`.

### Pages

- `/owner/reports` and `/manager/reports`, both rendering one component, `components/reports/`.
- One link in each dashboard header. The dashboards otherwise stay as they are.
- Existing middleware prefixes already cover both paths.

### Data

One new function, `get_sales_report(p_restaurant_id uuid, p_from date, p_to date, p_group text)
returns jsonb`.

**Flag:** this function is not named in the spec documents. It adds no table, enum or role.

Why a database function: totals are not cut off at 1,000 rows, one call returns one consistent
snapshot, and the `Asia/Yangon` grouping lives in one place. Paging rows into JavaScript, as
`topDishesService` does, would grow slower with history.

- `SECURITY INVOKER`, so row policies still apply. Existing policies let owner, manager and super
  admin read what is needed.
- It also refuses callers without `user_has_role('super_admin', 'restaurant_owner', 'manager')` and
  `user_belongs_to_restaurant()`. The second check rejects deactivated staff.
- `REVOKE ALL ... FROM PUBLIC, anon`, then `GRANT EXECUTE ... TO authenticated`.
- New indexes: `payments (restaurant_id, created_at)` and
  `payments (restaurant_id, updated_at) WHERE payment_status = 'REFUNDED'`.

### API

| Route | Roles |
| --- | --- |
| `GET /api/restaurants/[restaurantId]/reports?from=&to=&group=` | super admin, owner, manager (own) |
| `GET /api/restaurants/[restaurantId]/reports/export?from=&to=&group=&locale=` | super admin, owner (own) |

Zod validates the query. Handlers call `lib/services/reportService.ts`. The export is an `.xlsx`
file made with `write-excel-file`, already a dependency. A spreadsheet file keeps Burmese text
readable in Excel. The Export button is hidden for managers and the route returns 403.

### Refreshing

If the period includes today, subscribe to this restaurant's `payments` and `orders` changes,
reload after a short delay, and poll every 60 seconds as a fallback. Both are removed on unmount.
Past periods load once.

## Implementation phases

Each phase ends with passing tests and can be reviewed alone. Write the failing test first.

### 1. Database

- `supabase/migrations/<date>_sales_report.sql`, dated after `20261230000000` (sold-out).
- `tests/db/fn-sales-report.test.ts`: dine-in bill with several orders; take-away; cancelled order
  on a paid bill; discount; refund on a later day; paid then cancelled take-away; a payment just
  before and after midnight in Yangon; more than 1,000 payments; items total equals Gross sales.
- `tests/rls/`: all 7 roles, plus another restaurant's owner, a deactivated manager and a
  signed-out caller.
- Regenerate types: `npm run types:generate`.

### 2. Service and view API

- `packages/shared`: query schema and result types.
- `reportService.ts` and the report route, with route tests.

### 3. Screen

- Shared components, two pages, two header links, both message files.
- Loading, error, empty and stale states, with the existing `useLoad` and state components.
- Phone layout checked at 360 px.

### 4. Export

- Export route, button for owner and super admin, route tests for each role.

### 5. Check and document

- `e2e/reports.spec.ts`: place and pay a dine-in and a take-away order, then check the figures, as
  owner and as manager.
- Run the whole Jest and Playwright suites.
- Add a workflow document and update `docs/workflow.md` and `docs/user-guide.md`.

## Keeping existing features safe

- No change to ordering, payment, kitchen or cashier code, or to any existing function or policy.
- Item remarks (`order_items.special_instructions`) and order notes are not read or written by
  reports. Run `e2e/guest-regression.spec.ts` and the existing order tests in phase 5.
- The dashboards' current figures stay. They will differ from Reports (see the table above), so
  label the report figures clearly, for example "Sales by payment date".
- `TopDishesCard` and its route stay as they are.

### Overlap with `feature/sold-out`

That work is uncommitted and edits both dashboard pages, `en.json`, `my.json` and the shared types,
and adds a migration. Start implementation after it is merged, then branch from or rebase onto the
result. Regenerate `database.ts` after both migrations.

## Decisions for you

The plan assumes the recommended answer in each case.

| Question | Recommended | Alternative |
| --- | --- | --- |
| Which day does a refund count on? | the day of the refund | remove it from the day of sale |
| Can managers export? | no, as the permission matrix says | yes, which changes the matrix |
| Make the old dashboard figures match Reports? | later, separately | change them in this work |
| Fix table deletion first? | yes, on its own branch | accept that deleted tables lose history |
| Does a business day end at midnight? | yes | a later cut-off for late opening |

## Later, not in this plan

Ratings summary, takings per cashier, preparation times (needs a status history table), profit
(needs cost data), and a super admin report across restaurants.
