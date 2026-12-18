// Standalone reproducible benchmark harness for GAIB Token Kiosk (/v1/chat/completions).
// Reads caller's bearer token strictly from TOKEN_KIOSK_API_KEY env var at runtime (never embeds secrets).
import fs from "node:fs";
import path from "node:path";

const apiKey = process.env.TOKEN_KIOSK_API_KEY;
if (!apiKey) {
  console.error("TOKEN_KIOSK_API_KEY is not set. Export your Token Kiosk sk-... key in the local shell before running `npm run bench`.");
  process.exit(1);
}

const args = process.argv.slice(2);
const getArg = (flag, def) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};

const origin = (getArg("--origin", "https://api-token-kiosk.gaib.ai")).replace(/\/$/, "");
const maxTokens = Number(getArg("--max-tokens", "1500"));
const models = getArg("--models", "qwen4-35b-a3b,inkling-2-mini,deepseek-v4.1-flash-1214,mistral-5-nano,auto-cheap")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const PROMPTS = [
  { group: "extract", prompt: 'Extract JSON {"city","amount"} only: "Invoice for Austin totaling $420".', check: (t) => t.includes("Austin") && t.includes("420") },
  { group: "extract", prompt: 'Extract JSON {"ticker","chain"} only: "USDC settlement on Base mainnet".', check: (t) => /usdc/i.test(t) && /base/i.test(t) },
  { group: "extract", prompt: 'Extract JSON {"port","protocol"} only: "Listen on 4020 over HTTP".', check: (t) => t.includes("4020") && /http/i.test(t) },
  { group: "extract", prompt: 'Extract JSON {"asset","method"} only: "USDT uses Permit2 authorization".', check: (t) => /usdt/i.test(t) && /permit2/i.test(t) },
  { group: "extract", prompt: 'Extract JSON {"status","code"} only: "Server returned HTTP 402 Payment Required".', check: (t) => t.includes("402") },
  { group: "summary", prompt: "Summarize in one sentence: x402 quotes price and payee before payment is signed.", check: (t) => t.trim().length > 10 && /x402|price|pay/i.test(t) },
  { group: "summary", prompt: "Summarize in one sentence: Base chain ID 8453 settles ERC-3009 USDC transfers.", check: (t) => /8453|usdc|base/i.test(t) },
  { group: "summary", prompt: "Summarize in one sentence: Integer micro-USDC avoids floating-point rounding drift.", check: (t) => /integer|micro|round|float/i.test(t) },
  { group: "summary", prompt: "Summarize in one sentence: Pre-payment checks screen payee addresses before signing.", check: (t) => /pay|address|check|screen/i.test(t) },
  { group: "summary", prompt: "Summarize in one sentence: SIWE binds a wallet nonce to API key provisioning.", check: (t) => /siwe|nonce|key|wallet/i.test(t) },
  { group: "translate", prompt: 'Translate to Spanish only: "Payment required before execution."', check: (t) => /pago/i.test(t) },
  { group: "translate", prompt: 'Translate to Spanish only: "Good morning, verify the address."', check: (t) => /buenos|direcci/i.test(t) },
  { group: "translate", prompt: 'Translate to Spanish only: "No private keys are stored here."', check: (t) => /claves|llaves|privadas/i.test(t) },
  { group: "translate", prompt: 'Translate to Spanish only: "Balance credited on Base network."', check: (t) => /saldo|red|base/i.test(t) },
  { group: "translate", prompt: 'Translate to Spanish only: "Rate limit exceeded, retry later."', check: (t) => /l[ií]mite|tarde|intent/i.test(t) },
];

const median = (nums) => {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
};

const summary = [];
for (const model of models) {
  let passed = 0;
  const latencies = [];
  const statuses = {};
  for (const item of PROMPTS) {
    const t0 = Date.now();
    const res = await fetch(`${origin}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages: [{ role: "user", content: item.prompt }], max_tokens: maxTokens, temperature: 0 }),
    });
    const dt = Date.now() - t0;
    statuses[res.status] = (statuses[res.status] || 0) + 1;
    if (res.status === 200) {
      latencies.push(dt);
      const j = await res.json().catch(() => ({}));
      const txt = j?.choices?.[0]?.message?.content || "";
      if (item.check(txt)) passed++;
    }
  }
  summary.push({ model, passed, total: PROMPTS.length, medianMs: median(latencies), statuses });
  console.log(`${model.padEnd(28)} ${passed}/${PROMPTS.length}  medianMs=${median(latencies) ?? "-"}  statuses=${JSON.stringify(statuses)}`);
}

fs.mkdirSync("reports", { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const jsonPath = path.join("reports", `bench-${stamp}.json`);
fs.writeFileSync(jsonPath, JSON.stringify({ at: new Date().toISOString(), origin, maxTokens, summary }, null, 2));
console.log(`Saved report: ${jsonPath}`);
