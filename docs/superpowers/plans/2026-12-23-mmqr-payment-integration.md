# MMQR Payment Integration Plan

**Status:** proposed, not started. **Date:** 2026-12-23. **Branch:** `MMPayment`.

**Goal:** a diner scans one MMQR code with any participating Myanmar wallet or bank app, pays the exact bill, and the order closes automatically.

**Relation to the earlier draft:** this replaces the plan in `2026-12-23-kbzpay-mmqr-payments.md`. That file remains as KBZPay research. Section 2 lists what has since been answered.

## 1. Recommendation

1. **Build the payment flow against a mock provider first.** It needs nothing from a bank.
2. **Make Yoma Bank MMQR the first real provider.** Of the options found, it is the only bank-direct one documented as payable from any MMQR wallet, with a status check and a callback. It depends on Yoma accepting us as a merchant.
3. **Ship a manual mode early:** the cashier shows the restaurant's own static MMQR and types in the transaction number.
4. **Pilot with one restaurant and one merchant account.** Refunds are made in the bank's portal and recorded in the app.

## 2. What we know about MMQR

### The standard (official specification, May 2023, read in full)

- MMQR defines the **contents of a QR code**, not an API. It is based on EMVCo merchant-presented mode.
- We cannot issue our own codes. Tag 26 needs a merchant ID whose first digits the scheme assigns to the acquiring bank.
- The bank or gateway tells us that money arrived. Nothing in the QR does.

| Tag | Meaning | Value for us |
|---|---|---|
| 01 | Static or dynamic | `11` static, `12` dynamic |
| 26 | Merchant account: 00 scheme ID, 01 merchant ID (15 digits), 02 terminal ID | Assigned by the acquirer |
| 53 / 58 | Currency / country | `104` (MMK) / `MM` |
| 54 | Amount, digits with an optional `.` | Bill total |
| 62 | Bill number (01), reference label (05) | Our reference, up to 25 characters |
| 63 | CRC-16, polynomial `1021`, initial value `FFFF` | Checked in tests |

**Not doing:** adding an amount to a restaurant's static code and recalculating the CRC. The format allows it, but a bank may reject it, and it still gives no payment confirmation.

### Provider options

Details come from third-party SDK documentation, not the banks. Confirm each one against the bank's own specification.

| | Yoma MMQR | MyanMyanPay (aggregator) | KBZPay QR | CB Pay / AYA Pay |
|---|---|---|---|---|
| Payable from any MMQR wallet | Yes | Described as an MMQR string | **Unconfirmed** | Described as MMQR |
| QR returned as | Image only | String | String | String (CB) |
| QR lifetime | 120 seconds, renewable | Has an expired status; length not found | 1 to 120 minutes, set by us | Not found |
| Callback | HMAC plus shared secret header; **no amount** | HMAC-SHA256, nonce, amount | SHA-256, amount | AYA encrypted; CB not found |
| Status check | Yes | Yes | Yes | Yes |
| Cancel | Not found | Yes | Not in the SDK | Not found |
| Refund by API | Not found | Not found | Reported; may need a certificate | CB yes |
| Order reference | 20 characters | Not stated | 40 characters | Not found |
| Amount | Whole kyat | Number | Up to 2 decimals | Not found |

If Yoma onboarding stalls, MyanMyanPay is the best functional fit: string QR, cancel, and amount in the callback. Its fees, licensing and settlement were not checked, and an aggregator adds a party that handles the money.

### Answers to the draft's open questions

KBZPay callback fields, `trade_status` values, signing rules, expiry, and the required reply (`success`, within about 10 seconds, retried after 60 and 600 seconds) are now documented by a third party. Whether a KBZPay QR can be paid from other wallets is still open.

## 3. Constraints in the current code

