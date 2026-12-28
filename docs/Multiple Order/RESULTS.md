# Multiple orders per table: results (24 Dec 2026)

**Result: the feature works locally. It is not ready to rebase onto development.**

| Check | Result |
|---|---|
| Browser steps | 22 of 22 checks pass, no page errors |
| Automated tests (Jest) | 195 of 195 pass, after the two setup fixes below |
| Production build | Succeeds |

## Setup fixes, made only in the temporary copy
- The test helper's password `test-password-123` breaks the uppercase rule in `supabase/config.toml`, so most database tests fail until it is changed. The repo still needs this fix.
- Four staff invite tests failed until a local mail service was running. They passed on the rerun.

## Problems to solve before the rebase
1. **Migration number clash.** `20261223000000` is also used by `add_menu_item_special_date` on main.
   - Both files on a fresh database: setup fails with a duplicate key error.
   - A database that already has the bill migration: `special_date` is skipped, then the burger migration fails.
   - Renumbered to `20261224000000` in the temporary copy, it applied cleanly after development's migrations and the bill tests passed.
2. **Two competing designs.** Development's `add_order_to_session()` (`aa993c1`) creates orders with no bill. With both installed, paying the first order freed the table while the second was still unpaid, and one of development's tests failed.
