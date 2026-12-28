# Multiple orders per table: test case

**Under test:** `feature/multiple-order` (uncommitted work on top of `54e3458`), migration `20261223000000_multiple_orders_per_bill.sql`.
**Where:** a temporary local Supabase in Docker, with a production build of the app. Never the live database.
**Data:** one restaurant with 10% tax, Test Burger at $12.50, two tables, and kitchen, cashier and waiter accounts.

| # | Step | Expected | Screenshot |
|---|---|---|---|
| 1 | Guest 1 orders 1 burger at table 1, then taps **Order more** | The menu says new orders join the current bill | `1-order-more.png` |
| 2 | Guest 2 orders 2 burgers from another phone at table 1 | Both orders are on one bill, each with its own session | |
| 3 | Kitchen opens its dashboard | Two separate tickets for table 1 | `2-kitchen.png` |
| 4 | Kitchen makes order 1 ready and starts cooking order 2 | Each order has its own status; the bill total is $41.25 | `3-tracker.png` |
| 5 | Cashier opens the bill while order 2 is cooking | Payment is blocked | `4-cashier-blocked.png` |
| 6 | Kitchen makes order 2 ready | Payment unlocks without a reload; staff see 1 bill with 2 orders | `5-staff.png`, `6-cashier-ready.png` |
| 7 | Cashier takes cash once | One payment of $41.25; both orders completed and paid; bill is `PAID` | |
| 8 | Guest 1's phone | Goes to the success page, showing the whole bill | `7-success.png` |
| 9 | Guest 1 orders again | A new bill opens with only the new order | `8-new-bill.png` |
| 10 | Two orders at table 2, then the waiter releases it | Both orders cancelled, bill is `VOID`, table 1 unchanged | |

`browser-test.js` runs these steps. It needs `S` (output folder containing `screenshots/`), `ENVF` (env file for the local stack), `EXE` (Chromium path) and `NODE_PATH`. It refuses any database except `http://127.0.0.1:55321`, and expects the app on port 55441.
