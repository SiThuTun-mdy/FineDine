# Plan: mobile-first UI/UX

Status: **proposed, nothing implemented.** Findings (L1–L11, S1–S7) are in
[the research](../specs/2026-12-29-mobile-first-uiux-research.md).
Components in use and menu list options: [menu list options](../specs/2026-12-29-menu-list-ui-options.md).

## Goals

1. Nothing overlaps or gets cut off: layouts, labels, cards, buttons, bars and dialogs, in English and
   Burmese. Phones: **360 px is the design target**, and everything must still work at **320 px**.
   Kitchen: **tablets** (768 px portrait and 1024 px landscape).
2. Loading always shows a skeleton or a suitable spinner, never a blank page or "no data".

## Stack

Only what the project already has: Tailwind CSS with `tailwindcss-animate`, the shadcn/ui-style files in
`components/ui` on Radix (`react-dialog`, `react-tabs`), `class-variance-authority`, `lucide-react`,
`next-intl`, and Playwright and Testing Library for tests. **No new dependency.**

## Layout rules

- Design at 360 px first, then check 320 px; add columns with `sm:` / `md:` / `lg:`.
- Touch targets at least 44×44 px (kitchen actions 48 px), 8 px apart.
- Text wraps by default. No fixed heights on anything holding text; use `min-h-*`. In flex rows give the
  text `min-w-0` and the price or button `shrink-0`.
- `truncate` only where the full value is one tap away. Never on buttons, names used to decide, or emails.
- Burmese: `line-height` at least 1.7 under `:lang(my)`; no uppercase or letter spacing.
- Bottom bars are **sticky inside the page flow** (or their measured height is reserved), and respect
  `env(safe-area-inset-bottom)`. One bottom bar at a time.
- Use `dvh` for full-height areas. One stacking scale: header, bar, menu, dialog, toast.
- One dialog component (`components/ui/dialog.tsx`, on Radix). On phones it is a bottom sheet with side margin, a scrolling body and pinned
  actions, so the close button never sits on the title.

## Loading rules

Every data view has four states, in this order: **loading → error → empty → content**.

| Situation | Show |
|-----------|------|
| First load of a page or list | Skeleton shaped like the content |
| Button action (order, pay, save) | Spinner inside the button; button disabled; width unchanged |
| Background refresh (polling, realtime) | Keep current content; never swap back to a skeleton |
| Load failed | Error message with **Try again**; keep older content if there is any |
| Loaded and truly empty | The empty state, with the next step |

New shared pieces (Tailwind classes such as `animate-pulse` and `animate-spin`, no new library):

- `Skeleton`, `Spinner` (with a screen-reader label), `ErrorState`, `EmptyState`.
- `useAsyncData` hook returning `loading | error | data`, so "not yet loaded" cannot be confused with `[]`.
- `AsyncView` to render the four states.
- `loading.tsx` per route group with that screen's skeleton.

## Screen by screen

| Screen | Changes |
|--------|---------|
| Guest menu | Compact header that shrinks on scroll; category chips stay; one-line cart bar ("3 items · 36.50 Ks · View order") opening a sheet with items and Place order; larger Add and −/+; menu skeleton; separate "offline, try again" from "restaurant not found" (L1, L2, S1, S3) |
| Bill and tracker | Status steps wrap or turn vertical at 320 px; "Order more" reachable by thumb; order-card skeleton |
| Confirmation, success, rating | Single column; rating in a bottom sheet; skeletons |
| Take-away (after merge) | Choice, status and cashier panel follow the same rules |
| Login, invite, reset | Stack label and "Forgot password?"; footer links on separate lines (L9) |
| Header (staff) | Logo mark and avatar on phones; language and install move into the menu below 360 px (L10) |
| Kitchen (tablet) | 2 columns in portrait, 3 in landscape; labels wrap so "Reject" is never cut; 48 px actions; item on one line with the note below; order-card skeleton; no empty state on error (L3, L8, S4) |
| Waiter / staff | Keep the 2×2 tabs and table grid; table skeleton; error state instead of zeros (S2) |
| Cashier | Bill cards with full-width pay buttons; skeleton list (S2) |
| Manager | Compact 2-column stats; skeletons for stats, specials and top dishes (L7, S2, S7) |
| Owner | Named tabs (icon and label); compact header and upload; staff rows show the full email on a second line; loading flags on all three tabs (L4–L7, S5, S6) |
| Super admin | Restaurant list as cards on phones; dialogs through the shared sheet; skeletons |

