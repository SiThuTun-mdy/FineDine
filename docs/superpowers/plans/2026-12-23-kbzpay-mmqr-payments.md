# KBZPay (KPay) and MMQR Payments: Research and Plan

**Status:** proposed, not started. **Date:** 2026-12-23.

## 1. Summary

Add QR payment with automatic confirmation, in two steps:

1. **Phase 0, no gateway:** the restaurant shows its own static KBZPay or MMQR code, and the cashier confirms by hand, recording which wallet was used and the transaction number.
2. **Phases 1 to 4, gateway:** the server creates a per-order (dynamic) QR for the exact amount, and the provider's callback closes the bill.

KBZ's official specification could not be read. Every provider detail below is from third parties and must be confirmed before provider code is written.

## 2. Research

### KBZPay (third-party SDKs, unverified)

| Item | Reported |
|---|---|
| UAT | `http://api-uat.kbzpay.com/payment/gateway/uat/{precreate,queryorder}`; refund on `https://api-uat.kbzpay.com:18008/.../refund` |
| Production | `https://api.kbzpay.com/payment/gateway/{precreate,queryorder}`; refund on port `8008` |
| Request | `{"Request": {timestamp, method: "kbz.payment.precreate", nonce_str, notify_url, sign_type: "SHA256", sign, version: "1.0", biz_content: {appid, merch_code, merch_order_id, total_amount, trade_type, trans_currency: "MMK"}}}` |
| QR mode | `trade_type=PAY_BY_QRCODE`; response `Response.qrCode` is an EMVCo payload we render |
| Signature | sorted parameters plus `&key=<app key>`, SHA256, uppercase. Exact rules for nested and empty fields unconfirmed |
| Refund | may need a client TLS certificate |
| Access | UAT account, UAT wallet app, app ID and merchant details come from KBZ Bank |

**Not found:** callback payload, `trade_status` values, the required callback response, QR expiry, IP allowlisting.

The official entry point is `https://wap.kbzpay.com/pgw/uat/api/`; our fetch returned only a page title.

### MMQR

- Myanmar's national QR standard, based on EMVCo, under the Central Bank of Myanmar.
- Dynamic codes (point of initiation `12`) can carry the amount in field 54.
- The standard is not an API. A merchant gets one through a bank or wallet.
- One SDK says KBZ's QR mode returns an EMVCo/MMQR payload. **If KBZ confirms this, one integration covers KPay and MMQR.** This is the most important open question.
- Fallback for MMQR: Yoma Bank has an API that community SDKs wrap (OAuth token, checkout, QR generate, status check, HMAC-SHA256 callback).
- Aggregator alternative: Dinger offers KBZPay QR and PWA behind its own API. Its fees, settlement and MMQR support were not checked.

## 3. What the current code means for this

| Finding | Consequence |
|---|---|
| `process_payment()` accepts only `READY` orders, then completes the order, closes the session and frees the table | Customers pay after food is ready. Paying at order time would change the state machines and is out of scope |
| It accepts the `service_role` key | A verified callback can reuse it; `processed_by` will be NULL |
| `refund_payment()` only updates the database | A gateway payment would show refunded while no money moved |
| `release_table()` cancels unpaid orders | A customer can pay a live QR for a cancelled order |
| `/api/public` is already public in `middleware.ts` | A callback under it needs no middleware change |
| Prices are shown with `$`; restaurants have no currency | MMK needs currency support first |
| Tax is rounded to 2 decimals | MMK wallets likely expect whole kyat; a rounding rule is needed |
| Cashier "Digital Wallet" records no wallet name or reference | Phase 0 fills this gap |

## 4. Design

### Flow

```mermaid
sequenceDiagram
    participant U as Cashier or customer
    participant A as Next.js API
    participant D as Postgres
    participant P as Provider
    U->>A: request QR for order
    A->>D: create_payment_attempt (server computes amount)
    A->>P: precreate
    P-->>A: QR payload
    A-->>U: show QR
    P->>A: callback
    A->>A: verify signature
    A->>P: query order
    A->>D: confirm_gateway_payment
    D-->>U: realtime (cashier), polling (customer)
```

### Schema changes (new, flagged per CLAUDE.md)

- **Table `payment_attempts`:** `id`, `order_id`, `restaurant_id`, `provider`, `merch_order_id` (unique), `amount`, `tax_amount`, `discount_amount`, `currency`, `status` (`PENDING`, `PAID`, `FAILED`, `EXPIRED`, `NEEDS_REVIEW`), `qr_payload`, `provider_txn_id`, `raw_callback`, `expires_at`, `payment_id`, timestamps. RLS on; staff of the restaurant read it; only the server writes.
- A partial unique index allows one `PENDING` attempt per order.
- **Columns:** `restaurants.currency`; `payments.provider`.
- **Functions:** `create_payment_attempt()` and `confirm_gateway_payment()`. The second locks the attempt, returns early if already `PAID`, checks the amount, then calls `process_payment(..., 'DIGITAL_WALLET', provider_txn_id)`.
- `payment_method` keeps `DIGITAL_WALLET`; `provider` tells KPay from MMQR.

