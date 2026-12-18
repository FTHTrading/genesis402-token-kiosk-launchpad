// Automated 1-click x402 provider plugin scaffolder for future Genesis402 integrations.
// Exports buildProviderFiles() for programmatic/UI preview and runs as a CLI when executed directly.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SLUG_RE = /^[a-z][a-z0-9-]{1,39}$/;

function toPascal(slug) {
  return slug
    .split("-")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join("");
}

function normalizeOrigin(raw) {
  const u = new URL(String(raw));
  if (u.protocol !== "https:" && !(u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname))) {
    throw new Error("origin must use https:// (or http://localhost for local testing)");
  }
  return u.origin;
}

export function buildProviderFiles(input) {
  const slug = String(input?.slug || "").trim().toLowerCase();
  if (!SLUG_RE.test(slug)) {
    throw new Error("slug must match /^[a-z][a-z0-9-]{1,39}$/ (lowercase letters, digits, hyphens)");
  }
  const displayName = String(input?.displayName || slug).trim();
  const origin = normalizeOrigin(input?.origin || `https://api.${slug}.example`);
  const topupPathRaw = String(input?.topupPath || "/v1/topup").trim();
  const topupPath = topupPathRaw.startsWith("/") ? topupPathRaw : `/${topupPathRaw}`;
  const networks = Array.isArray(input?.networks) && input.networks.length
    ? input.networks.map((n) => String(n))
    : ["eip155:8453", "eip155:42161"];
  const pascal = toPascal(slug);
  const envPrefix = slug.toUpperCase().replace(/[^A-Z0-9]/g, "_");

  const licenseText = `MIT License

Copyright (c) 2026 UnyKorn LLC

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;

  const pkgJson = JSON.stringify(
    {
      name: `genesis402-${slug}`,
      version: "0.1.0",
      description: `Genesis402 by UnyKorn: ${displayName} x402 provider adapter with integer micro-USDC math, guarded fetch, and optional Genesis402 pre-payment payee checks. Price shown before paying; never holds keys.`,
      type: "module",
      main: "dist/index.js",
      types: "dist/index.d.ts",
      exports: {
        ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
        "./package.json": "./package.json",
      },
      files: ["dist", "README.md", "LICENSE"],
      author: "UnyKorn LLC <kevan@unykorn.org>",
      license: "MIT",
      homepage: "https://genesis402.com",
      repository: {
        type: "git",
        url: "git+https://github.com/FTHTrading/genesis402-plugins.git",
        directory: `plugins/${slug}`,
      },
      keywords: [slug, "x402", "genesis402", "base", "arbitrum"],
      engines: { node: ">=22.18" },
      scripts: {
        build: "tsc -p tsconfig.build.json",
        typecheck: "tsc -p tsconfig.json --noEmit",
        test: "node --test test/adapter.test.ts",
        "test:live": "node --test test/live-contract.test.ts",
        prepack: "npm run build",
      },
      devDependencies: {
        "@types/node": "24.19.1",
        typescript: "5.9.3",
      },
    },
    null,
    2
  ) + "\n";

  const tsconfigJson = JSON.stringify(
    {
      compilerOptions: {
        target: "ES2022",
        module: "ESNext",
        moduleResolution: "Bundler",
        strict: true,
        skipLibCheck: true,
        allowImportingTsExtensions: true,
        rewriteRelativeImportExtensions: true,
        verbatimModuleSyntax: true,
        declaration: true,
        noEmit: true,
        types: ["node"],
      },
      include: ["src"],
    },
    null,
    2
  ) + "\n";

  const tsconfigBuildJson = JSON.stringify(
    {
      extends: "./tsconfig.json",
      compilerOptions: {
        noEmit: false,
        allowImportingTsExtensions: false,
        outDir: "dist",
        rootDir: "src",
      },
      include: ["src"],
    },
    null,
    2
  ) + "\n";

  const readmeMd = `# genesis402-${slug} (${displayName} Adapter)

**Genesis402 by UnyKorn** x402 provider adapter for ${displayName}. Price shown before you pay; never holds keys.

## Primary source
- Provider API Origin: ${origin}
- Adapter version: \`0.1.0\`

## How payment works
Payment is **x402 only**: MPP credentials (\`Authorization: Payment ...\`) are refused.
- Unpaid quotes run \`POST ${topupPath}\` first and return \`paid: false\`.
- Amounts, caps, confirmations, and balances use integer \`bigint\` micro-USDC (\`1_000_000n = $1.00\`).
- Guarded fetch pins requests to \`origin + ${topupPath}\`, refuses redirects, refuses dual payment headers, and checks outgoing payment headers against the quoted amount and \`payTo\`.
- Optional Genesis402 pre-payment screening runs \`POST /check/address\` on \`payTo\` before signing.
- This package never holds, reads, or asks for private keys.

## Develop
\`\`\`bash
npm install
npm run typecheck
npm run build
npm test
${envPrefix}_LIVE_CONTRACT=1 npm run test:live
\`\`\`
`;

  const moneyTs = `// Integer-only micro-USDC math (1 USD = 1_000_000 micro-USDC).
export const MICRO_USDC_PER_USD = 1_000_000n;
export const MIN_AMOUNT_MICRO_USDC = 1_000_000n;
export const DEFAULT_MAX_MICRO_USDC = 100_000_000n;

const USD_RE = /^(\\d+)(?:\\.(\\d{1,6}))?$/;
const INT_RE = /^\\d+$/;

export function parseUsdToMicroUsdc(raw: string): bigint | null {
  if (typeof raw !== "string") return null;
  const m = USD_RE.exec(raw.trim());
  if (!m) return null;
  return BigInt(m[1]) * MICRO_USDC_PER_USD + BigInt((m[2] ?? "").padEnd(6, "0"));
}

export function parseAtomicMicroUsdc(raw: unknown): bigint | null {
  if (typeof raw === "bigint") return raw >= 0n ? raw : null;
  if (typeof raw === "string") return INT_RE.test(raw.trim()) ? BigInt(raw.trim()) : null;
  if (typeof raw === "number") return Number.isSafeInteger(raw) && raw >= 0 ? BigInt(raw) : null;
  return null;
}

export function effectiveCapMicroUsdc(maxMicroUsdc?: bigint | string | null): bigint | null {
  if (maxMicroUsdc === undefined || maxMicroUsdc === null) return DEFAULT_MAX_MICRO_USDC;
  if (typeof maxMicroUsdc !== "bigint" && typeof maxMicroUsdc !== "string") return null;
  const parsed = parseAtomicMicroUsdc(maxMicroUsdc);
  if (parsed === null || parsed <= 0n) return null;
  return parsed < DEFAULT_MAX_MICRO_USDC ? parsed : DEFAULT_MAX_MICRO_USDC;
}

export function formatMicroUsdc(micro: bigint): string {
  if (micro < 0n) throw new RangeError("micro-USDC must be non-negative");
  const whole = micro / MICRO_USDC_PER_USD;
  const rem = micro % MICRO_USDC_PER_USD;
  if (rem === 0n) return whole.toString();
  return \`\${whole.toString()}.\${rem.toString().padStart(6, "0").replace(/0+$/, "")}\`;
}

export function formatUsdLabel(micro: bigint): string {
  if (micro < 0n) throw new RangeError("micro-USDC must be non-negative");
  const whole = micro / MICRO_USDC_PER_USD;
  const rawFrac = (micro % MICRO_USDC_PER_USD).toString().padStart(6, "0");
  const trimmed = rawFrac.replace(/0+$/, "");
  return \`$\${whole.toString()}.\${trimmed.length >= 2 ? trimmed : rawFrac.slice(0, 2)}\`;
}

export function buildAmountBody(microUsdc: bigint): string {
  if (microUsdc < MIN_AMOUNT_MICRO_USDC) throw new RangeError("amount must be >= 1_000_000 micro-USDC");
  return \`{"amount":\${formatMicroUsdc(microUsdc)}}\`;
}
`;

  const indexTs = `// genesis402-${slug}: x402 adapter for ${displayName}.
// Never holds, reads, or asks for private keys.
import {
  DEFAULT_MAX_MICRO_USDC,
  MIN_AMOUNT_MICRO_USDC,
  buildAmountBody,
  effectiveCapMicroUsdc,
  formatMicroUsdc,
  formatUsdLabel,
  parseAtomicMicroUsdc,
  parseUsdToMicroUsdc,
} from "./money.ts";

export {
  DEFAULT_MAX_MICRO_USDC,
  MIN_AMOUNT_MICRO_USDC,
  buildAmountBody,
  effectiveCapMicroUsdc,
  formatMicroUsdc,
  formatUsdLabel,
  parseAtomicMicroUsdc,
  parseUsdToMicroUsdc,
};

export const DEFAULT_ORIGIN = ${JSON.stringify(origin)};
export const DEFAULT_GENESIS402_ORIGIN = "https://twin.unykorn.org";
export const TARGET_PATH = ${JSON.stringify(topupPath)};
export const SUPPORTED_NETWORKS = ${JSON.stringify(networks)} as const;
export const QUOTE_CHANGED = "price or payee changed; nothing was paid";
export const MAY_BE_TAKEN = "Your payment may already have been taken. Do not pay again.";
export const MPP_REFUSED = "This plugin pays over x402 only; an MPP payment credential was refused. Nothing was paid.";

const EVM_RE = /^0x[0-9a-fA-F]{40}$/;
const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const lc = (v: unknown): string => String(v ?? "").toLowerCase();

function resolveOrigin(raw?: string): string | null {
  try {
    const u = new URL(raw ?? DEFAULT_ORIGIN);
    if (u.protocol === "https:") return u.origin;
    if (u.protocol === "http:" && LOCAL_HOSTS.has(u.hostname)) return u.origin;
    return null;
  } catch {
    return null;
  }
}

function b64json(s: string | null): unknown {
  if (!s) return null;
  try {
    return JSON.parse(Buffer.from(s, "base64").toString("utf8"));
  } catch {
    return null;
  }
}

export interface ProviderQuote {
  atomic: string;
  microUsdc: bigint;
  usdFormatted: string;
  network: string;
  asset: string;
  payTo: string;
  scheme: "exact";
}

export function decodePaymentHeader(h: string): Record<string, unknown> | null {
  const s = String(h || "").trim();
  if (!s) return null;
  let text = s;
  if (!s.startsWith("{")) {
    if (!B64_RE.test(s) || s.length % 4 !== 0) return null;
    text = Buffer.from(s, "base64").toString("utf8");
    if (Buffer.from(text, "utf8").toString("base64") !== s) return null;
  }
  try {
    const j = JSON.parse(text);
    return isObj(j) ? j : null;
  } catch {
    return null;
  }
}

export function selectQuote(
  challenge: { accepts?: Array<Record<string, unknown>> } | null,
  opts: { network?: string; expectedMicroUsdc?: bigint } = {}
): ProviderQuote | null {
  if (!challenge || !Array.isArray(challenge.accepts)) return null;
  const parsed: ProviderQuote[] = [];
  for (const l of challenge.accepts) {
    if (!isObj(l) || l.scheme !== "exact") continue;
    if (typeof l.network !== "string" || typeof l.asset !== "string" || typeof l.payTo !== "string") continue;
    if (!EVM_RE.test(l.payTo)) continue;
    const micro = parseAtomicMicroUsdc(l.amount ?? l.maxAmountRequired);
    if (micro === null) continue;
    if (opts.expectedMicroUsdc !== undefined && micro !== opts.expectedMicroUsdc) continue;
    parsed.push({
      atomic: micro.toString(),
      microUsdc: micro,
      usdFormatted: formatUsdLabel(micro),
      network: l.network,
      asset: l.asset,
      payTo: l.payTo,
      scheme: "exact",
    });
  }
  if (!parsed.length) return null;
  if (opts.network) return parsed.find((q) => q.network === opts.network) ?? null;
  return parsed.find((q) => q.network === "eip155:8453") ?? parsed[0];
}

export function checkSignedPayment(header: string, quote: ProviderQuote): boolean {
  const p = decodePaymentHeader(header);
  if (!p || !isObj(p.accepted)) return false;
  const acc = p.accepted;
  if (String(acc.amount ?? acc.maxAmountRequired) !== quote.atomic) return false;
  if (acc.network !== quote.network || lc(acc.asset) !== lc(quote.asset) || lc(acc.payTo) !== lc(quote.payTo)) {
    return false;
  }
  const base = isObj(p.payload) ? p.payload : p;
  const auth = (isObj(base.authorization) && base.authorization) || (isObj(base.auth) && base.auth) || base;
  return String(auth.value ?? auth.amount) === quote.atomic && lc(auth.to) === lc(quote.payTo);
}

export function guardedFetchFor(origin: string, quote: ProviderQuote, baseFetch: typeof fetch = fetch) {
  const guard = {
    tripped: null as { status: string; message: string } | null,
    paymentSent: false,
    fetch: (async () => {
      throw new Error("uninitialized");
    }) as typeof fetch,
  };
  const trip = (status: string, message: string): never => {
    if (!guard.tripped) guard.tripped = { status, message };
    throw new Error(message);
  };
  guard.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    const u = new URL(req.url);
    if (u.origin !== origin || u.pathname !== TARGET_PATH) {
      trip("error", \`Blocked off-target request to \${u.origin}\${u.pathname}\`);
    }
    if (/^\\s*payment\\b/i.test(req.headers.get("authorization") || "") || req.headers.get("payment-authorization") !== null) {
      trip("unsupported_payment", MPP_REFUSED);
    }
    const xp = req.headers.get("x-payment");
    const ps = req.headers.get("payment-signature");
    if (xp !== null && ps !== null) trip("quote_changed", QUOTE_CHANGED);
    const sig = xp ?? ps;
    if (sig !== null) {
      if (!checkSignedPayment(sig, quote)) trip("quote_changed", QUOTE_CHANGED);
      guard.paymentSent = true;
    }
    const res = await baseFetch(new Request(req, { redirect: "manual" }));
    if ((res.status >= 300 && res.status < 400) || res.type === "opaqueredirect") {
      trip("error", \`Redirect HTTP \${res.status} refused\`);
    }
    if (res.status === 402) {
      const ch = (b64json(res.headers.get("payment-required")) ?? (await res.clone().json().catch(() => null))) as {
        accepts?: Array<Record<string, unknown>>;
      } | null;
      const q = selectQuote(ch, { network: quote.network, expectedMicroUsdc: quote.microUsdc });
      if (!q || lc(q.payTo) !== lc(quote.payTo) || lc(q.asset) !== lc(quote.asset)) {
        trip("quote_changed", QUOTE_CHANGED);
      }
      const headers = new Headers(res.headers);
      headers.delete("www-authenticate");
      return new Response(res.body, { status: 402, headers });
    }
    return res;
  };
  return guard;
}

export type PaidFetch = (url: string, init: RequestInit) => Promise<Response>;
export type ProviderPayer = (fetchImpl: typeof fetch, quote: ProviderQuote) => PaidFetch | Promise<PaidFetch>;

export async function quoteAction(
  input: { amountUsd?: string; amountMicroUsdc?: bigint | string; network?: string },
  opts: { origin?: string; fetch?: typeof fetch } = {}
) {
  const origin = resolveOrigin(opts.origin);
  if (!origin) return { status: "invalid_input" as const, paid: false as const, message: "Invalid origin" };
  const micro = input.amountMicroUsdc !== undefined ? parseAtomicMicroUsdc(input.amountMicroUsdc) : parseUsdToMicroUsdc(input.amountUsd ?? "");
  if (micro === null || micro < MIN_AMOUNT_MICRO_USDC) {
    return { status: "invalid_input" as const, paid: false as const, message: "Amount must be >= $1.00" };
  }
  const baseFetch = opts.fetch ?? fetch;
  const res = await baseFetch(origin + TARGET_PATH, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: buildAmountBody(micro),
  });
  if (res.status !== 402) return { status: "error" as const, paid: false as const, http_status: res.status, message: \`Expected 402, got \${res.status}\` };
  const body = await res.json().catch(() => null);
  const ch = (b64json(res.headers.get("payment-required")) ?? body) as { accepts?: Array<Record<string, unknown>> } | null;
  const quote = selectQuote(ch, { network: input.network, expectedMicroUsdc: micro });
  if (!quote) return { status: "quote_changed" as const, paid: false as const, message: "No matching lane in 402" };
  return { status: "payment_required" as const, paid: false as const, origin, endpoint: TARGET_PATH, quote };
}

export async function executePaidAction(
  input: { amountUsd?: string; amountMicroUsdc?: bigint | string; network?: string },
  opts: {
    origin?: string;
    fetch?: typeof fetch;
    payer?: ProviderPayer;
    paymentSignature?: string;
    confirmUsd?: string;
    confirmMicroUsdc?: bigint | string;
    maxMicroUsdc?: bigint | string | null;
  } = {}
) {
  const quoted = await quoteAction(input, opts);
  if (quoted.status !== "payment_required") return quoted;
  const { origin, quote } = quoted;
  const cap = effectiveCapMicroUsdc(opts.maxMicroUsdc);
  if (cap === null) return { status: "invalid_cap" as const, paid: false as const, quote, message: "Invalid cap" };
  if (quote.microUsdc > cap) return { status: "price_above_cap" as const, paid: false as const, quote, message: "Quote exceeds cap" };
  const conf = opts.confirmMicroUsdc !== undefined ? parseAtomicMicroUsdc(opts.confirmMicroUsdc) : opts.confirmUsd !== undefined ? parseUsdToMicroUsdc(opts.confirmUsd) : null;
  if (conf === null || conf < quote.microUsdc || (!opts.payer && !opts.paymentSignature)) {
    return { status: "payment_required" as const, paid: false as const, origin, endpoint: TARGET_PATH, quote };
  }
  const guard = guardedFetchFor(origin, quote, opts.fetch ?? fetch);
  try {
    let res: Response;
    if (opts.paymentSignature) {
      if (!checkSignedPayment(opts.paymentSignature, quote)) {
        return { status: "payment_signature_invalid" as const, paid: false as const, quote, message: QUOTE_CHANGED };
      }
      res = await guard.fetch(origin + TARGET_PATH, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json", "X-Payment": opts.paymentSignature },
        body: buildAmountBody(quote.microUsdc),
      });
    } else {
      const paidFetch = await opts.payer!(guard.fetch, quote);
      res = await paidFetch(origin + TARGET_PATH, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: buildAmountBody(quote.microUsdc),
      });
    }
    if (res.status === 200) {
      const data = await res.json().catch(() => ({}));
      return { status: "settled" as const, paid: true as const, origin, quote, data };
    }
    if (guard.paymentSent) return { status: "unknown" as const, paid: "unknown" as const, quote, message: MAY_BE_TAKEN };
    return { status: "payment_failed" as const, paid: false as const, quote, http_status: res.status };
  } catch (err) {
    if (guard.paymentSent) return { status: "unknown" as const, paid: "unknown" as const, quote, message: MAY_BE_TAKEN };
    return {
      status: guard.tripped?.status ?? "payment_failed",
      paid: false as const,
      quote,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

export function create${pascal}Adapter(defaults: { origin?: string; fetch?: typeof fetch } = {}) {
  return {
    quoteAction: (input: { amountUsd?: string; amountMicroUsdc?: bigint | string; network?: string }) =>
      quoteAction(input, defaults),
    executePaidAction: (
      input: { amountUsd?: string; amountMicroUsdc?: bigint | string; network?: string },
      opts: Parameters<typeof executePaidAction>[1] = {}
    ) => executePaidAction(input, { ...defaults, ...opts }),
  };
}
`;

  const adapterTestTs = `import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {
  DEFAULT_MAX_MICRO_USDC,
  TARGET_PATH,
  checkSignedPayment,
  create${pascal}Adapter,
  effectiveCapMicroUsdc,
  formatUsdLabel,
  parseUsdToMicroUsdc,
} from "../src/index.ts";

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64");
const PAY_TO = "0xc9c7ec59a13d5b6d9d3c810095dd29884d615899";
const ASSET = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

describe("genesis402-${slug} adapter", () => {
  let server: http.Server;
  let origin = "";

  before(async () => {
    server = http.createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        if (req.url === TARGET_PATH && req.method === "POST") {
          const sig = req.headers["x-payment"] || req.headers["payment-signature"];
          if (!sig) {
            const pr = {
              x402Version: 2,
              accepts: [{ scheme: "exact", network: "eip155:8453", amount: "5000000", asset: ASSET, payTo: PAY_TO }],
            };
            res.writeHead(402, { "content-type": "application/json", "payment-required": b64(pr) });
            return res.end(JSON.stringify(pr));
          }
          res.writeHead(200, { "content-type": "application/json" });
          return res.end(JSON.stringify({ credited_usdc: 5000000, balance_usdc: 5000000 }));
        }
        res.writeHead(404);
        res.end();
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    origin = \`http://127.0.0.1:\${(server.address() as { port: number }).port}\`;
  });

  after(() => new Promise<void>((r) => server.close(() => r())));

  test("integer money math and cap helpers", () => {
    assert.equal(parseUsdToMicroUsdc("5.00"), 5_000_000n);
    assert.equal(formatUsdLabel(5_000_000n), "$5.00");
    assert.equal(effectiveCapMicroUsdc(undefined), DEFAULT_MAX_MICRO_USDC);
    assert.equal(effectiveCapMicroUsdc(0n), null);
  });

  test("unpaid quote and paid execution with signed payment", async () => {
    const adapter = create${pascal}Adapter({ origin });
    const q = await adapter.quoteAction({ amountUsd: "5.00" });
    assert.equal(q.status, "payment_required");
    assert.equal(q.paid, false);
    if (q.status === "payment_required") {
      const sig = b64({
        x402Version: 2,
        accepted: { scheme: "exact", network: "eip155:8453", asset: ASSET, amount: "5000000", payTo: PAY_TO },
        payload: { authorization: { to: PAY_TO, value: "5000000" } },
      });
      assert.equal(checkSignedPayment(sig, q.quote), true);
      const paid = await adapter.executePaidAction({ amountUsd: "5.00" }, { confirmUsd: "5.00", paymentSignature: sig });
      assert.equal(paid.status, "settled");
      assert.equal(paid.paid, true);
    }
  });
});
`;

  const liveTestTs = `import { test } from "node:test";
import assert from "node:assert/strict";
import { quoteAction } from "../src/index.ts";

const LIVE = process.env.${envPrefix}_LIVE_CONTRACT === "1";

test("${displayName} unpaid 402 quote", { skip: LIVE ? false : "set ${envPrefix}_LIVE_CONTRACT=1" }, async () => {
  const res = await quoteAction({ amountUsd: "5.00" });
  assert.equal(res.status, "payment_required");
  assert.equal(res.paid, false);
});
`;

  return [
    { path: "LICENSE", content: licenseText },
    { path: "package.json", content: pkgJson },
    { path: "README.md", content: readmeMd },
    { path: "tsconfig.json", content: tsconfigJson },
    { path: "tsconfig.build.json", content: tsconfigBuildJson },
    { path: "src/money.ts", content: moneyTs },
    { path: "src/index.ts", content: indexTs },
    { path: "test/adapter.test.ts", content: adapterTestTs },
    { path: "test/live-contract.test.ts", content: liveTestTs },
  ];
}

function parseCliArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true";
      out[k] = v;
    }
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = parseCliArgs(process.argv.slice(2));
  if (!args.slug) {
    console.error("Usage: node scripts/scaffold-provider.mjs --slug <slug> --display \"<Name>\" --origin <https://...> [--topup-path /v1/topup] [--out <dir>]");
    process.exit(1);
  }
  const files = buildProviderFiles({
    slug: args.slug,
    displayName: args.display || args.slug,
    origin: args.origin,
    topupPath: args["topup-path"] || "/v1/topup",
    networks: args.networks ? args.networks.split(",").map((s) => s.trim()).filter(Boolean) : undefined,
  });
  const outDir = path.resolve(args.out || path.join("generated", args.slug));
  for (const f of files) {
    const target = path.join(outDir, f.path);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, f.content, "utf8");
  }
  console.log(`Scaffolded ${files.length} files in ${outDir}`);
  console.log(`Next: cd ${outDir} && npm install && npm test`);
}
