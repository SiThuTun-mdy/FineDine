# Sold out: test results

Branch `feature/sold-out`, run on the local database.

## Sold out and Unavailable

| | Sold out (new) | Unavailable (existing) |
|---|---|---|
| Guest menu | Shown greyed with a "Sold out" label | Hidden |
| Ordering | Refused by the database | Refused by the database |
| Order already placed | Dish name stays | Guest tracker crashes (open bug, not fixed here) |
| Set by | Manager or owner, "Sold out dishes" card | Owner's menu management |

A dish stays sold out until someone switches it back. A guest whose menu is already open sees the
change when they try to order, or when the page reloads.

## Migration

`supabase/migrations/20261230000000_menu_item_sold_out.sql` adds `menu_items.is_sold_out` and a
trigger on `order_items` that refuses sold-out dishes. **Apply it before deploying this code**:
the guest menu reads the new column and will not load without it.

## Results

| Check | Result |
|---|---|
| Build, type check, lint | passed |
| Unit, database, API and access-rule tests | 424 of 424 (69 suites) |
| Browser tests | 57 of 57, including 10 guest regression checks |

What the new tests cover:

- Dine-in and take-away orders for a sold-out dish are refused when called directly as an anonymous
  guest, and leave no order, bill or session behind.
- Manager and owner can switch it; cashier, waiter, kitchen staff and guests cannot.
- A dish added to the cart before it sold out: the order is refused, the line is marked and can be
  removed, and remarks on the other dishes are kept.
- A dish on an open bill still shows on the guest's confirmation and tracker.
- 360 and 320 px, English and Burmese.

The layout check of the tracker allows its existing "View Order Confirmed" text link, which is
shorter than a button.

## Screenshots

Named `<width>-<language>-<step>`: `1-manager`, `2-…-refused`, `3-…-menu`, `4-confirmation`,
`5-tracker`.