| Finding | Effect on the design |
|---|---|
| `process_payment()` accepts only `READY` orders, then completes the order, closes the session and frees the table | Diners pay after the food is ready. Paying when ordering is out of scope |
| It recalculates the total and rejects a mismatch over 0.01 | Kept as the final check |
| Tax is rounded to 2 decimals, and the cashier page sends unrounded tax | MMK needs one whole-kyat rule shared by SQL and UI |
| No currency column; `$` is hardcoded in 8 UI files | Currency comes first |
| `release_table()` cancels unpaid orders without knowing about a live QR | A diner could pay for a cancelled order; guard needed |
| Cash can be taken while a QR is live | Double payment is possible; guard needed |
| `refund_payment()` changes only the database | The UI must say that money is returned in the bank portal |
| The repository has no rate limiter | Creating a QR must be idempotent |
| Many restaurants share one deployment | One merchant account must be tied to one restaurant, or it would collect another's money |

## 4. Design

### Flow

```mermaid
sequenceDiagram
    participant U as Cashier or diner
    participant A as Next.js API
    participant D as Postgres
    participant P as MMQR provider
    U->>A: Pay with MMQR
    A->>D: create_payment_attempt()
    D-->>A: reference and exact amount
    A->>P: create QR
    P-->>A: QR and expiry
    A-->>U: show QR, countdown
    P->>A: callback
    A->>A: verify signature
    A->>P: check status
    A->>D: confirm_gateway_payment()
    D->>D: process_payment()
    D-->>U: paid (realtime or polling)
```

Polling runs the same status check and confirm steps, so a lost callback does not leave a bill open.

### Attempt states

```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> PAID: provider confirms, order closed
    PENDING --> EXPIRED: provider confirms unpaid
    PENDING --> CANCELLED: staff cancels, provider confirms unpaid
    PENDING --> FAILED: provider reports failure
    PENDING --> NEEDS_REVIEW: money received, order cannot close
    EXPIRED --> PAID: late payment, order still open
    CANCELLED --> PAID: late payment, order still open
    EXPIRED --> NEEDS_REVIEW: late payment, order closed
    CANCELLED --> NEEDS_REVIEW: late payment, order closed
    NEEDS_REVIEW --> RESOLVED: manager records the outcome
```

### Schema additions (new; need approval under CLAUDE.md)

**Table `payment_attempts`**

| Column | Notes |
|---|---|
| `id`, `order_id`, `restaurant_id`, `created_at`, `updated_at` | |
| `provider` | `yoma_mmqr` or `mock` |
| `merchant_ref` | Unique, at most 20 characters, letters and digits. An order UUID does not fit |
| `amount`, `tax_amount`, `discount_amount`, `currency` | Fixed at creation |
| `status` | New enum `payment_attempt_status`, states above |
| `qr_payload`, `qr_image` | One is set, depending on the provider |
| `provider_qr_ref`, `provider_txn_id` | Yoma's reference changes at each renewal |
| `expires_at`, `last_checked_at` | The second throttles status checks |
| `payment_id`, `review_reason`, `created_by` | |

- A partial unique index allows one `PENDING` attempt per order.
- RLS: read access follows "View payments" in `feature-spec.md` §11. No client may write.

**Columns**
- `restaurants.currency` (default `USD`, so existing data keeps its meaning) and `restaurants.mmqr_image_url`
- `payments.currency` and `payments.provider`

`payment_method` stays `DIGITAL_WALLET`, so no existing enum changes.

**Functions**

| Function | Behaviour |
|---|---|
| `create_payment_attempt(order, discount, provider)` | Locks the order, requires `READY` and `UNPAID`, calculates the amount, returns the existing live attempt if there is one |
| `confirm_gateway_payment(merchant_ref, txn_id)` | `service_role` only. Does nothing if already `PAID`. Otherwise calls `process_payment()`; if that fails, records `NEEDS_REVIEW` instead of losing the payment |
| `process_payment()`, `release_table()`, `update_order_status()` to `CANCELLED` | Replaced in a new migration: refuse while an unexpired `PENDING` attempt exists |

