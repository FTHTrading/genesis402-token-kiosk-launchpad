# x402 v2 Protocol & Guarded Fetch Specification

## Two-Step Challenge / Settlement Flow

1. **Unpaid Quote (`paid: false`)**:
   - Client sends `POST /v1/topup` with body `{"amount":<exact-decimal>}` and **no** `X-Payment` or `PAYMENT-SIGNATURE` header.
   - Server responds `HTTP 402` with a Base64-encoded JSON `payment-required` header (and JSON body fallback) containing `x402Version: 2` and `accepts[]`.
   - Every accepted lane specifies `scheme: "exact"`, `network` (`eip155:8453` or `eip155:42161`), `amount`/`maxAmountRequired` (atomic 6-decimal integer string), `asset` (token address), `payTo` (`0x` address), and `extra.assetTransferMethod` (`eip3009` or `permit2`).

2. **Guarded Payment Execution**:
   - `guardedTopupFetchFor(origin, quote)` enforces:
     - **Target pinning**: Only `origin + "/v1/topup"` is reachable.
     - **No redirects**: `redirect: "manual"` with immediate abort on any `3xx` status.
     - **x402 only**: Refuses MPP credentials (`Authorization: Payment ...` or `Payment-Authorization` header) and strips `WWW-Authenticate` on `402`.
     - **Single payment header**: Refuses requests carrying both `X-Payment` and `PAYMENT-SIGNATURE`.
     - **Canonical header decoding**: Reads raw JSON or canonical padded Base64 that round-trips identically (`Buffer.from(text, "utf8").toString("base64") === s`).
     - **Quote binding**: Rejects any outgoing payment whose `accepted` lane (`amount`, `asset`, `network`, `payTo`) or signed authorization deviates from the confirmed quote.

---

## ERC-3009 vs Permit2 Payload Verification

- **ERC-3009 (`eip3009`, USDC on Base & Arbitrum)**:
  - Inspects `payload.authorization` (and `payload.auth` / top-level aliases) and requires `String(auth.value) === quote.atomic` and `auth.to.toLowerCase() === quote.payTo.toLowerCase()`.
- **Permit2 (`permit2`, USDT on Base & Arbitrum)**:
  - Inspects `payload.permit2Authorization`, `payload.permit`, `payload.transferDetails`, and fallback `authorization` objects.
  - Requires at least one present amount field (`permitted.amount`, `transferDetails.requestedAmount`, etc.) equal to `quote.atomic` and at least one recipient field (`witness.to`, `transferDetails.to`, etc.) equal to `quote.payTo`, and rejects any conflicting amount, recipient, or token address.

---

## Post-Send Ambiguity (`paid: "unknown"`)

Once `guard.paymentSent` flips to `true` (an approved payment header left the process):
- Any network failure, timeout, redirect, or non-`200` HTTP status is reported as `status: "unknown"`, `paid: "unknown"`, with:
  > `"Your payment may already have been taken. Do not pay again."`
- Callers must inspect `GET /v1/topups/{wallet}` or `GET /v1/balance/{wallet}` before retrying.
