# UnyKorn x402 Operator Console — Commercial One-Pager & Drop-In Cards

**Live Demo Console:** https://console.genesis402.com  
**Printable One-Pager:** https://console.genesis402.com/one-pager  
**Operated by:** UnyKorn LLC (Wyoming) · `kevan@unykorn.org`

---

## Hero Offer: Managed Console + Custom Adapter Generation — `$2,500`

Deploy a production-ready x402 v2 operator console and custom provider adapter under your own brand and keys—without writing custody code or risking floating-point settlement drift.

### What Ships
- **Edge-Hosted Operator Console (`console.genesis402.com` architecture):** Cloudflare Worker + Web-Standard TypeScript console with zero runtime npm dependencies, Refractive Alabaster / Obsidian Copper UI, and live unpaid 402 probes.
- **1 Custom x402 Provider Adapter Scaffolded & Tested:** Complete `genesis402-<provider>` TypeScript package with integer-only `bigint` micro-USDC math (`1_000_000n = $1.00`), guarded `fetch` enforcement (`eip3009` + `permit2`), and optional Genesis402 pre-payment `payTo` screening.
- **Daily Unpaid Contract Monitor:** Automated GitHub Actions / Worker probes verifying `payTo`, lanes, and latency with zero funds spent.
- **Full Documentation & Handoff:** Architecture diagrams, x402 v2 protocol spec, BitGo/Paxos read-only recon checklist, and 1-click local/Docker/Codespaces launchers.

---

## Three-Tier Commercial Packaging

| Tier | Price | Deliverables | Existing Checkout / Routing |
|---|---|---|---|
| **Self-Serve Launchpad & Docs Pack** | **`$499`** *(docs-only `$199`)* | Full Launchpad repo, 1-click launchers, `npm run scaffold` CLI, recorded benchmark ledger, and protocol/security docs | `https://buy.stripe.com/9B66oIbafg9AdWNdX49AA07` (`$499`) · `https://buy.stripe.com/8x200kcej2iK1a11ai9AA06` (`$199`) |
| **Managed Console + Adapter Generation** *(Primary CTA)* | **`$2,500`** | Aligns with x402 Paywall Setup floor: edge-hosted console + 1 custom x402 provider adapter scaffolded, tested, and handed off | Operator intake / Stripe invoice (`kevan@unykorn.org`) |
| **Full White-Label x402 Edge Pack** | **`$7,500`** | Branded multi-rail collect edge + custom provider onboarding + daily BitGo/Paxos recon setup + GEO surface | `https://buy.stripe.com/14A9AU1zF2iK8Ct06e9AA00` |

> **Infrastructure Boundary:** UnyKorn LLC provides non-custodial software and operational tooling only. Clients retain their own wallets and API keys. Zero client funds are held by UnyKorn LLC. Not brokerage, not a security, not legal advice.

---

## Drop-In HTML Snippets for `hire.unykorn.ai` & `launch.unykorn.org`

### For `launch.unykorn.org` (`workers/unykorn-launch/unykorn-launch.js` `#offers` section)

```html
<div class="offer">
  <div>
    <div class="n">x402 Operator Console + Custom Adapter</div>
    <div class="d">Edge-hosted 402 console + 1 custom provider adapter scaffolded, tested, and handed off under your keys.</div>
  </div>
  <div class="p">$2,500</div>
  <a class="buy" href="https://console.genesis402.com/one-pager">Inspect</a>
</div>
```

### For `hire.unykorn.ai` CTA Card

```html
<section class="sku-card">
  <span class="kicker">Primary x402 Infrastructure SKU</span>
  <h3>UnyKorn x402 Operator Console — $2,500</h3>
  <p>Edge-hosted unpaid 402 contract console, integer micro-USDC guarded adapter generation, daily contract monitor, and BitGo/Paxos recon checklist. You own the code; clients keep the keys.</p>
  <div>
    <a href="https://console.genesis402.com">Launch Live Console</a>
    <a href="https://console.genesis402.com/one-pager">View SKU Tiers ($499 / $2,500 / $7,500)</a>
  </div>
</section>
```
