# Plan: mobile-first UI/UX

Status: **proposed, nothing implemented.** Findings (L1–L11, S1–S7) are in
[the research](../specs/2026-12-29-mobile-first-uiux-research.md).
Components in use and menu list options: [menu list options](../specs/2026-12-29-menu-list-ui-options.md).

## Goals

1. Nothing overlaps or gets cut off: layouts, labels, cards, buttons, bars and dialogs, in English and
   Burmese, from 320 px wide.
2. Loading always shows a skeleton or a suitable spinner, never a blank page or "no data".

## Layout rules

- Design at 320–360 px first; add columns with `sm:` / `md:` / `lg:`.
- Touch targets at least 44×44 px (kitchen actions 48 px), 8 px apart.
- Text wraps by default. No fixed heights on anything holding text; use `min-h-*`. In flex rows give the
  text `min-w-0` and the price or button `shrink-0`.
- `truncate` only where the full value is one tap away. Never on buttons, names used to decide, or emails.
- Burmese: `line-height` at least 1.7 under `:lang(my)`; no uppercase or letter spacing.
- Bottom bars are **sticky inside the page flow** (or their measured height is reserved), and respect
  `env(safe-area-inset-bottom)`. One bottom bar at a time.
- Use `dvh` for full-height areas. One stacking scale: header, bar, menu, dialog, toast.
- One dialog component. On phones it is a bottom sheet with side margin, a scrolling body and pinned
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

New shared pieces (Tailwind and the existing UI kit, no new library):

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
| Kitchen | Item on one line, note below it; Accept and Reject stack when labels are long; order-card skeleton; no empty state on error (L3, L8, S4) |
| Waiter / staff | Keep the 2×2 tabs and table grid; table skeleton; error state instead of zeros (S2) |
| Cashier | Bill cards with full-width pay buttons; skeleton list (S2) |
| Manager | Compact 2-column stats; skeletons for stats, specials and top dishes (L7, S2, S7) |
| Owner | Named tabs (icon and label); compact header and upload; staff rows show the full email on a second line; loading flags on all three tabs (L4–L7, S5, S6) |
| Super admin | Restaurant list as cards on phones; dialogs through the shared sheet; skeletons |

## Phases

Each phase is its own branch and can be released alone.

| Phase | Content | Done when |
|-------|---------|-----------|
| 0 | Playwright phone check (320 and 360 px, en and my): no sideways scroll, no intersecting or clipped text, bars cover nothing, targets sized; slow and failed load checks; audit the screens not yet checked | Check runs and lists today's failures |
| 1 | Shared pieces: loading/error/empty components, hook, dialog sheet, tokens, Burmese line height, safe areas | Unit tests pass |
| 2 | Guest screens (menu, bill, confirmation, rating, take-away) | Phase 0 check passes for guest screens |
| 3 | Kitchen, waiter, cashier | Same for these; false empty states gone |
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

## Open questions

1. Guest cart: collapse to a one-line bar that opens a sheet (proposed), or keep the large bar?
2. What is the smallest phone to support: 320 px (assumed) or 360 px?
3. Which matters first: guest screens (proposed) or kitchen and staff?
4. Is the kitchen used on phones, or mostly tablets?
