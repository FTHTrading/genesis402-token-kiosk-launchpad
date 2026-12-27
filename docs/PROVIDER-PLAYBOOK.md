# Future Provider Automation Playbook

Use this Launchpad to scaffold, test, audit, and ship any new x402 provider adapter in minutes.

---

## 1. Scaffold a New Adapter (1 Command)

```bash
npm run scaffold -- \
  --slug acme-x402 \
  --display "Acme x402 Gateway" \
  --origin https://api.acme-x402.example \
  --topup-path /v1/topup
```

Or use **Panel 5 ("Automated Future Provider Scaffolder")** in the Launchpad web UI (`http://127.0.0.1:4020`) to preview the exact generated files and CLI command.

Generated structure in `generated/<slug>/` (or `--out <path>`):
- `package.json` (`genesis402-<slug>`, zero runtime dependencies, `typecheck`, `build`, `test`, `test:live`, `prepack`)
- `LICENSE` (all rights reserved, UnyKorn LLC)
- `README.md` (with `Primary source` and `x402 only` documentation gates)
- `tsconfig.json` / `tsconfig.build.json` (strict ESM + `.d.ts` output)
- `src/money.ts` (integer-only `bigint` micro-USDC math)
- `src/index.ts` (unpaid quote, guarded fetch, quote-bound signature validation, post-send `paid: "unknown"` handling)
- `test/adapter.test.ts` (local `127.0.0.1` fake rail tests)
- `test/live-contract.test.ts` (opt-in unpaid contract test)

---

## 2. Validate Locally

```bash
cd generated/<slug>
npm install
npm run typecheck
npm run build
npm test
```

---

## 3. Integrate into `FTHTrading/genesis402-plugins`

1. Create an isolated Git worktree branch from `origin/main` (never modify `main` directly).
2. Move the generated package into `plugins/<slug>` and vendor `shared/check-core.{mjs,d.mts}` via `npm run sync-core`.
3. Add optional `checkPayee.enabled` integration calling `runCheck` from `./vendor/check-core.mjs` before signing.
4. Register the new plugin in:
   - `scripts/sync-core.mjs`
   - `scripts/test-all.mjs`
   - `test/repo.test.mjs`
   - `test/pack.test.mjs`
   - `.github/workflows/ci.yml`
   - Root `README.md`
5. Run `npm test` at the repo root and confirm every suite (including `repo.test.mjs` wording/S5/license gates and `pack.test.mjs`) passes with zero failures.
6. Push the feature branch and open a PR for CI, Gitleaks, and CodeQL verification before merging.
