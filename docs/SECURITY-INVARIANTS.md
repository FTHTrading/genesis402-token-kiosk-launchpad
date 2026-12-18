# Security & Architectural Invariants

1. **Rails, Not Vaults**
   - Every adapter, probe, and server endpoint operates strictly as non-custodial client/verification infrastructure.
   - No component holds omnibus user funds, executes pooled settlement, or asks for/reads private keys, seed phrases, or mnemonics.

2. **Integer-Only Financial Math (`bigint`)**
   - All USD/micro-USDC conversions, caps, confirmations, and balances (`1_000_000n = $1.00`) use `bigint` integer arithmetic in `src/lib/money.ts` and scaffolded `src/money.ts` modules.
   - Decimal request payloads (`{"amount":5}` or `{"amount":1.25}`) are formatted directly from `bigint` quotient/remainder without floating-point `Number` intermediate values.

3. **Zero Embedded Secrets or Live State Fabrication**
   - Neither this Launchpad nor `FTHTrading/genesis402-plugins/plugins/token-kiosk` stores API keys, promo codes, or wallet secrets.
   - `scripts/run-benchmark.mjs` reads `TOKEN_KIOSK_API_KEY` solely from the caller's runtime shell when explicitly invoked.
   - Live probes query real endpoints and surface genuine HTTP statuses, latencies, and errors; recorded historical benchmarks live strictly in `data/benchmarks-2026-12-17.json` labeled as historical.

4. **Network & Protocol Guards**
   - Origins must be `https://` (or `http://localhost` / `127.0.0.1` / `[::1]` for local testing).
   - Fetches enforce `redirect: "manual"`, bounded byte caps (`256 KB` for quotes/auth, `2 MB` for model/pricing catalogs), and x402-only payment headers.
   - Scanned automatically in CI via Gitleaks and CodeQL (`javascript-typescript`).
