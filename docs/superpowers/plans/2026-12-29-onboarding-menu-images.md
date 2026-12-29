# Plan: one image pipeline for onboarding and menu editing

Status: proposed, not implemented. Written 2026-12-29 against `main` at `161f90b`.

## Goal

Pictures added by Excel onboarding and pictures added or changed in the dashboards follow the
same rules, show on every screen, and do not leave unused files behind.

Onboarding already uploads pictures (`image_file`, `logo_file`; see
`2026-12-27-onboarding-file-upload.md` §8). This plan does not rebuild that. It brings menu editing
up to the same standard and closes the gaps between the two.

## 1. How images work today

### Storage

- Two public buckets: `menu-images` (10 MB; PNG, JPEG, WebP) and `restaurant-logos` (5 MB; also SVG).
- Object paths start with `{restaurant_id}/`. Storage policies use that folder to limit who can write.
- The database keeps only the public URL: `menu_items.image_url`, `restaurants.logo_url`.
- Screens render it with `next/image`. `next.config.js` allows only `https://*.supabase.co`.

### Two upload paths

| | Onboarding | Dashboards |
|---|---|---|
| Who | Super admin | Owner, manager, super admin |
| Route | Browser straight to Storage | Browser → `POST /api/uploads` → Storage |
| Object name | SHA-256 of the content | `{timestamp}-{original file name}` |
| Type check | File's first bytes | Declared type only |
| Size limit | 2 MB | Bucket limit; owner logo screen also checks 5 MB |
| Old file removed | Yes, when replaced by an import | Never |

### Create, read, update, delete

| Action | Restaurant onboarded from a workbook | Menu edited in the app |
|---|---|---|
| Create | Preview checks every file name has a selected picture. On confirm the browser uploads each one, then `commit` checks the paths exist and `import_restaurant()` saves the rows and URLs in one transaction. | A dish is created without a picture. The owner or manager then uses the image button on its row: upload, then `PUT /api/menu-items/{id}` with `image_url`. A logo can be added only after the restaurant exists. |
| Read | Guest menu (64 px dish, 40 px logo), owner menu list (40 px), owner banner. A placeholder icon shows when empty. | Same. |
| Update | Export leaves `image_file` and `logo_file` blank, and blank means keep. A file name replaces the picture and the old file is removed. | Uploading again changes the URL. The old file stays. |
| Delete | An upload never deletes and cannot clear a picture. | No remove button. Deleting a dish, category or restaurant removes rows only; files stay. |

```mermaid
flowchart LR
    W[Workbook + pictures] --> P[preview]
    P --> U1[browser uploads, named by hash]
    U1 --> S[(Storage)]
    U1 --> C[commit: import_restaurant]
    C --> DB[(image_url / logo_url)]
    O[Owner picks a picture] --> A[POST /api/uploads]
    A --> S
    A --> R[PUT item or restaurant]
    R --> DB
    DB --> M[next/image on menu and dashboards]
```

### Problems found

Found by reading the code; none were reproduced in a running app.

1. **Super admin logo upload does nothing.** `RestaurantFormDialog.tsx` reads `publicUrl` from the
   top of the response, but `ok()` wraps it in `data`. The file is uploaded, `logo_url` is never set,
   and no error shows.
2. **Pictures break on local Supabase.** Its URLs are `http://127.0.0.1:54321/...`, which
   `remotePatterns` does not allow. In development `next/image` throws.
3. **`image_url` and `logo_url` accept any value.** The item route validates other fields, but
   `image_url` passes through unchecked. A foreign address breaks that picture, and in development
   breaks the page.
4. **Large pictures can fail in production.** `/api/uploads` goes through a Vercel Function, whose
   default request limit is 4.5 MB, below both bucket limits.
5. **Some file names can fail.** `/api/uploads` puts the original name in the object key. Supabase
   documents an allowed character set that excludes Burmese letters.
6. **Unused files pile up**: replaced dashboard uploads, deleted rows, and onboarding uploads where a
   later picture failed before `commit` ran.
7. `attachImages()` lists at most 1,000 files per restaurant. With enough unused files, a good upload
   would be reported as missing.

## 2. Design

- **Upload path:** every screen uses the onboarding method (`uploadPicture`): straight to Storage,
  named by content hash. Storage policies already limit owners and managers to their own folder.
