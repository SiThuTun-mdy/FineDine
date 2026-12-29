# Guest menu list: components in use and mobile-first options

Part of the [mobile-first plan](../plans/2026-12-29-mobile-first-uiux.md). Read from `development` at `2cdb70e`.

## What the app uses

| Layer | In use |
|-------|--------|
| Framework | Next.js 14 (App Router), React 18 |
| Styling | Tailwind CSS 3.4, `tailwindcss-animate`, brand colours and CSS variables |
| Components | shadcn/ui-style files copied into `components/ui` (there is no `components.json`, so the shadcn CLI is not set up) |
| Primitives | Radix `react-dialog` and `react-tabs` |
| Variants / classes | `class-variance-authority`, `clsx`, `tailwind-merge` |
| Icons, text | `lucide-react`, `next-intl` (English, Burmese) |

`components/ui` holds **badge, button, card, dialog, header, input, tabs**. There is **no skeleton,
spinner, sheet, drawer or list component**.

## The menu list today

All of it is inside `app/(customer)/[restaurantId]/[tableNumber]/page.tsx` (about 490 lines):

- Sticky brand header, then horizontally scrolling category chips (plain anchor links; the current
  category is not highlighted; no search).
- "Today's Special" added as a first section (`lib/todaysSpecials.ts`); the same dish also stays in its category.
- One `Card` per dish, one column on phones, two from `md`: 64 px picture, name, one-line description,
  price, and Add or −/+ (28 px high).
- A note field appears inside the card once a dish is added.
- Fixed cart bar with the total and Place order.

## Options for the list

```
A. Rows                     B. Two-column grid     C. Large photo cards    D. One category at a time
+---------------------+     +--------+ +--------+  +---------------------+  [Starters][Mains][Sweets]
| Name          [img] |     | [img]  | | [img]  |  |       [ image ]     |  +---------------------+
| Description   [img] |     | Name   | | Name   |  | Name          Price |  | rows of the chosen  |
| Price         [ + ] |     | Price +| | Price +|  | Description    [ + ]|  | category only       |
+---------------------+     +--------+ +--------+  +---------------------+  +---------------------+
```

| Option | Good | Bad | Effort |
|--------|------|-----|--------|
| **A. Rows** (improved current) | Fits long Burmese names; works with or without pictures; 4–5 dishes per screen; smallest change | Pictures are modest | Small |
| B. Two-column grid | Photo-led; many dishes visible | About 140 px per card at 320 px, so Burmese names wrap badly; uneven heights; missing pictures look empty | Medium |
| C. Large photo cards | Most appetising | 1–2 dishes per screen, long scrolling; needs a good photo of every dish | Medium |
| D. One category at a time (tabs) | Short pages | Hides the rest of the menu; extra taps to browse; can be combined with A or B | Medium |

**Recommendation: A**, with:

1. Full-width rows with dividers instead of boxed cards, to gain width.
2. Picture about 88 px on the right; name wraps; description up to two lines.
3. 44 px Add and −/+ controls.
4. Tapping a row opens a **bottom sheet** with the large picture, full description, note and quantity.
   The note field leaves the list, so rows do not change height.
5. Category chips that highlight the section in view and scroll to stay visible.
6. One-line cart bar that opens the order in the same kind of sheet.
7. Skeleton rows while loading; separate error and empty states.
8. Later, if menus are long: a search box.

## How to build it

**Decided: stay on the existing stack** (choice 1). The others are recorded only for comparison.

| Choice | Meaning | Trade-off |
|--------|---------|-----------|
| **1. Extend what is here** (recommended) | Style a bottom sheet on the Radix dialog already installed; add a small `Skeleton` | No new library, matches the rest of the app; no swipe-to-close |
| 2. Add shadcn Drawer (ruled out: new dependency) | A ready swipe-down drawer | Extra dependency and shadcn setup; its underlying library has changed recently, so check [the docs](https://ui.shadcn.com/docs/components/radix/drawer) first |
| 3. Move to another kit (MUI, Mantine, Ionic) (ruled out) | Many ready mobile components | Rewrites most screens, second styling system; not worth it for this |

Proposed components, moved out of the page: `CategoryNav`, `MenuItemRow`, `MenuItemSheet`, `CartBar`,
`CartSheet`, `MenuSkeleton`. Note that `feature/takeaway` (not merged) moves this page into
`components/menu/CustomerMenu.tsx`, so merge that first or expect a conflict.
