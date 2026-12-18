# Recorded Benchmark Ledger (2026-12-17)

> **Historical Record Notice:** These measurements were recorded on **2026-12-17** against live `https://api-token-kiosk.gaib.ai/v1` using the \$5.00 test credit redeemed via headless EIP-4361 SIWE (`chainId: 8453`). They are stored in [`data/benchmarks-2026-12-17.json`](../data/benchmarks-2026-12-17.json) and never emitted as live telemetry.

---

## Pass 1 — Smoke Test

- **Prompt:** Single 8-field structured JSON extraction prompt run across 9 models.
- **Outcome:** 8 of 9 models returned all 8 fields correctly.
- **Token cap finding:** `inkling-2-mini` exhausted its `300`-token cap before closing the JSON object due to hidden reasoning tokens.
- **Latency:** Fast models answered in `1.7` to `2.2 s`; `auto` and `auto-cheap` both routed to `deepseek-v4.1-flash-1017-free` in ~`10 s`.
- **Total cost:** Under `\$0.01`.

---

## Pass 2 — Full 135-Call Benchmark Suite

- **Scope:** 9 models × 15 prompts each (5 structured extraction, 5 concise summaries, 5 English-to-Spanish translations), scored deterministically against fixed answers with `max_tokens: 1500`.
- **Total spend:** `\$0.15` of the `\$5.00` test credit (`~$4.85` remaining).

| Model | Score | Median Latency | Status | Observations |
|---|---|---|---|---|
| `qwen4-35b-a3b` | `15/15` (`100/100`) | — | Passed | 15/15 once `max_tokens` was raised to `1500` (~`\$0.001` for all 15 calls). |
| `inkling-2-mini` | `15/15` (`100/100`) | — | Passed | 15/15 once `max_tokens` was raised to `1500` (~`\$0.001` for all 15 calls). |
| `deepseek-v4.1-flash-1214` | `99/100` | `1.9 s` | Passed | Fastest non-free model in the run. |
| `auto-cheap` | `99/100` | `6.9 s` | Passed | Auto-routed to `deepseek-v4.1-flash-1017-free`. |
| `mistral-5-nano` | `98/100` | `2.0 s` | Passed | Consistent 2.0s median response time. |
| `gpt-6.2-sol` | `97/100` | — | Passed | Passed across extraction, summary, and translation. |
| `glm-5.4` | `95/100` | — | Passed | Passed all three task groups. |
| `lfm-3-1.7b:free` | `0/15` | — | Rate Limited | Returned HTTP `429` (`Rate limit exceeded`) on all 15 calls. |
| `claude-fable-5.2` | Partial | — | 402 Reservation Flagged | First few sequential calls succeeded; subsequent calls returned HTTP `402` (`"would exceed your available credits given your current in-flight requests"` / `"This request's maximum cost exceeds your available credits"`) with ~`\$4.85` balance against ~`\$0.05` per-call max. A single call after a pause succeeded; flagged to Hung (`hung.cheng@gaib.ai`). |

---

## Reproducing Benchmarks Locally

Set your own runtime token in your shell (never commit keys to disk) and run:

```bash
export TOKEN_KIOSK_API_KEY="sk-..."
npm run bench -- --models qwen4-35b-a3b,deepseek-v4.1-flash-1214,mistral-5-nano --max-tokens 1500
```

Reports are written to `reports/bench-<timestamp>.json` (git-ignored).
