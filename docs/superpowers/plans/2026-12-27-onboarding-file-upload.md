# Plan: onboard a new restaurant from one Excel file

Status: proposal, nothing implemented. Based on `development` at `a8def2d`.

## 1. Goal

A system admin (`super_admin`) uploads one `.xlsx` file, checks a preview and confirms. The
restaurant, its menu, tables and staff invitations are created together, or nothing is. Each person
sets their own password from an email and can then work, with no further approval step.

No one other than `super_admin` can see the page or call its API.

## 2. Prerequisite: tighten account permissions

Bulk-creating privileged accounts must wait for a separate hardening change to how roles and
restaurant membership are assigned and protected. Its details are tracked privately and are not part
of this document.

Outcome required before this feature ships:

- A user's role and restaurant are set only by trusted server code or checked database functions.
- Invitation records are readable and writable only by those who manage that restaurant, or by the
  server.
- Existing accounts have been reviewed.
- Automated permission tests cover the above.

## 3. Main decisions

| Topic | Decision | Why / rejected |
|---|---|---|
| Who | `super_admin` only, checked in the page, every API route and the database function. | "System admin" means this existing role. No new role. |
| Library | `read-excel-file` (MIT), server side, exact version pinned. | `xlsx` on npm (0.18.5) has high-severity advisories. `exceljs` 4.4.0 pulls in dependencies with advisories and was last released in 2023. |
| Atomicity | One Postgres function, `import_restaurant(payload jsonb, actor uuid)`, executable by `service_role` only. | Separate API calls can leave half a restaurant. |
| Accounts | The function records invitations. Emails are sent after the commit and can be resent. | Supabase Auth cannot join a database transaction. |
| Approval | The upload is the approval. | A new restaurant has no owner yet who could approve. |
| Passwords | Never in the file. | They would travel in a spreadsheet. |
| Scope | Creates new restaurants only. No update or merge. | Keeps "a bad file creates nothing" simple. |
| Images | Later phase. | See section 8. |

## 4. Workbook

Row 1 holds the column headers. `*` means required. Unknown sheets are ignored; unknown or missing
columns are errors. Headers stay in English; cell text may be English or Burmese as described.

| Sheet | Columns | Rules |
|---|---|---|
| `Instructions` | none | How to fill in each sheet; template version. |
| `Restaurant` (one row) | `name*`, `email*`, `phone`, `address`, `description`, `tax_percent`, `default_language` | `tax_percent` 0 to 100 with up to two decimals, stored as a fraction. `default_language` is `en` (default) or `my`. |
| `Categories` | `name*`, `name_my`, `sort_order` | `name` up to 50 characters, unique ignoring case. `name_my` up to 100. |
| `MenuItems` | `category*`, `name*`, `name_my`, `price*`, `description`, `description_my`, `available`, `sort_order` | `category` must match a `Categories.name`. `name` up to 100, unique in its category. `name_my` up to 200. `description` up to 500, `description_my` up to 1000. `price` in kyat, above 0 and at most 100,000, up to two decimals. `available` is yes (default) or no. |
| `Staff` | `email*`, `full_name*`, `role*`, `phone` | `role` is owner, manager, cashier, waiter or kitchen. At least one owner. Email unique in the file and not already registered. |
| `Tables` (proposed) | `table_number*`, `name`, `capacity` | Positive whole numbers, number unique, capacity defaults to 4. |

Notes:

- `Staff` covers every role. "Staff" in the request is read as waiter and kitchen.
- `Tables` goes beyond the request. Without tables there are no QR codes, so guests cannot order.
- Warn, without blocking, if there is no cashier, waiter or kitchen user.
- Burmese columns are optional. An empty cell shows the English text, as in the app today. They are
  stored in `translations` as `{"my": {"name": …, "description": …}}`.
- Numbers may be typed with Myanmar digits; reuse the parser in
  `packages/shared/src/utils/localeFormat.ts`.
- The restaurant name has no Burmese column because the app does not translate it.

Limits: `.xlsx` only, 1 MB, 50 categories, 500 items, 200 tables, 50 staff. Reject `.xls` and
`.xlsm`. Trim all text. Reject formula cells. Put the template in `apps/web/public/templates/` with
drop-downs for role, language and yes/no, and one example row per sheet. Example rows use
`example.com`, which the validator rejects.

## 5. Flow and API

Page `/super-admin/onboard`: download template, choose file, preview, confirm, result.

