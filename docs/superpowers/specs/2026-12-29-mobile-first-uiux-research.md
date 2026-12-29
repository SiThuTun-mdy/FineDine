# Mobile-first UI/UX: research and current-screen audit

Companion to the plan: [`../plans/2026-12-29-mobile-first-uiux.md`](../plans/2026-12-29-mobile-first-uiux.md).

## How the screens were checked

- Branch `development` at `2cdb70e`, production build, local database with seed data.
- Chromium emulating phones at **320×568** and **360×780**, in **English and Burmese**.
- Checked: sideways scroll, text leaving the screen, intersecting text boxes, clipped text, tap targets
  under 44 px, then a visual review of screenshots. Data loads were also slowed (3.5 s) and failed (HTTP 500).

Not checked (part of Phase 0): real devices and iOS Safari, landscape, dialogs and modals, invite and
password pages beyond forgot-password, super admin, order confirmation and rating screens, and the
take-away screens (on `feature/takeaway`, not merged).

## Kitchen on tablets

Checked afterwards, in Burmese: no sideways scrolling at 768×1024 or 1024×768, but at **1024 px "Reject"
is still cut off** (four narrow columns), and Accept and Reject are about 40 px high. This replaces the
phone measurements as the kitchen's target.

## What already works

No sideways scrolling and no text leaving the screen on any screen measured. No visibly overlapping
content in the screenshots reviewed. (The automated overlap hits on the owner page come from items
hidden inside a scrolling list, and on the Burmese login from two links wrapping.)

## Layout findings

| # | Screen | Finding | Severity |
|---|--------|---------|----------|
| L1 | Guest menu, 320 px, Burmese | Sticky header with categories (~186 px) plus cart bar (130 px) leave about 250 of 568 px for the menu | High |
| L2 | Guest menu | Add and −/+ buttons are about 28 px high | High |
| L3 | Kitchen, Burmese | "Reject" is cut to "ငြင်းပ…" | High |
| L4 | Owner dashboard | Tabs are icons only on phones: no visible name | High |
| L5 | Owner, staff tab | Email addresses are cut off, so similar accounts look alike | Medium |
| L6 | Owner header | Logo upload button and its file-type hint take their own block | Medium |
| L7 | Owner, manager | Large stat cards and card titles push real work far down | Medium |
| L8 | Kitchen | Item and note sit side by side in narrow columns; names wrap to 2–3 lines | Medium |
| L9 | Login, Burmese | "Forgot password?" wraps beside the label; footer links wrap mid-phrase | Low |
| L10 | All staff pages | Header controls are crowded at 320 px | Low |
| L11 | Most screens | Many controls are under 44 px (for example 50 of 52 on the owner dashboard) | Medium |

Found in the code:

- The cart bar is `fixed` while the page reserves a set `pb-32` (128 px). The bar is taller (130 px) and
  grows with an error message, so it can cover the last item.
- No safe-area handling (`viewport-fit`, `env(safe-area-inset-bottom)`), so bottom bars can sit under
  a phone's home indicator in installed or full-screen mode.
- The shared dialog is `w-full max-w-md` with no side margin and uses `vh`, not `dvh`.
- Several screens build their own modals (staff, kitchen, owner tabs, super admin) with different rules.
- `Button` and `TabsTrigger` use `whitespace-nowrap`, the cause of clipped or crowded Burmese labels.

## Loading and empty-state findings

| # | Finding | Where |
|---|---------|-------|
| S1 | A centred spinner on an otherwise blank page; no skeleton anywhere, no `loading.tsx` | Menu, bill, all dashboards, confirmation, success |
| S2 | **A failed load looks like real empty data**: "0 of 0 tables", "No bills awaiting payment", "Revenue 0 Ks" | Staff, cashier, manager, owner |
| S3 | **A failed or offline load tells the guest "Restaurant not found"** | Guest menu and bill |
| S4 | Kitchen shows the raw server message and, at the same time, "No pending orders" | Kitchen |
| S5 | Lists start as `[]`, so "No categories / tables / staff" can show before data arrives | Owner menu, table and staff tabs |
| S6 | Failed requests are silently ignored | Owner tabs |
| S7 | Plain "Loading…" text | Today's Special, Top Dishes |

## Research

- **Targets:** WCAG 2.2 level AA asks for at least 24×24 px or enough spacing
  ([2.5.8](https://webaim.org/standards/wcag/wcag22)); 44×44 px is the more comfortable AAA size.
- **Focus under sticky bars:** AA 2.4.11 requires a focused control not to be completely hidden
  ([what's new in WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/)).
- **Burmese:** tall scripts need more line height than Latin text
  ([Material language support](https://m2.material.io/design/typography/language-support.html)).
  Buttons and tabs must be allowed to wrap and grow.
- **Loading in Next.js 14:** `loading.tsx` gives a route-level fallback and should match the final layout
  ([Next.js docs](https://nextjs.org/docs/14/app/building-your-application/routing/loading-ui-and-streaming)).
  This app fetches mostly in the browser, so components need their own loading states too.
- **Phone layout patterns:** main action pinned near the thumb, category shortcuts always reachable.
  The sources found were mostly vendor blogs, so these are conventions, not tested evidence.