**Lock order:** always the order row, then the attempt row. The reverse in any one function can deadlock a callback against a cash payment.

### Code

| Path | Purpose |
|---|---|
| `packages/shared/src/utils/money.ts` | `calculateBill()`, `formatMoney()`, whole-kyat rounding |
| `apps/web/lib/payments/{types,mockProvider,yomaMmqrProvider,index}.ts` | `createQr`, `renewQr`, `getStatus`, `verifyCallback`, optional `cancel` |
| `apps/web/lib/repositories/paymentAttemptRepository.ts` | Attempt queries |
| `apps/web/lib/services/gatewayPaymentService.ts` | Create, renew, reconcile, cancel |
| `apps/web/app/api/payments/attempts/route.ts` | Staff creates an attempt |
| `apps/web/app/api/payments/attempts/[id]/{route,renew/route,cancel/route,resolve/route}.ts` | Staff status and actions |
| `apps/web/app/api/public/orders/[orderId]/mmqr/route.ts` | Diner creates or reads the attempt; no amount accepted |
| `apps/web/app/api/public/webhooks/mmqr/[provider]/route.ts` | Callback, using the raw body |
| `apps/web/components/payments/MmqrDialog.tsx` | QR, amount, countdown, status |

`/api/public` already bypasses login in `middleware.ts`.

**Server-only settings:** `MMQR_PROVIDER`, `MMQR_RESTAURANT_ID`, and `YOMA_MMQR_*` for the merchant ID, client ID, client secret, hash key and webhook secret. QR creation is refused for any restaurant other than `MMQR_RESTAURANT_ID`. The mock provider refuses to start in production.

**New dependency (needs approval):** `@laranex/myanmar-payments`, MIT, no runtime dependencies. It is a `4.0.0-dev` prerelease from a third party, so pin the exact version, keep it inside the Yoma adapter, and review its signing code. The alternative is our own small client once we have Yoma's specification.

### Safety rules

1. Never accept an amount from a browser or a screenshot as proof.
2. A callback only triggers a status check. Yoma's callback has no amount, so it cannot confirm a bill alone.
3. Before cancelling, renewing, taking cash or releasing a table, check the provider first. If the provider cannot be reached, keep the attempt open and tell the cashier.
4. If a Yoma callback says paid but the current reference says pending, mark `NEEDS_REVIEW`. The diner may have paid the QR shown just before renewal.
5. A changed discount means a new attempt, never an edited amount.
6. Log references and states, never secrets or full callback bodies.

## 5. Tasks

Write the failing test first in each task. Regenerate types after each migration.

### Phase 0: currency and manual MMQR (no bank API needed)

- [ ] **0.1 Money.** Migration for the currency columns and for whole-kyat rounding in `process_payment()`. Add `calculateBill()`, and cap the discount at the subtotal as SQL does. *Tests:* the same cases give equal totals in SQL and TypeScript, for USD and MMK.
- [ ] **0.2 Display.** Replace hardcoded `$` in the 8 UI files. Add currency to owner settings. *Check:* no `$` amounts remain for an MMK restaurant.
- [ ] **0.3 Static MMQR.** Owner uploads the restaurant's code. Only the owner and super admin may change it, enforced in RLS or a trigger as well as the API, because swapping it redirects money. *Tests:* all 7 roles.
- [ ] **0.4 Cashier.** An "MMQR" button shows the static code and total, and requires a transaction number before confirming. *Test:* the number is stored in `payments.transaction_id`.

**Result:** the restaurant can take MMQR, confirmed by a person.

### Phase 1: automatic flow with the mock provider

- [ ] **1.1 Schema.** `payment_attempts`, enum, index, RLS, realtime publication. *Tests:* all 7 roles, and cross-restaurant access.
- [ ] **1.2 Functions.** Create, confirm, and the three guards. *Tests:* duplicate and simultaneous confirmation, cash against QR, release against QR, tax changed mid-payment, late payment on a cancelled order.
- [ ] **1.3 Provider interface and mock.** The mock can succeed, fail, expire, delay, and send duplicates.
- [ ] **1.4 Service and routes.** *Tests:* bad signature, unknown reference, wrong restaurant, provider timeout, repeated create returns the same attempt.
- [ ] **1.5 Reconciliation.** Status polling checks the provider at most every 5 seconds per attempt. The cashier page also rechecks open attempts when it refreshes.