| Route | Does |
|---|---|
| `POST /api/admin/onboarding/preview` | Parses and validates. Writes nothing. Returns counts, rows, errors, warnings and the file's SHA-256. |
| `POST /api/admin/onboarding/commit` | Takes the file again and the hash. Validates again, calls the function, then sends invitations. |
| `POST /api/admin/onboarding/{importId}/resend` | Resends failed or expired invitations. |

The file is not stored. Errors are `{ sheet, row, column, code }`, all collected in one pass, and
downloadable as CSV with cells starting `= + - @` escaped. Confirm stays disabled while any error
remains.

Code layout, following the existing service pattern:

- `packages/shared/src/validators/onboarding.ts`: Zod schemas. Reuse `MAX_ITEM_PRICE` and the menu
  and table limits so upload and manual entry cannot drift apart.
- `apps/web/lib/onboarding/`: `parseWorkbook` (cells to raw rows), `validateWorkbook` (pure),
  `importRestaurant` (service).
- Routes stay thin and use the `ok` / `err` response helpers.

All screen text and error messages go into `apps/web/messages/en.json` and `my.json`, keyed by error
code. Burmese wording needs a developer's check.

## 6. Database

New migration:

- `restaurant_imports(id, restaurant_id, uploaded_by, file_sha256 UNIQUE, counts jsonb, created_at)`.
  The unique hash stops a double click or retry creating a second restaurant.
- `invites`: add `import_id`, `full_name`, `phone`, `send_status`, `sent_at`, `send_error`.
- A unique index on `lower(email)` for open invitations.
- `import_restaurant(...)`: `SECURITY DEFINER`, fixed `search_path`, execution revoked from `PUBLIC`,
  `anon` and `authenticated`. Checks the actor is an active super admin, inserts everything and raises
  on any conflict so that all of it rolls back.
- Row-level security on `restaurant_imports`: super admin read only.

The app already builds table QR codes from restaurant and table number.

## 7. Staff accounts

1. The import stores one pending invitation per staff row.
2. The server sends each invitation email and records the result.
3. The person opens the link, confirms name and phone and sets a password.
4. The server matches the signed-in email to an open, unexpired invitation and creates the profile
   with the role and restaurant from that record.

Needed alongside:

- **User lookup.** Five staff routes read only the first page of users (50 by default), so people
  beyond it are missed. Look up by invitation or profile ID instead.
- **Email delivery.** Set up custom SMTP and check its hourly limit against 50 invitations. Set
  `NEXT_PUBLIC_APP_URL` and the redirect allow list. Send in small batches within the function time
  limit; unsent rows stay resendable.
- **Email text.** `supabase/templates/invite.html` is already bilingual, but the live template is set
  by hand in the Supabase dashboard.
- One email can belong to one restaurant only.

## 8. Images (later phase)

Pictures embedded in cells are unreliable to read, and fetching image URLs from the server allows
server-side request forgery. Add `image_file` and `logo_file` columns, let the admin pick the files
with the workbook, check in the preview that each name has a file, and upload from the browser to the
`menu-images` and `restaurant-logos` buckets after the import. A failed image does not undo the
import. Until then, owners add images on the Menu tab.

## 9. Tests

| Level | Cases |
|---|---|
| Unit | Every rule in section 4; several errors in one file; missing sheet or column; numbers typed as text or in Myanmar digits; price 100,000 accepted and 100,000.01 refused; blank rows; the template passes its own parser. |
| Database | Nothing is saved after a late failure; duplicate hash; duplicate email; function refused to everyone but the server. |
| Permissions | The outcomes in section 2. |
| API | 401 and 403 by role; size and type limits; file changed between preview and confirm; a failed email keeps the data and marks the row. |
| End to end | Download template, preview with errors, fix, confirm, owner accepts from Mailpit, signs in, guest orders from table 1 in Burmese and English. |

## 10. Delivery order

1. Account permission hardening (section 2). Ships on its own, first.
2. Template, parser, validator, migration, routes and page.
3. Invitations, resend and the user lookup fix.
4. Images.

Each step: branch, review, local tests, migrate, then deploy.

## 11. Open questions

1. Keep the `Tables` sheet? (Proposed: yes, optional.)
2. Should the restaurant be live at once, or inactive until the first owner accepts? (Proposed: live
   at once.)
3. Images in the first release? (Proposed: no.)
4. Which email service, and what is its sending limit?
5. Is updating an existing restaurant by upload ever needed?
6. Must one person work at several restaurants? That needs a membership table.
7. Should Burmese names be required when `default_language` is `my`? (Proposed: warn only.)

## 12. Not verified

`read-excel-file` has not been run in this codebase, including formula detection and how it handles a
small file that expands to a very large one. Live Supabase sign-up, email and redirect settings were
not read.