- **Rules everywhere:** JPEG, PNG or WebP by content, at most 2 MB, no SVG.
- **Saving:** a URL is accepted only if it is `null` or points into the right bucket and the
  restaurant's own folder.
- **Cleanup:** one server function, `sweepImages(restaurantId)`, removes files in that restaurant's
  folders that no row points at and that are more than 24 hours old. The age limit protects uploads
  still waiting to be saved. Restaurant deletion removes the whole folder at once.
- **Deletion by upload:** unchanged. The workbook still never deletes; removing a picture is done in
  the app.

No new table, role, bucket or dependency.

## 3. Phases

Each phase is its own review. Write the failing test first.

### Phase 1: fix what is broken

- [ ] `RestaurantFormDialog.tsx`: read `data.publicUrl`; show an error if upload or save fails.
- [ ] `next.config.js`: build `remotePatterns` from `NEXT_PUBLIC_SUPABASE_URL` (protocol, host, port,
  path `/storage/v1/object/public/**`).
- [ ] Validate `image_url` and `logo_url` in the menu item (create and update) and restaurant routes.
  Update the `example.com` case in `tests/api/menu-items-route.test.ts`.
- [ ] New migration: triggers on `menu_items` and `restaurants` that reject a *changed* URL outside
  the restaurant's folder. Existing rows are left alone. This covers direct client writes, which
  route checks miss.

### Phase 2: one upload path

- [ ] Move `imageType` and `uploadPicture` from `lib/onboarding/clientImages.ts` to `lib/images/`;
  put the size and type limits in `packages/shared`.
- [ ] Use it in `MenuManagementTab.tsx`, `owner/page.tsx` and `RestaurantFormDialog.tsx`, with a clear
  message for a wrong type or size (`en.json`, `my.json`).
- [ ] Remove `/api/uploads` and its test once nothing calls it.
- [ ] New migration: both buckets to 2 MB; drop SVG from `restaurant-logos`. Check for existing SVG
  logos first; they keep working, but cannot be uploaded again.
- [ ] Add RLS tests: each of the 7 roles against upload to its own and another restaurant's folder.

### Phase 3: remove and clean up

- [ ] `lib/images/imageService.ts`: `sweepImages`, taking over `removeUnused` and `objectPath` from
  `importRestaurant.ts`. It uses the admin client, so callers must take `restaurant_id` from the row
  the signed-in user actually changed, never from the request body.
- [ ] Call it after: picture replace or remove, logo replace, dish delete, category delete,
  restaurant delete, and at the end of an import. A cleanup failure is logged and never fails the
  request.
- [ ] `attachImages()`: look up each uploaded path instead of listing the folder.
- [ ] "Remove picture" button on the dish row and logo (`PUT` with `null`).

### Phase 4: onboarding screen

- [ ] Preview shows a thumbnail for each selected picture and says whether it adds or replaces.
- [ ] Preview warns how many dishes will still have no picture.
- [ ] Show upload progress; a retry after a failure reuses files already uploaded (hash names already
  make this safe).
- [ ] End to end: onboard with pictures, owner accepts, guest sees them, owner replaces and removes
  one, export and upload again.

### After each phase

Update `docs/workflows/` and `docs/user-guide.md` to match what was built.

## 4. Conflict with `feature/mobile-first-uiux`

That branch rewrites `CustomerMenu.tsx` (the dish picture moves to `MenuItemRow.tsx`, 88 px) and also
edits `MenuManagementTab.tsx`, `owner/page.tsx`, the super admin page and both message files.

- Phase 1 can start now, except any change to those files.
- Start the screen changes in Phases 2 to 4 after that branch is merged, then rebase.

## 5. Release notes

- Phases 1 and 2 add migrations. Apply to local Supabase first; the hosted database only on request.
- Deploy the code before the bucket limit migration, so the old upload screens do not meet the new
  limit.

## 6. Open decisions

1. **2 MB may be tight for phone photos.** Option: shrink in the browser before upload (built-in
   canvas, no new package). Recommended as a follow-up if owners hit the limit.
2. **Picture at dish creation.** The row button already does it in a second step. Recommended: leave.
3. **Bucket listing.** The public read policies on `storage.objects` may let anyone list files,
   including those of restaurants not yet live. Not tested. Worth a separate security check.
