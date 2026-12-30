# Sales reports

Owners and managers open `/owner/reports` or `/manager/reports` from their dashboard.

```mermaid
sequenceDiagram
    participant S as Reports screen
    participant A as /api/restaurants/[id]/reports
    participant D as get_sales_report()
    S->>A: from, to, group
    A->>A: signed in, role, own restaurant, active, valid period
    A->>D: rpc, as the signed-in user
    D->>D: role and restaurant check, row policies apply
    D-->>A: one JSON report
    A-->>S: figures
    Note over S: If the period includes today, reload on payment<br/>and order changes, and every 60 seconds
    S->>A: /export (owner and super admin only)
    A-->>S: .xlsx
```

## Who may do what

| Action | Super admin | Owner | Manager | Others |
| --- | --- | --- | --- | --- |
| View (`/reports`) | any restaurant (API only) | own | own | no |
| Export (`/reports/export`) | any restaurant (API only) | own | no | no |

The rule is applied three times: in the database function and row policies, in the two routes, and
in the screen (middleware keeps other roles out, and managers get no Export button).

## How figures are counted

- Sales by `payments.created_at`, refunds by `payments.updated_at`, as calendar days in
  `Asia/Yangon`. Weeks start on Monday.
- `total_amount` includes tax and has the discount taken off. `payments.amount` is not used.
- A dine-in payment covers the non-cancelled orders on its bill. A take-away payment covers its
  order.
- Peak hours, busy days and Needs attention go by the order's creation time.
- Item and category names are the current ones. Only the price is kept from the time of sale.

## Where it lives

| Part | File |
| --- | --- |
| Figures | `supabase/migrations/20261231000000_sales_report.sql` |
| Routes | `apps/web/app/api/restaurants/[restaurantId]/reports/` |
| Checks, lookup, spreadsheet | `apps/web/lib/services/report*.ts` |
| Screen | `apps/web/components/reports/` |
| Tests | `tests/db/*sales-report*`, `tests/api/reports-route.test.ts`, `tests/services/reportPeriods.test.ts`, `e2e/reports.spec.ts` |