### Phase 2: screens

- [ ] **2.1 Cashier dialog.** QR, amount, countdown, renew, cancel. Status is announced to screen readers.
- [ ] **2.2 Review list.** Managers see `NEEDS_REVIEW` payments and record the outcome.
- [ ] **2.3 Diner screen.** "Pay with MMQR" on the order tracker once the order is `READY`. A phone cannot scan itself, so offer "Save QR" for wallets that can read an image, plus "Ask staff to show the code".
- [ ] **2.4 Refund wording.** For MMQR payments, say that money is returned in the bank portal and require the portal reference.
- [ ] **2.5 E2E.** Cashier payment, diner payment, expiry and renewal, lost callback.

### Phase 3: Yoma sandbox (blocked on credentials)

- [ ] **3.1** Compare Yoma's official specification with section 2 and correct this plan.
- [ ] **3.2** Build the adapter and test it with Yoma's sample signatures.
- [ ] **3.3** Register the callback URL on a stable HTTPS address.
- [ ] **3.4** Test success, failure, expiry, and payment in the last seconds before renewal. Pay from at least two different wallets, one of them KBZPay.

### Phase 4: production

- [ ] **4.1** Confirm that the leaked Supabase `sb_secret_` key is revoked. Earlier notes say it was still active; not rechecked for this plan.
- [ ] **4.2** Run `security-auditor` and `code-reviewer` on the branch.
- [ ] **4.3** Make one small real payment and refund it in the portal.
- [ ] **4.4** Compare a full day of app records with the bank settlement report before adding restaurants.
- [ ] **4.5** Update `feature-spec.md`, `docs/tech-stack.md`, the affected files in `docs/workflows/`, `docs/workflow.md` and the user manual.

## 6. Decisions needed

| # | Decision | Recommendation | Blocks |
|---|---|---|---|
| 1 | Approve the new table, enum and columns | Approve | Phases 0 and 1 |
| 2 | First provider | Yoma MMQR, or your current bank if it offers an MMQR API | Phase 3 |
| 3 | Pilot restaurant and merchant account holder | One restaurant, its own account | Phase 3 |
| 4 | Third-party SDK or our own client | SDK, pinned | Phase 3 |

## 7. Questions for the bank

1. Can we have the current MMQR API specification, sandbox credentials and a test wallet?
2. Can every MMQR wallet pay the code, including KBZPay? Are there limits per wallet?
3. Is the QR lifetime 120 seconds, and can it be longer?
4. If a diner pays just as a QR is renewed, how do we find that payment?
5. Does the status response include the amount and transaction number?
6. Is there a refund or cancel API?
7. Do you require fixed IP addresses? We host on Vercel.
8. What are the fees, settlement times and onboarding documents?
9. May one platform account serve several restaurants, or does each need its own?

## Sources

- [Myanmar QR Code Specification, May 2023](https://myanmarpay.com.mm/frontend/assets/files/MyanmarQRSpecification.pdf) (official)
- [Yoma MMQR driver](https://laranex.vercel.app/node-myanmar-payments/drivers/yoma-mmqr) and [KBZ Pay driver](https://laranex.vercel.app/node-myanmar-payments/drivers/kbz-pay) (third party)
- [MyanMyanPay Node SDK](https://www.npmjs.com/package/mmpay-node-sdk) (the aggregator's SDK)
- [CB Pay MMQR](https://www.npmjs.com/package/@mmpay/cb-mmqr) and [AYA Pay MMQR](https://github.com/nawing/AYA-Pay-Merchant-Api) (unofficial)
