# Reports: test results

Branch `feature/reports`, run on the local database.

| Check | Result |
|---|---|
| Type check, production build | passed |
| Unit, database, API and access-rule tests | 479 of 479 (73 suites) |
| Browser tests | 62 of 62, including the guest regression, Sold out and take-away checks |
| Phones | 360 and 320 px, English and Burmese: dashboards pictured, Reports also layout-checked |

Pictures are named `width-language-role-step.png`.

## Before deploying

Apply `supabase/migrations/20261231000000_sales_report.sql` first. Without it the Reports screens
show "Couldn't load". The migration only adds a function and two indexes.
