# Localization: research and plan

Status: proposal, nothing implemented. Measured on `main` at `9dd3587`.

## 1. Recommendation

Use a **hybrid**: screen text in per-language message files (`next-intl`), restaurant content
(category names, dish names and descriptions) in the database. Build for Burmese, with English kept as the
fallback.

**Fix first, with or without localization:** item prices are capped at 9999.99 (validator, add form
and its message). Ordinary kyat prices such as 12,500 are rejected today. The new limit is 100,000 Ks
per dish, inclusive.

## Decisions so far

| Question | Answer |
|---|---|
| Languages | Burmese (the answer read "Burmese, Myanmar", which is one language). Guests can also choose English, which is the fallback too. |
| Prices | Kyat, decimals allowed. At most 100,000 Ks per dish. |
| Digits | Myanmar digits. |
| Who checks Burmese | Developers: screen text. Each restaurant's owner and staff: its categories and menu. |
| Choosing a language | Each restaurant sets a default; guests can switch. |
| Dish name on a bill | The current name, as today. |
| Who edits menu translations | Owners and managers only, as for other menu changes. Staff can report mistakes to them. |

## 2. What the code has now

| Area | Finding |
|---|---|
| Screen text | About 480 hard-coded English strings in 27 files. About 110 of them are in the two manual pages. (Automated count; approximate.) |
| API messages | About 70 English literals in API routes; 9 places in pages show a server message. Database functions also raise English errors. |
| Money | `$` and `toFixed(2)` written by hand (29 `toFixed(2)` lines in 8 files). `formatCurrency` exists in `packages/shared` but nothing uses it, and it defaults to USD. |
| Dates and times | `toLocaleTimeString()` and similar follow the device; one place forces `en-US`. |
| Font and markup | Inter with the Latin subset only; `<html lang="en">`. `uppercase`, letter spacing, `truncate` and `leading-none` are used in places. |
| Menu data | One `name` and `description` per row. Order lines do not store the dish name, so screens read the current one. |
| Offline page | `public/offline.html` is static and outside React. |

## 3. Options

"Application properties file" is the Java term. In this Next.js app the equivalent is one JSON
message file per language, for example `messages/en.json` and `messages/my.json`.

