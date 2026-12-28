# Plan: create and update restaurants from an Excel file

Status: implemented on `feature/onboarding-file-upload`, not merged or deployed. The permission
hardening in section 2 is included in the branch.

Differences from the proposal below:

- The blank template has no example rows; its `Instructions` sheet explains each column. So
  `example.com` addresses are accepted, and the tea shop example uses them.
- Validation rules live in `apps/web/lib/onboarding/`, with the sheet layout and limits in
  `packages/shared`.
- Invitations go through Supabase's built-in email behind an `InvitationMailer` interface.
- A formula is refused when the workbook holds its result, as Excel saves it. A formula with no saved
  result reads as an empty cell.
- Pictures from a failed import are removed. Those left by closing the page during an upload are not.

## 1. Goal

A system admin (`super_admin`) uploads one `.xlsx` file and the image files it names, checks a
preview and confirms. The upload either **creates** a restaurant or **updates** an existing one. The
data changes are applied together, or not at all.

A new restaurant stays offline until an owner accepts the invitation. Each person sets their own
password from an email.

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
| Scope | Create a restaurant, or update an existing one from a file exported from it. | Matching rows by ID avoids duplicates and accidental renames. |
| Go live | Offline until the first owner accepts. | Decided. |
| Images | In the first release, selected together with the workbook. | See section 8. No zip file, so no unpacking code. |
| People | One person belongs to one restaurant. | Decided; matches `profiles.restaurant_id`. |

## 4. Workbook

Row 1 holds the column headers. `*` means required. Unknown sheets are ignored; unknown or missing
columns are errors. Headers stay in English; cell text may be English or Burmese as described.
All sheets below except `Instructions` must be present.

| Sheet | Columns | Rules |
|---|---|---|
| `Instructions` | none | How to fill in each sheet; template version. |
| `Restaurant` (one row) | `name*`, `email*`, `phone`, `address`, `description`, `tax_percent`, `default_language`, `logo_file` | `tax_percent` 0 to 100 with up to two decimals, stored as a fraction. `default_language` is `en` (default) or `my`. |
| `Categories` | `name*`, `name_my`, `sort_order`, `active` | `name` up to 50 characters, unique ignoring case. `name_my` up to 100. |
| `MenuItems` | `category*`, `name*`, `name_my`, `price*`, `description`, `description_my`, `available`, `sort_order`, `image_file` | `category` must match a `Categories.name`. `name` up to 100, unique in its category. `name_my` up to 200. `description` up to 500, `description_my` up to 1000. `price` in kyat, above 0 and at most 100,000, up to two decimals. |
| `Tables` | `table_number*`, `name`, `capacity`, `active` | At least one row. Positive whole numbers, number unique, capacity defaults to 4. |
| `Staff` | `email*`, `full_name*`, `role*`, `phone` | `role` is owner, manager, cashier, waiter or kitchen. At least one owner. Email unique in the file and not in use by another restaurant. |

Rules across sheets:

- **Burmese names are mandatory when `default_language` is `my`**: `name_my` for every category and
  dish. When it is `en` they are optional and an empty cell shows the English text. Burmese
  descriptions are always optional. Stored as `{"my": {"name": …, "description": …}}`.
- `active` and `available` are yes (default) or no.
- Numbers may be typed with Myanmar digits; reuse the parser in
  `packages/shared/src/utils/localeFormat.ts`.
- The restaurant name has no Burmese column because the app does not translate it.
- Warn, without blocking, if there is no cashier, waiter or kitchen user.

Limits: `.xlsx` only, 1 MB, 50 categories, 500 items, 200 tables, 50 staff. Reject `.xls` and
`.xlsm`. Trim all text. Reject formula cells. Put the blank template in
`apps/web/public/templates/` with drop-downs and one example row per sheet. Example rows use
`example.com`, which the validator rejects.

## 5. Flow and API

Page `/super-admin/onboard`: choose "new restaurant" or an existing one, download the file, choose
workbook and images, preview, confirm, result.

