# Guest menu layout restored: test results

Branch `feature/restore-guest-menu-layout`, run on the local database.

The layout changed in `6496dad` (mobile-first guest screens). This branch restores the menu layout
from `161f90b`, the last `main` before that work.

## Restored

- Dishes as cards, picture on the left, price and controls beside it, remark field inside the card.
- Sticky header with the cart count, with the category shortcuts under it.
- Original button, shortcut and spacing sizes. The small buttons keep a larger invisible tap area.

## Kept from later work

- The one-line cart bar and order sheet with "Back to menu". The original had a tall fixed footer
  with "Place Order". The bar was designed separately and is not part of the menu list layout.
- Take-away, the dine in / take away choice, live status, remarks, Sold out, loading and error states.

## Choices where old layout and new features met

- A sold-out card shows the label (and "Remove" if it is in the order) where Add would be.
- At 320 px the header spacing is slightly tighter, so the restaurant name stays on two lines.
- The category shortcuts no longer highlight the section being read; the original did not.

Other guest screens (tracker, confirmation, payment) are unchanged.

## Results

| Check | Result |
|---|---|
| Build, type check, lint | passed |
| Unit, database, API and access-rule tests | 424 of 424 |
| Browser tests | 57 of 57, including 10 guest regression checks |

The menu layout checks now accept targets from 24 px, because the original buttons are about 28 px,
and check that Add still takes a tap just above its visible edge.

## Screenshots

`1-original` (before mobile-first), `2-before` (current `development`), `3-after` (this branch), for
360 and 320 px, English and Burmese, dine-in and take-away. `-chosen` has a dish with a remark.

## To release

No new database change for the layout. `development` also holds Sold out, so
`20261230000000_menu_item_sold_out.sql` must be on the live database **before** any deploy.