| Option | Pros | Cons | Fit |
|---|---|---|---|
| **1. Message files** (`next-intl`) | Versioned and reviewed with the code; no database reads; can be type-checked and tested for missing keys; plurals and formats built in; works offline once loaded | Every wording change needs a deploy; translators need repo access or a hand-off; cannot hold each restaurant's menu | Best for screen text; **not enough alone** |
| **2. Everything in the database** | Editable without a deploy; per-restaurant wording; one place for menu and screen text | Build an editor, caching and fallbacks; extra queries on every page; missing keys found only at run time; login and offline screens depend on the database; wording is not reviewed with code | Right for menu content; heavy for screen text |
| **3. Hybrid** (files for screen text, database for content) | Each kind of text sits where its owner can change it; owners translate their own menu; no database reads for buttons and labels; can ship in stages | Two mechanisms to learn and test; needs a migration and editing screens; fallback rules needed | **Recommended** |
| **4. Translation service** (hosted, managing the message files) | Friendly for non-developers; translation memory and review | Cost, an account and a sync step; does not solve menu content | Later, if translators are not developers |
| **5. Automatic translation** (at run time, or the browser's own) | Almost no work; any language | Quality for Burmese and dish names is unreliable; wrong allergen or price wording is a real risk; run-time services add cost and delay | Only to draft text a person then checks |

### Storing menu translations (part of options 2 and 3)

| Design | Pros | Cons |
|---|---|---|
| **A `translations` JSONB column** on `categories` and `menu_items` | One small migration; existing row policies cover it; arrives with the row; easy fallback | Weak constraints (validate in code); awkward to report on |
| Separate translation tables | Strong constraints; scales to many languages | More tables, joins and policies |
| Extra columns (`name_my`, `name_zh`) | Simplest queries | A migration for every new language |

Use the JSONB column, for example `{"my": {"name": "...", "description": "..."}}`. The current
`name` stays as the fallback.

## 4. How the hybrid would work

- **No language in the URL.** Printed QR codes point to `/{restaurantId}/{tableNumber}`; keep them.
  `next-intl` supports reading the language from a cookie without locale routing
  ([docs](https://next-intl.dev/docs/getting-started/app-router/without-i18n-routing)). Its current
  version (4.17.5) lists Next 14 as supported; this app is on 14.2.35. Not tried here.
- **Choosing the language:** each restaurant sets `restaurants.default_locale` (new column, set by
  the owner). A guest or staff member can switch, and the choice is kept in a cookie. Order: own
  choice, restaurant default, English. The device language is not used.
- **Bills** show the dish's current name, so order lines need no name snapshot.
- **Errors:** the API returns a code; the screen translates it. Do not translate on the server.
- **Kitchen and staff** see dish names in their own chosen language, not the guest's.
- **Manuals** (`/user-manual`, `/qa-manual`): leave in English, or translate as separate pages.

## 5. Myanmar specifics

| Topic | What to do |
|---|---|
| Languages | Burmese (`my`) and English (`en`), both selectable. English also fills in missing text. |
| Encoding | Unicode only. Some users may still type in the older [Zawgyi](https://en.wikipedia.org/wiki/Zawgyi_font) encoding, which displays wrongly; consider detecting it on save with [myanmar-tools](https://github.com/google/myanmar-tools) and warning. I found no current figure for how common it is. |
| Font | `next/font` provides Noto Sans Myanmar and Padauk. Self-hosting through it avoids relying on the phone's font. |
| Layout | Stacked marks need taller line height. Remove letter spacing and `uppercase` for Burmese, and avoid `leading-none` and tight fixed heights. Test on a small Android phone. |
| Text length | One visible syllable is often several code points (a sample had 16 code units in 10 graphemes). Revisit the 50 and 100 character limits; use `Intl.Segmenter` for any trimming. |
| Money | Store as now (`DECIMAL(10,2)`, two decimals). Show decimals only when present: `၁၂,၅၀၀ ကျပ်`, `၁,၂၅၀.၅၀ ကျပ်` (wording to be checked). One formatter for every screen. Raise the price cap to 100,000 per dish; bill totals are not capped by this. |
| Digits | In Burmese, show Myanmar digits for prices, totals, quantities, table numbers, dates and times; in English, Western digits (assumed). Database, API and QR links keep Western digits. |
| Currency symbol | Browser output for `my-MM` is `K`, for `en` it is `MMK`. Use one fixed formatter so screens and devices agree; do not rely on each phone's locale data. |
| Currency per restaurant | Not needed: all prices are in kyat. Existing test data in `$` needs new prices; do not convert automatically. |
| Time | Use `Asia/Yangon` (UTC+06:30) per restaurant, which also fixes "Today's Special" following the viewer's date. |
| Tax | Tax rate is already per restaurant. Which commercial tax rate applies to a given restaurant is for its accountant; I did not verify it. |

### Typing Myanmar digits

`<input type="number">` accepts only Western digits, so price, quantity, capacity, table number and
tax fields need:

- a text input with `inputMode="decimal"` (or `"numeric"`);
- one shared parser that turns `၀`-`၉` into `0`-`9`, removes grouping commas, accepts `.` as the
  decimal point and rejects anything else, including more than two decimals;
- parsing before validation in the form, and the same Zod schema on the server, which keeps
  receiving numbers;
- tests for Myanmar, Western and mixed digits. The Excel import, if built, should use the same parser.

The digit zero `၀` and the letter `ဝ` (wa) look alike. Reject the letter with a clear message.

## 6. Rough plan

| Phase | Content |
|---|---|
| 0 | One money and number formatter, the digit parser, raise the price cap to 100,000 (validator, forms, tests). |
| 1 | Add `next-intl`, cookie language, font, switch. Translate the customer pages only. |
| 2 | `translations` columns, `default_locale` and migration; screens to enter and check Burmese names; menu APIs return them with fallback. |
| 3 | Staff, kitchen, cashier, manager and owner screens; API error codes. |
| 4 | Super admin, emails (Supabase invite templates), offline page, manuals if wanted. |

Tests: every key exists in every language; formatter cases; fallback when a translation is missing;
one end-to-end order in Burmese; screenshots at phone width. Keep English as the default in tests so
existing text assertions hold. If the Excel onboarding feature is built, add optional Burmese name
and description columns to its workbook.

## 7. Open questions

None at present. Permissions stay as they are. Managers have permission to edit menu rows but no
menu screen, so in practice owners enter translations unless a manager screen is added later.

## 8. Not verified

Nothing was built or run with `next-intl` or a Myanmar font in this app. Price display habits in
Myanmar restaurants were not researched from a reliable source.