| Route | Does |
|---|---|
| `GET /api/admin/onboarding/export/{restaurantId}` | The current data as a workbook, ready to edit. |
| `POST /api/admin/onboarding/preview` | Takes the workbook and the list of image names and sizes. Writes nothing. Returns errors, warnings, what will be added or changed, the file's SHA-256 and the restaurant ID to use. |
| `POST /api/admin/onboarding/commit` | Takes the workbook again, the hash and the uploaded image paths. Validates again, calls the function, then sends invitations. |
| `POST /api/admin/onboarding/{importId}/resend` | Resends failed or expired invitations. |

Order on confirm: the browser uploads the images to storage, then calls commit. The database only
ever points at files that already exist, so a failed import changes no data. Files left behind by a
failed import are removed by a clean-up step.

The workbook is not stored. Errors are `{ sheet, row, column, code }`, all collected in one pass, and
downloadable as CSV with cells starting `= + - @` escaped. Confirm stays disabled while any error
remains.

Code layout, following the existing service pattern:

- `packages/shared/src/validators/onboarding.ts`: Zod schemas. Reuse `MAX_ITEM_PRICE` and the menu
  and table limits so upload and manual entry cannot drift apart.
- `apps/web/lib/onboarding/`: `parseWorkbook`, `validateWorkbook` (pure), `diffRestaurant` (pure),
  `exportWorkbook`, `importRestaurant` (service).
- Routes stay thin and use the `ok` / `err` response helpers.

`read-excel-file` only reads. The export also needs a writer; `write-excel-file`, by the same author,
is the candidate, to be checked for advisories before it is added.

All screen text and error messages go into `apps/web/messages/en.json` and `my.json`, keyed by error
code. Burmese wording needs a developer's check.

### Updating an existing restaurant

The admin exports the restaurant, edits that file and uploads it. The export adds an `id` column to
each sheet and a `Meta` sheet with the restaurant ID and a version stamp of the data.

| Case | Behaviour |
|---|---|
| Row with an `id` | Updates that row. The `id` must belong to this restaurant. |
| Row without an `id` | Adds a new row. Error if it duplicates an existing name, table number or email. |
| Existing row missing from the file | Left unchanged. **Upload never deletes.** Use `active` or `available` to hide. |
| Empty optional cell | Clears that value. |
| Empty `image_file` or `logo_file` | Keeps the current picture. |
| `table_number` changed | Refused: printed QR codes use it. Add a new table and deactivate the old one. |
| Staff: new email | Invited. |
| Staff: existing person | Name and phone can change. A changed email or role is refused. Role changes and removals are done in the app. |
| Data changed since the export | Refused; export again. This stops an old file overwriting newer edits. |

The preview lists every addition and change, old value beside new, before anything is applied.
Changing a price does not affect existing orders, which keep their own unit price. An update never
changes whether the restaurant is live. The Burmese rule applies to the result, so switching the
default language to `my` requires Burmese names on every category and dish.

## 6. Database

New migration:

- `restaurant_imports(id, restaurant_id, uploaded_by, mode, file_sha256, counts jsonb, changes jsonb,
  created_at)`, with a unique hash for `create` so a double click cannot make two restaurants. For
  updates the version stamp does the same job. `changes` keeps the old values for audit.
- `restaurants.activated_at`: empty until the first owner accepts.
- `invites`: add `import_id`, `send_status`, `sent_at`, `send_error` (name and phone columns exist).
- A unique index on `lower(email)` for open invitations.
- `import_restaurant(payload, actor)`: `SECURITY DEFINER`, fixed `search_path`, execution revoked
  from `PUBLIC`, `anon` and `authenticated`. Checks the actor is an active super admin, checks image
  paths belong to the restaurant's folder, creates or updates, and raises on any conflict so that all
  of it rolls back.
- Row-level security on `restaurant_imports`: super admin read only.

The app already builds table QR codes from restaurant and table number.

## 7. Staff accounts and going live

1. The import stores one pending invitation per new staff row. A new restaurant is saved inactive,
   so the existing public-menu rules keep it hidden.
