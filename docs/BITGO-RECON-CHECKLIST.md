# BitGo Enterprise & Paxos Daily x402 Reconciliation Checklist

> **Scope & Legal Boundary:** UnyKorn LLC operates strictly as non-custodial software and x402 service-fee infrastructure (`Rails, Not Vaults`). Zero client funds are held. This checklist covers **UnyKorn LLC's own earned x402 service-fee inflows** only, in read-only reconciliation mode, with **zero automated withdrawals or key exports**.

---

## Live Collector Addresses

| Role | Address / Identifier | Chain / Scope | Source |
|---|---|---|---|
| **Genesis402 Rail `payTo` (UnyKorn Treasury)** | `0x7d9a65d06dcc435a52D5880C6310Bd6E96c156DB` | Base (`eip155:8453`) + Polygon (`eip155:137`) | `https://twin.unykorn.org/.well-known/x402` |
| **Settlement Twin (`settlement-01`)** | `0x69595cce62bD0D128d5760774406bb253Ea97DB1` | Base (`eip155:8453`) | Control Desk wallet roster |
| **GAIB Token Kiosk `payTo` (External Provider)** | `0xc9c7ec59a13d5b6d9d3c810095dd29884d615899` | Base + Arbitrum USDC/USDT | `POST https://api-token-kiosk.gaib.ai/v1/topup` |
| **BitGo Enterprise Qualified Custody** | `PENDING_OPERATOR_ASSIGNMENT` (`BITGO_BASE_USDC_DEPOSIT_ADDRESS`) | Base / Polygon USDC | Assigned by operator in session |
| **Paxos / itBit Settlement Reference** | `PENDING_OPERATOR_ASSIGNMENT` (`PAXOS_ACCOUNT_REF`) | USD off-ramp | Assigned by operator in session |

---

## Daily 5-Step Reconciliation Loop

1. **Unpaid 402 Contract Verification**
   - Query `GET https://console.genesis402.com/api/recon/summary` (or `npm run verify:live`).
   - Confirm `collectors.payToMatch === true` (`genesis402PayToLive` equals `0x7d9a65d06dcc435a52D5880C6310Bd6E96c156DB`). If `false`, halt all sweeps immediately and investigate DNS/Worker config.

2. **Integer Micro-USDC Inflow Tally**
   - Aggregate paid x402 receipts (`payment-response` settlement hashes) on Base, Polygon, and Solana using integer `bigint` micro-USDC (`1_000_000n = $1.00`), zero floating-point rounding.

3. **BitGo Enterprise Qualified Custody Deposit Match**
   - Once `BITGO_BASE_USDC_DEPOSIT_ADDRESS` is configured as a non-secret Worker/env variable, verify any operator-approved sweep transaction hash against the BitGo Enterprise deposit address.
   - **Hold Rule:** Never execute an automated sweep or private-key export. Every treasury movement requires explicit operator approval (`APPROVE <id>`).

4. **Paxos / itBit USD Conversion Recon**
   - Match settled USDC inflows moved from custody against Paxos/itBit USD conversion statements (`PAXOS_ACCOUNT_REF`).

5. **Outbound Domain & Vendor Burn Audit**
   - Reconcile daily net rail revenue against Cloudflare, domain renewals, and LLM gateway top-ups (`GET /v1/balance/{wallet}`), flagging any leftover non-UnyKorn vendor hostnames for retirement.
