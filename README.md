# Genesis402 x GAIB Token Kiosk — 1-Click Launchpad & Provider Automation

Full-system documentation, live unpaid x402 contract console, historical benchmark ledger, and automated 1-click x402 provider adapter scaffolder connecting **Genesis402 by UnyKorn** (`https://twin.unykorn.org`) with **GAIB Token Kiosk** (`https://api-token-kiosk.gaib.ai`) and `FTHTrading/genesis402-plugins`.

Operated by **UnyKorn LLC (Wyoming)** · Contact: `kevan@unykorn.org`

---

## 1-Click Launch

Requires **Node.js 22.18+** (uses Node's native TypeScript execution with zero runtime npm dependencies).

| Platform / Mode | 1-Click Command | What It Does |
|---|---|---|
| **Live Hosted Console** | `https://console.genesis402.com` | Cloudflare Worker edge deployment of this Launchpad (unpaid probes only, zero keys). |
| **SKU One-Pager ($2,500)** | `https://console.genesis402.com/one-pager` | Managed Console + Adapter Generation commercial one-pager (`$499` / `$2,500` / `$7,500`). |
| **Windows (PowerShell)** | `.\start.ps1` | Checks Node `>=22.18`, installs dev dependencies if missing, runs `npm test`, starts the Launchpad on `http://127.0.0.1:4020`, and opens your browser. Pass `-NoBrowser` for headless runs. |
| **macOS / Linux** | `./start.sh` | Same automated check, test gate, server start on `http://127.0.0.1:4020`, and browser launch (`--no-browser` supported). |
| **Direct Node** | `npm start` | Launches `node src/server.ts` immediately on `http://127.0.0.1:4020`. |
| **Live Contract Check** | `npm run verify:live` | Executes unpaid x402 probes against `twin.unykorn.org` and `api-token-kiosk.gaib.ai` (zero funds spent). |
| **Docker Compose** | `docker compose up --build` | Runs the Launchpad on `http://127.0.0.1:4020` inside Node 22 Alpine. |
| **GitHub Codespaces** | Open in Codespaces | Preconfigured `.devcontainer/devcontainer.json` installs dependencies, runs `npm test`, and forwards port `4020`. |
| **Scaffold Future Rail** | `npm run scaffold -- --slug <name> --display "<Title>" --origin <https://...>` | Generates a complete zero-dependency x402 adapter package (`src/`, `test/`, `README.md`, `LICENSE`, `package.json`). |

---

## Ecosystem Map

| Component | Location | Role | Status |
|---|---|---|---|
| **Genesis402 Rail** | `https://twin.unykorn.org` (`genesis402.com`) | Pre-transaction address screening (`POST /check/address`, \$0.01 USDC on Base, x402 v2 `exact`) | Live |
| **GAIB Token Kiosk** | `https://api-token-kiosk.gaib.ai` (`token-kiosk.gaib.ai`) | Crypto-native OpenAI-compatible LLM gateway funded via x402 `POST /v1/topup` (Base & Arbitrum USDC/USDT) or SIWE | Live |
| **Production Adapter** | `FTHTrading/genesis402-plugins/plugins/token-kiosk` | `genesis402-token-kiosk` package (PR #18 merged to `main` at commit `7de78bf`) | Merged on `main` |
| **Launchpad & Scaffolder** | `FTHTrading/genesis402-token-kiosk-launchpad` (this repo) | 1-click live inspector UI, unpaid contract monitor, recorded 2026-12-17 benchmarks, and automated provider generator | Active |

---

## System Flow

```mermaid
flowchart LR
  Caller["Agent or Developer"] -->|"1. Unpaid POST /v1/topup"| TK["GAIB Token Kiosk (api-token-kiosk.gaib.ai)"]
  TK -->|"2. HTTP 402 + 4 x402 v2 lanes + payTo"| Caller
  Caller -->|"3. Optional POST /check/address on payTo ($0.01)"| G402["Genesis402 Rail (twin.unykorn.org)"]
  G402 -->|"4. Verdict: pass | review | block + signed receipt"| Caller
  Caller -->|"5. Guarded POST /v1/topup + X-Payment (eip3009 or permit2)"| TK
  TK -->|"6. HTTP 200 credited_usdc + balance_usdc"| Caller
  Caller -->|"7. Bearer sk-... POST /v1/chat/completions"| TK
```

---

## Documentation Index

- [Architecture & Wire Contracts](docs/ARCHITECTURE.md) — End-to-end topology, SIWE key minting, and Base/Arbitrum USDC & USDT settlement contracts.
- [2026-12-17 Benchmark Ledger](docs/BENCHMARKS-2026-12-17.md) — Recorded 9-model × 15-prompt benchmark results (`$0.15` total spend), findings, and CLI reproduction guide.
- [x402 v2 Protocol Specification](docs/X402-PROTOCOL.md) — Payment header encoding, ERC-3009 vs Permit2 validation, guarded fetch rules, MPP refusal, and post-send ambiguity handling.
- [Future Provider Playbook](docs/PROVIDER-PLAYBOOK.md) — How to generate, verify, audit, and submit any new x402 provider adapter in minutes.
- [Security Invariants](docs/SECURITY-INVARIANTS.md) — Non-custodial rails-not-vaults rules, integer-only `bigint` financial math, zero-key storage, and CI gates.
- [Operator Console SKU One-Pager](docs/SKU-OPERATOR-CONSOLE-ONE-PAGER.md) — `$499` / `$2,500` / `$7,500` packaging and drop-in cards for `hire.unykorn.ai` and `launch.unykorn.org`.
- [BitGo & Paxos Daily Recon Checklist](docs/BITGO-RECON-CHECKLIST.md) — Read-only x402 service-fee inflow reconciliation for `0x7d9a65d06dcc435a52D5880C6310Bd6E96c156DB`.
- [Operations Runbook](docs/RUNBOOK.md) — Local startup, Docker, Codespaces, live unpaid contract monitoring, and troubleshooting.

---

## License

Copyright (c) 2026 UnyKorn LLC (`LICENSE`). All rights reserved, see [LICENSE](LICENSE).