2. The server sends each invitation email and records the result.
3. The person opens the link, confirms name and phone and sets a password.
4. The server matches the signed-in email to an open, unexpired invitation and creates the profile
   with the role and restaurant from that record. The upload is the approval.
5. When the **first owner** accepts, the server sets `activated_at` and makes the restaurant active.
   This happens once; later deactivation by a super admin is respected.

The super admin switch for activating restaurants must be disabled until `activated_at` is set, and
existing restaurants get `activated_at` filled in by the migration. Invitations expire after 7 days,
so an unaccepted owner invitation needs the resend action.

Invitations sent by an owner from the app keep today's approval step.

Needed alongside:

- **User lookup.** Five staff routes read only the first page of users (50 by default), so people
  beyond it are missed. Look up by invitation or profile ID instead.
- **Email service: open decision.** Development can use Mailpit. Production needs a provider whose
  hourly limit covers 50 invitations; choose it before release. Also set `NEXT_PUBLIC_APP_URL` and
  the redirect allow list, and send in small batches; unsent rows stay resendable.
- **Email text.** `supabase/templates/invite.html` is already bilingual, but the live template is set
  by hand in the Supabase dashboard.

## 8. Images

The admin selects the image files together with the workbook. `image_file` and `logo_file` hold file
names; folders and web addresses are not accepted, because fetching addresses from the server allows
server-side request forgery, and pictures embedded in cells are unreliable to read.

- Preview: every name has a selected file (ignoring case), no two files share a name, unused files
  are warned about.
- Pictures are optional: `image_file` and `logo_file` may be empty.
- Allowed: JPEG, PNG and WebP, checked by file content and not only the extension. No SVG. Up to
  2 MB each.
- Upload goes from the browser straight to the `menu-images` and `restaurant-logos` buckets, under the
  restaurant's folder, named by content hash. A retry therefore does not duplicate files, and large
  uploads avoid the host's request size limit.
- A replaced picture's old file is removed after a successful import.

## 9. Tests

| Level | Cases |
|---|---|
| Unit | Every rule in section 4; the difference between file and current data; export then upload changes nothing; Burmese names required for `my`; several errors in one file; missing sheet or column; numbers typed as text or in Myanmar digits; price 100,000 accepted and 100,000.01 refused; blank rows; the template passes its own parser. |
| Database | Nothing is saved after a late failure, in create and update; duplicate hash; duplicate email; another restaurant's row ID refused; stale export refused; missing rows kept; function refused to everyone but the server. |
| Activation | Offline before an owner accepts, live after; other roles accepting first does not activate; a deactivated restaurant stays off. |
| Images | Missing, extra, oversize and mislabelled files; retry after a failed import. |
| Permissions | The outcomes in section 2. |
| API | 401 and 403 by role; size and type limits; file changed between preview and confirm; a failed email keeps the data and marks the row. |
| End to end | Download template, preview with errors, fix, confirm, owner accepts from Mailpit, signs in, guest sees dish pictures and orders from table 1 in Burmese and English; export, edit a price and a picture, upload. |

## 10. Delivery order

1. Account permission hardening (section 2). Ships on its own, first.
2. Create: template, parser, validator, images, migration, routes and page.
3. Invitations, activation on owner acceptance, resend and the user lookup fix.
4. Update: export, difference preview and apply.

Steps 2 to 4 together form the first release. Each step: branch, review, local tests, migrate, then
deploy.

## 11. Decisions taken and still open

Decided:

- The `Tables` sheet is required.
- A restaurant goes live only after its owner accepts.
- Images and update by upload are in the first release.
- One person belongs to one restaurant.
- Burmese names are mandatory in the upload when Burmese is the default language.
- Upload cannot change a staff member's role or remove them; that is done in the app.
- Pictures are optional, for dishes and for the restaurant logo.

Follow-up, after the first release: require Burmese names in the app's manual menu editing when
Burmese is the default language. Today it does not.

Open: which email service to use, and its sending limit. Deferred, to be chosen before release.

## 12. Not verified

Neither Excel library has been run in this codebase, including formula detection and how it handles a
small file that expands to a very large one. Live Supabase sign-up, email and redirect settings were
not read.
