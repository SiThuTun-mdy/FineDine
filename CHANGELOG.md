# Changelog

Notable changes to FineDine. The format follows [Keep a Changelog](https://keepachangelog.com/).

## Unreleased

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

1. Apply migration `20261227000001_harden_role_permissions.sql`, then deploy the app straight
   after. Invitation acceptance needs both.
2. Review existing accounts and their roles, and remove any that should not have one.
3. In Supabase, turn off "Allow new users to sign up" if the app does not need it.
