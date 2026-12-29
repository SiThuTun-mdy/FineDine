# Take-away orders

Status: reviewed with Opus; its findings are folded in below. Branch `feature/takeaway`, based on `main` at `2cdb70e`.

## Request

1. Customer scans the QR code.
2. The app asks: dine in or take away.
3. Dine in: the existing flow, menu with the table number from the QR code.
4. Take away: the menu without a table.
5. A take-away order must be paid before it reaches the kitchen.

## Research

- A QR code opens `/{restaurantId}/{tableNumber}`. The page reads the menu and orders with the
  anonymous client and calls `create_order_with_session`.
- `orders.table_id` is `NOT NULL`. `bills` and `order_sessions` are per table, and guests can read
  orders only through an `ACTIVE`/`CLOSED` session of an active table.
- Payment is taken by staff at the counter (`process_payment`: cash, card, digital wallet). There is
  no online payment gateway. `process_payment` needs every order on the bill to be served and then
  completes it, which is the opposite order from "pay first".
- The kitchen lists orders in `PENDING`, `ACCEPTED`, `PREPARING`, whatever their payment.
- Kitchen, cashier, manager, staff, order detail and the guest receipt pages all read
  `order.table.table_number`.

## Design

### Payment

"Pay first" means **pay at the counter**: the guest orders on their phone, gets a pick-up number and
pays the cashier. Only then does the kitchen see the order. Online payment is out of scope.

### Data (one migration)

- `orders.order_type`: `DINE_IN` (default) or `TAKEAWAY`.
- `orders.table_id` becomes nullable. Check: take-away has no table, dine-in has one.
- `orders.pickup_number`: per restaurant, restarts each day (Asia/Yangon), from a counter table that
  only the database functions can touch.
- Take-away orders have no bill and no table session.

A virtual "take-away table" was rejected: it would share one bill between unrelated customers and
show up in table management, QR codes and exports.

### Database rules

- `create_takeaway_order(restaurant, name, items)`: guests allowed; the restaurant must be active;
  at least one item, quantities 1-99, items available and of that restaurant; prices from the
  database; assigns the pick-up number.
- `pay_takeaway_order(order, amount, tax, discount, method, ...)`: same roles and amount checks as
  `process_payment`; only an unpaid, `PENDING` take-away order. Marks it `PAID`, keeps it `PENDING`.
- A table constraint, holding on every path: a take-away order can be other than `PENDING` or
  `CANCELLED` only if it is `PAID` (or `COMPLETED` and later refunded). A second one fixes the shape:
  take-away has no table, session or bill and has a pick-up number.
- **Direct writes are removed**: signed-in accounts lose `INSERT`/`UPDATE` on `orders`,
  `order_items` and `payments`, and the matching policies are dropped. Without this any account could
  mark an order `PAID`. The app only writes through database functions.
- Refunding a take-away order that is not yet collected cancels it in the same `UPDATE`.
- `update_order_status`: a cashier may only hand over a paid `READY` take-away order, or cancel an
  unpaid `PENDING` one.
- Kitchen staff cannot read unpaid take-away orders (row policy, not only the screen's filter).
- New and replaced functions set `search_path = ''`; execute rights are granted explicitly; the
  counter table has row security and no client access.
- Limits on guest orders: 50 lines, name 60 and note 200 characters, and 30 unpaid take-away orders
  per restaurant per hour.

`create_order_with_session` and `process_payment` are unchanged.

### Guest screens

- `/{restaurantId}/{tableNumber}` asks "Dine in or Take away" first. It does not ask when the table
  already has an open bill.
- The guest menu middleware also treats `/takeaway` as public.
- `/{restaurantId}/takeaway`: the same menu, no table, optional name. Also usable as a counter QR.
- `/order/takeaway/{orderId}`: pick-up number, total, and status (pay at the counter, waiting,
  preparing, ready, collected, cancelled). It refreshes every few seconds.

Guests read a take-away order only through `GET /api/public/takeaway/{orderId}` (server key, one order
by its random id, no other guest's data). No new anonymous database policy, so take-away orders cannot
be listed.

### Staff screens

- Cashier: "Take away to pay" (with pick-up number; pay or cancel), "Ready for pick-up" (hand over),
  and "Cancelled but paid" (refund due). Recent payments show "Take away" instead of a table.
- Kitchen: paid take-away orders only, labelled "Take away #N".
- Manager, staff, order detail: label "Take away #N" where a table number was shown. Unpaid
  take-away is left out of active and waiter lists; paid take-away counts as revenue.
- Top dishes ignores unpaid take-away orders.
- All new text in English and Burmese.

## Not included

Online payment; rating a take-away order; pick-up times; a setting to turn take-away off per
restaurant; printed slips; expiring unpaid orders (the cashier list shows the last 24 hours, with the date;
"cancelled but paid" has no time limit).

## Open questions

1. Is paying at the counter right, or is online payment (e.g. KBZPay) required?
2. Should each restaurant be able to switch take-away off? (Now always on.)
3. Should unpaid orders be cancelled automatically, and after how long?

## Tests

- Database: create rules; unpaid cannot advance by any path; payment amount and role checks; paid
  order advances; refund cancels; guests cannot list take-away orders; dine-in unchanged.
- API: public take-away read; payment route picks the right function; cashier hand-over.
- Browser: scan, choose take away, order, pay as cashier, cook, hand over; dine-in still works.
