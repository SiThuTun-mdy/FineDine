# Localization test screenshots

Local test run of `feature/localization` (code at `a8026f7`) on 2026-12-27: production build against a local Supabase with all migrations applied. All data is local test data.
`my` = Burmese, `en` = English.

| File | Shows |
|---|---|
| [01-owner-menu-my.png](01-owner-menu-my.png) | Owner: menu management after switching the default language to Burmese |
| [02-owner-tables-my.png](02-owner-tables-my.png) | Owner: table added using Myanmar digits |
| [03-guest-menu-my.png](03-guest-menu-my.png) | Guest: menu, kyat prices, English fallback for untranslated dishes |
| [04-guest-cart-my.png](04-guest-cart-my.png) | Guest: cart with a Burmese note |
| [05-guest-order-confirmed-my.png](05-guest-order-confirmed-my.png) | Guest: order confirmation |
| [06-guest-order-tracker-my.png](06-guest-order-tracker-my.png) | Guest: order tracker |
| [07-guest-order-confirmed-en.png](07-guest-order-confirmed-en.png) | Guest: second order, in English |
| [08-guest-order-tracker-en.png](08-guest-order-tracker-en.png) | Guest: tracker with both orders on one bill |
| [09-kitchen-new-orders-my.png](09-kitchen-new-orders-my.png) | Kitchen: new orders |
| [10-kitchen-accepted-my.png](10-kitchen-accepted-my.png) | Kitchen: orders accepted |
| [11-kitchen-preparing-my.png](11-kitchen-preparing-my.png) | Kitchen: orders being cooked |
| [12-kitchen-all-ready-my.png](12-kitchen-all-ready-my.png) | Kitchen: all orders ready |
| [13-cashier-bills-my.png](13-cashier-bills-my.png) | Cashier: bill waiting for payment |
| [14-cashier-discount-my.png](14-cashier-discount-my.png) | Cashier: discount typed in Myanmar digits |
| [15-cashier-paid-my.png](15-cashier-paid-my.png) | Cashier: payment recorded |
| [16-cashier-refunded-my.png](16-cashier-refunded-my.png) | Cashier: payment refunded |
| [17-staff-after-payment-my.png](17-staff-after-payment-my.png) | Waiter: tables after payment |
| [18-staff-tables-free-my.png](18-staff-tables-free-my.png) | Waiter: all tables free at the end |
| [19-manager-dashboard-my.png](19-manager-dashboard-my.png) | Manager: dashboard and top dishes |
| [20-manager-order-detail-my.png](20-manager-order-detail-my.png) | Manager: order detail |
| [21-guest-receipt-my.png](21-guest-receipt-my.png) | Guest: receipt and rating form |
| [22-guest-sold-out-error-my.png](22-guest-sold-out-error-my.png) | Guest: order refused because a dish sold out |

## Display problems seen (not fixed)

- 02: table status shows `AVAILABLE` in English on the Burmese owner screen.
- 01: the "Saved" note stays in English after switching the default language to Burmese; the Today's Special list shows the old English names until reload.
- 21: the rating submit button spills past its card.
- 22: the sold-out error does not name the dish.
- The dialog close button's screen reader label stays "Close" (not visible in screenshots).

Where the header appears part-way down a full-page screenshot (01, 20), that is how the capture was taken, not how the screen looks.
