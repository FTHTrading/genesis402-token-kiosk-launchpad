# Operations Runbook

## 1. Local 1-Click Launch

### Windows (PowerShell 5.1+)
```powershell
.\start.ps1
# Headless (no browser tab):
.\start.ps1 -NoBrowser
```

### macOS / Linux
```bash
chmod +x start.sh
./start.sh
# Headless:
./start.sh --no-browser
```

The launcher verifies Node.js `>=22.18`, installs `devDependencies` if `node_modules` is absent, executes `npm test`, and starts the Launchpad on `http://127.0.0.1:4020`.

---

## 2. Docker & Codespaces

- **Docker Compose:**
  ```bash
  docker compose up --build
  ```
  Exposes `http://127.0.0.1:4020` (`HOST=0.0.0.0`, `PORT=4020`).
- **GitHub Codespaces:** Open the repository in Codespaces; `.devcontainer/devcontainer.json` automatically runs `npm ci && npm test` and forwards port `4020`.

---

## 3. Unpaid Live Contract Verification

Run anytime with zero funds spent:
```bash
npm run verify:live
```
Verifies:
- `GET https://twin.unykorn.org/.well-known/x402` and unpaid `POST /check/address` (`402`, `10000` atomic USDC on Base)
- `GET https://api-token-kiosk.gaib.ai/health`, `/v1/models`, `/v1/pricings`, and unpaid `POST /v1/topup` (`402` with 4 Base/Arbitrum USDC/USDT lanes)
- Composed check-before-topup handshake (`POST /v1/topup` → `POST /check/address` on `payTo`)
- Public `GET /v1/balance/{wallet}`

GitHub Actions also runs `.github/workflows/live-contract-monitor.yml` daily at `08:00 UTC` (and via manual `workflow_dispatch`).

---

## 4. Troubleshooting

| Symptom | Cause | Resolution |
|---|---|---|
| `Node.js >= 22.18 required` | Older Node runtime on PATH | Upgrade to Node `22.18+` or `24.x` (required for native TypeScript stripping). |
| `403 error code: 1010` from Python scripts | Cloudflare blocks default `Python-urllib` User-Agent | Use Node `fetch` (`npm run verify:live` or `npm start`) or supply a standard HTTP User-Agent. |
| `TOKEN_KIOSK_API_KEY is not set` on `npm run bench` | Runtime benchmark key not exported | Export your own `sk-...` key in the shell before running `npm run bench`. |