## Phases

Each phase is its own branch and can be released alone.

| Phase | Content | Done when |
|-------|---------|-----------|
| 0 | Playwright layout check (360 and 320 px, kitchen at 768 and 1024 px, en and my): no sideways scroll, no intersecting or clipped text, bars cover nothing, targets sized; slow and failed load checks; audit the screens not yet checked | Check runs and lists today's failures |
| 1 | Shared pieces: loading/error/empty components, hook, dialog sheet, tokens, Burmese line height, safe areas | Unit tests pass |
| 2 | Guest screens (menu, bill, confirmation, rating, take-away) | Phase 0 check passes for guest screens |
| 3 | Kitchen (tablet), waiter, cashier | Same for these; false empty states gone |
| 4 | Manager, owner, super admin, sign-in pages | Same for all screens |
| 5 | Real devices (Android Chrome, iPhone Safari, installed app), accessibility pass, user guide | Checklist signed off |

Phase 3 fixes the most risky problem (a failed load looking like "no orders"). If staff are affected
today, move the error states of S2–S4 ahead of everything else.

## Testing

- Phase 0 check in CI, with screenshots kept for review.
- Component tests for the four states, including "failed load does not show the empty state".
- Existing unit, API and browser tests stay green. New text goes in both `en.json` and `my.json`.

## Decisions taken in this plan (change if you disagree)

- Keep Tailwind and the current components; no new UI library, no rebrand, no dark mode.
- 44 px targets rather than the 24 px minimum.
- Bottom sheets instead of centred dialogs on phones.

## Answers so far

| Question | Answer |
|----------|--------|
| Smallest phone | 360 px standard, safeguard 320 px |
| Order of work | Guest screens first |
| Kitchen device | Tablet |
| Collapse the cart into one line? | Yes, with a cart icon instead of an arrow, and a way back to the menu |

## The cart (agreed)

The bottom of the menu shows **one line** (about 52 px) instead of today's 130 px bar. Tapping it slides
up the order, where quantities are changed and the order is placed.

```
Menu, order closed               Order opened                     After "Back to menu"
+------------------------------+ +------------------------------+ +------------------------------+
|  menu                        | |  menu (dimmed)               | |  menu, same scroll position  |
|                              | +------------------------------+ |                              |
|                              | | Your order                 X | |                              |
|                              | | Garlic Bread      -  1  +    | |                              |
|                              | | Grilled Salmon    -  1  +    | |                              |
|                              | | Total              36.50 Ks  | |                              |
|[3 items · 36.50 Ks  [cart]   | | [        Place order       ] | |[3 items · 36.50 Ks  [cart]   |
|                  View order] | | [      <- Back to menu     ] | |                  View order] |
+------------------------------+ +------------------------------+ +------------------------------+
```

Behaviour:

- The bar uses the cart icon already in the app (`ShoppingCart` from `lucide-react`).
- Ways back to the menu: **Back to menu**, the X, tapping the dimmed menu, and the phone's Back button
  (the sheet adds a history entry, so Back closes it instead of leaving the menu).
- Going back keeps the cart, any notes and the scroll position.
- With many dishes the list scrolls while the total and both buttons stay pinned.
- Removing the last dish closes the sheet.

Mock-up screenshots at 360 px (a temporary change used only for the pictures; the app is unchanged, and the phone Back button behaviour is not in the mock-up):

| Today | Proposed, closed | Proposed, open |
|-------|------------------|----------------|
| ![Current cart bar](../specs/images/cart-before-360-en.png) | ![One-line cart bar](../specs/images/cart-after-closed-360-en.png) | ![Order sheet](../specs/images/cart-after-open-360-en.png) |
| ![Current cart bar, Burmese](../specs/images/cart-before-360-my.png) | ![One-line cart bar, Burmese](../specs/images/cart-after-closed-360-my.png) | ![Order sheet, Burmese](../specs/images/cart-after-open-360-my.png) |

The trade-off: more of the menu stays visible, but placing an order takes one more tap.
