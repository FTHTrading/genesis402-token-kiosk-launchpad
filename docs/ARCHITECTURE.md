# Architecture & Wire Contracts

## Overview

The **Genesis402 x GAIB Token Kiosk** integration composes two independent x402 v2 infrastructure layers without centralizing custody or storing private keys:

1. **GAIB Token Kiosk (`https://api-token-kiosk.gaib.ai`)**: Credit-based, OpenAI-compatible LLM gateway supporting SIWE (EIP-4361) API key provisioning (`POST /v1/auth/keys`) and two-step x402 stablecoin top-ups (`POST /v1/topup`).
2. **Genesis402 Rail (`https://twin.unykorn.org`)**: Pre-transaction address risk and sanctions screening (`POST /check/address`, \$0.01 USDC on Base) that lets an autonomous agent screen Token Kiosk's `payTo` settlement address before signing any x402 payment payload.
3. **Production Plugin (`FTHTrading/genesis402-plugins/plugins/token-kiosk`)**: Merged via PR #18 (`7de78bf`), exporting `genesis402-token-kiosk` with integer-only `bigint` micro-USDC math and guarded fetch enforcement.

---

## Live Settlement Lanes (`POST /v1/topup`)

| Network | CAIP-2 ID | Asset | Token Contract | Transfer Method |
|---|---|---|---|---|
| Base Mainnet | `eip155:8453` | USDC | `0x833589fcd6edb6e08f4c7c32d4f71b54bda02913` | `eip3009` (`transferWithAuthorization`) |
| Base Mainnet | `eip155:8453` | USDT | `0xfde4c96c8593536e31f229ea8f37b2ada2699bb2` | `permit2` |
| Arbitrum One | `eip155:42161` | USDC | `0xaf88d065e77c8cc2239327c5edb3a432268e5831` | `eip3009` (`transferWithAuthorization`) |
| Arbitrum One | `eip155:42161` | USDT | `0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9` | `permit2` |

---

## Sequence 1: Check-Before-You-Pay Top-Up

```mermaid
sequenceDiagram
  participant Agent as Agent / Caller
  participant Adapter as genesis402-token-kiosk
  participant G402 as Genesis402 (twin.unykorn.org)
  participant TK as Token Kiosk (api-token-kiosk.gaib.ai)

  Agent->>Adapter: topupBalance({ amountUsd: "5.00" }, opts)
  Adapter->>TK: POST /v1/topup {"amount":5} (no X-Payment)
  TK-->>Adapter: HTTP 402 + payment-required (4 lanes, payTo)
  opt checkPayee.enabled = true
    Adapter->>G402: POST /check/address {"params":{"value":payTo,"chain":"base"}}
    G402-->>Adapter: HTTP 402 ($0.01) -> paid -> pass | review | block
    alt verdict == block
      Adapter-->>Agent: status="payee_blocked", paid=false
    end
  end
  Adapter->>Adapter: Verify microUsdc <= cap and confirmed >= quote
  Agent->>Adapter: Caller signs x402 v2 X-Payment (eip3009 or permit2)
  Adapter->>Adapter: guardedTopupFetchFor validates payload vs quote
  Adapter->>TK: POST /v1/topup {"amount":5} + X-Payment
  TK-->>Adapter: HTTP 200 {credited_usdc, balance_usdc} + payment-response
  Adapter-->>Agent: status="topped_up", paid=true, bigint balances
```

---

## Sequence 2: Headless SIWE API Key Provisioning

```mermaid
sequenceDiagram
  participant Wallet as Caller Wallet (EIP-4361 Signer)
  participant TK as Token Kiosk (/v1/auth/*)

  Wallet->>TK: GET /v1/auth/nonce
  TK-->>Wallet: 200 { nonce }
  Wallet->>Wallet: Build EIP-4361 SIWE message (chainId: 8453) & sign
  Wallet->>TK: POST /v1/auth/keys { message, signature, label, budget_usd, redeem_code? }
  TK-->>Wallet: 201 { id, label, key: "sk-..." }
  Wallet->>TK: GET /v1/balance/{wallet}
  TK-->>Wallet: 200 { wallet, available_usdc }
```

---

## Sequence 3: Inference & 402 Top-Up Recovery

```mermaid
sequenceDiagram
  participant App as Application
  participant TK as Token Kiosk (/v1/chat/completions)

  App->>TK: POST /v1/chat/completions (Bearer sk-...)
  alt Sufficient Credit
    TK-->>App: 200 + x-token-kiosk-routed-model / router-tier / router-latency-ms
  else Insufficient Credit
    TK-->>App: 402 INSUFFICIENT_BALANCE (topup at POST /v1/topup)
    App->>App: Trigger topupBalance() over x402, then retry completion
  end
```