A separate table keeps `payments` as a record of money received, so existing history and revenue screens do not have to filter out abandoned QR codes.

### Code

| Path | Purpose |
|---|---|
| `apps/web/lib/payments/providers/{types,kbzpay,mock}.ts` | Adapter: `createQr`, `queryStatus`, `verifyCallback`, `close`, `refund` |
| `apps/web/lib/services/gatewayPaymentService.ts` | Attempt lifecycle |
| `apps/web/app/api/payments/qr/route.ts` | Staff creates a QR (role and restaurant check) |
| `apps/web/app/api/public/orders/[orderId]/pay/route.ts` | Customer creates a QR (rate limited, no client amount) |
| `apps/web/app/api/public/payments/[attemptId]/route.ts` | Status only, for polling |
| `apps/web/app/api/public/webhooks/kbzpay/route.ts` | Callback |

Secrets (`KBZPAY_APP_ID`, `KBZPAY_MERCH_CODE`, `KBZPAY_APP_KEY`, certificate) are server-only.

### Rules

- Never trust a client amount or a customer's screenshot.
- Confirm only after the signature, the merchant code, the amount and a status query all agree.
- A duplicate callback has no effect.
- Money received for an order that cannot be completed becomes `NEEDS_REVIEW` and is shown to the cashier.
- Before cash payment, table release or a new QR, query and close any pending attempt.
- Poll the provider while a QR is open, so a lost callback does not strand a bill.

### Customer on their own phone

A phone cannot scan its own screen. Options: the cashier or waiter displays the QR (build first); "save QR" for upload into the wallet app, if the wallet supports it; a KBZPay PWA redirect, if KBZ enables it for us.

## 5. Phases

| Phase | Work | Needs from outside | Done when |
|---|---|---|---|
| 0 | Currency and MMK formatting; kyat rounding in SQL and UI; wallet and reference fields on the cashier screen | Static merchant QR | A KPay or MMQR payment is recorded with its reference |
| 1 | Migration, both functions, adapter with mock provider, routes, tests | Nothing | Full flow passes against the mock, including duplicate callback, amount mismatch and released table |
| 2 | Cashier QR dialog, then customer "Pay" button; expiry and retry; accessible status text | Nothing | E2E passes with the mock |
| 3 | Real KBZPay adapter against UAT | KBZ spec and UAT credentials | A UAT payment and a failed payment both settle correctly |
| 4 | Gateway refund before `refund_payment()`; reconciliation; production keys | Certificate, production approval | A real small payment is made and refunded |

Phases 0 to 2 can start now. Each migration is new; regenerate types after it.

### Tests

- Unit: signing (against KBZ's sample vectors), adapter, service.
- DB: both functions, concurrent callbacks.
- RLS: all 7 roles on `payment_attempts`.
- E2E: cashier QR, customer QR.

## 6. Decisions needed

1. **Merchant model:** one merchant account for a pilot (recommended), or one per restaurant, which needs encrypted credential storage such as Supabase Vault.
2. **Refunds in the first release:** manual in the KBZ merchant portal with the app recording it (recommended), or through the API.
3. **Who starts payment:** cashier first (recommended), then customer.
4. **Currency:** MMK only, or configurable per restaurant (recommended).

## 7. Questions for KBZ

1. Current merchant QR specification, with signing examples.
2. Does `PAY_BY_QRCODE` return an MMQR code that other wallets can pay? If not, how do we get dynamic MMQR?
3. Callback fields, status values, required response and retry schedule.
4. QR expiry; query and close behaviour.
5. Is a client certificate or IP allowlist required? Our hosting is Vercel, which may not give a fixed outbound IP by default.
6. Is PWA payment available to us?
7. Fees, settlement timing, onboarding documents.

## 8. Before production

Earlier session notes (2026-12-22) say a leaked Supabase `sb_secret_` key was still valid and present in old Vercel deployments. Not re-checked here. Revoke it before real money goes through this system.

## Sources

- [hakhant/myanmar-payments](https://packagist.org/packages/hakhant/myanmar-payments) (third party)
- [laranex/laravel-myanmar-payments](https://github.com/laranex/laravel-myanmar-payments) (third party)
- [Dinger Pay API](https://www.dinger.asia/payAPI/eng)
- [MyanmarPay](https://en.wikipedia.org/wiki/MyanmarPay)
- [MMQR payment confirmation](https://www.szzcs.com/blog/mmqr-payments-myanmar.html) (vendor blog)
- [MMQR specification](https://myanmarpay.gov.mm/frontend/assets/files/MyanmarQRSpecification.pdf) (linked by the blog; not read)
