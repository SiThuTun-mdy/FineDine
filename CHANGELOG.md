# Changelog

Notable changes to FineDine. The format follows [Keep a Changelog](https://keepachangelog.com/).

## Unreleased

### Changed

- The guest menu is back to its earlier card layout, with the header that stays at the top and the
  order footer with Place Order. "Back to menu" shrinks the footer to one line.

### Added

- Super admins can create or update a restaurant from one Excel workbook: details, categories, menu
  with Burmese names, tables, staff invitations and pictures. There is a preview before anything is
  saved, and a restaurant's current data can be downloaded, edited and uploaded again.
- A blank template and a Burmese tea shop example.
- A restaurant created by upload stays offline until its owner accepts the invitation.
- Take-away orders. Guests choose dine in or take away after scanning, get a pick-up number and pay
  at the counter; only then does the kitchen see the order.
- Take-away guests see the same confirmation and order tracker as dine-in guests, updated live.
- Sold out. Managers and owners can mark a dish sold out: guests still see it on the menu but cannot
  order it.

### Security

- Signed-in accounts can no longer write orders, order items or payments directly; only the database
  functions can.

### Fixed

- Staff management now finds people beyond the first 50 accounts.
- An invite link that opened the login page now goes to the set-password page. An invitation that
  needs no approval then opens the dashboard.

### Security

- Hardened role permissions. A user's role and restaurant are now assigned only by the server, from
  an approved invitation.
- Hardened access to staff invitations.
- Invited staff have no role until their invitation is approved.

### Changed

- A super admin's invitation is active as soon as it is accepted. An owner's invitation still waits
  for the owner's approval.
- Signing in with an account that has no role yet shows "Your account is not active yet".
- Creating an account through sign-up no longer assigns any role.
- Users can edit only the name and phone number on a profile. Changing someone's role or restaurant
  needs database access.
- Only staff roles can be invited.

### Deploying this change

1. Apply migrations `20261227000001_harden_role_permissions.sql` and
   `20261227000002_restaurant_import.sql`, then deploy the app straight after. Invitation
   acceptance needs both.
2. Review existing accounts and their roles, and remove any that should not have one.
3. Set up an email service. Supabase's built-in email has a very low sending limit, not enough to
   invite a restaurant's staff. Set `NEXT_PUBLIC_APP_URL`, allow its `/auth/accept-invite` address
   in Supabase's redirect list, and paste `supabase/templates/invite.html` into the invite template.
4. In Supabase, turn off "Allow new users to sign up" if the app does not need it.
