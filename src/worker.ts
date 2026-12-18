// Cloudflare Worker edge host for the Genesis402 x GAIB Token Kiosk Operator Console.
// Pure Web Standards (no Node fs/Buffer), unpaid x402 probes only, zero private keys.
import benchmarksData from "../data/benchmarks-2026-12-17.json" with { type: "json" };
import { MIN_TOPUP_MICRO_USDC, parseUsdToMicroUsdc } from "./lib/money.ts";
import { buildReconSummary } from "./lib/recon.ts";
import { buildProviderFiles } from "./lib/scaffold-core.ts";
import {
  DEFAULT_GENESIS402_ORIGIN,
  DEFAULT_TOKEN_KIOSK_ORIGIN,
  DEFAULT_WALLET,
  probeCheckBeforeTopup,
  probeGenesis402,
  probeTokenKiosk,
  probeWalletBalance,
  serializeBigIntJson,
} from "./lib/x402-client.ts";

export interface AssetsBinding {
  fetch(request: Request | string): Promise<Response>;
}

export interface Env {
  ASSETS: AssetsBinding;
  GENESIS402_ORIGIN?: string;
  TOKEN_KIOSK_ORIGIN?: string;
  BITGO_BASE_USDC_DEPOSIT_ADDRESS?: string;
  PAXOS_ACCOUNT_REF?: string;
}

const MAX_REQ_BYTES = 16 * 1024;
const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};

function withSecurityHeaders(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    headers.set(k, v);
  }
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

function jsonResponse(status: number, payload: unknown): Response {
  return new Response(serializeBigIntJson(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...SECURITY_HEADERS,
    },
  });
}

async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  const lenHeader = Number(request.headers.get("content-length"));
  if (Number.isFinite(lenHeader) && lenHeader > MAX_REQ_BYTES) {
    try {
      await request.body?.cancel();
    } catch {
      /* ignore */
    }
    return null;
  }
  if (!request.body) return {};
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_REQ_BYTES) {
      try {
        await reader.cancel();
      } catch {
        /* ignore */
      }
      return null;
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    buf.set(c, offset);
    offset += c.byteLength;
  }
  const trimmed = new TextDecoder().decode(buf).trim();
  if (!trimmed) return {};
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function handleWorkerRequest(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch = fetch
): Promise<Response> {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const genesisOrigin = env.GENESIS402_ORIGIN || DEFAULT_GENESIS402_ORIGIN;
  const tokenKioskOrigin = env.TOKEN_KIOSK_ORIGIN || DEFAULT_TOKEN_KIOSK_ORIGIN;

  try {
    if (method === "GET" && url.pathname === "/api/status") {
      const [genesis402, tokenKiosk] = await Promise.all([
        probeGenesis402({ origin: genesisOrigin, fetch: fetchImpl }),
        probeTokenKiosk({ origin: tokenKioskOrigin, amountMicroUsdc: 5_000_000n, fetch: fetchImpl }),
      ]);
      return jsonResponse(200, {
        at: new Date().toISOString(),
        genesis402,
        tokenKiosk,
      });
    }

    if (method === "POST" && url.pathname === "/api/quote/topup") {
      const body = await readJsonBody(request);
      if (!body) {
        return jsonResponse(400, { ok: false, error: "Invalid JSON request body or exceeded 16 KB limit." });
      }
      const amountUsd = typeof body.amountUsd === "string" ? body.amountUsd : "5.00";
      const micro = parseUsdToMicroUsdc(amountUsd);
      if (micro === null || micro < MIN_TOPUP_MICRO_USDC) {
        return jsonResponse(400, {
          ok: false,
          error: "amountUsd must be a valid decimal >= 1.00 (up to 6 decimals).",
        });
      }
      const handshake = await probeCheckBeforeTopup({
        amountMicroUsdc: micro,
        tokenKioskOrigin,
        genesisOrigin,
        fetch: fetchImpl,
      });
      return jsonResponse(handshake.ok ? 200 : 502, handshake);
    }

    if (method === "GET" && url.pathname === "/api/balance") {
      const wallet = url.searchParams.get("wallet") || DEFAULT_WALLET;
      const result = await probeWalletBalance(wallet, { origin: tokenKioskOrigin, fetch: fetchImpl });
      const status = result.ok ? 200 : result.error.includes("0x-prefixed") ? 400 : 502;
      return jsonResponse(status, result);
    }

    if (method === "GET" && url.pathname === "/api/benchmarks") {
      return jsonResponse(200, benchmarksData);
    }

    if (method === "POST" && url.pathname === "/api/scaffold/preview") {
      const body = await readJsonBody(request);
      if (!body) {
        return jsonResponse(400, { ok: false, error: "Invalid JSON request body or exceeded 16 KB limit." });
      }
      try {
        const slug = String(body.slug || "").trim().toLowerCase();
        const displayName = String(body.displayName || slug).trim();
        const origin = String(body.origin || `https://api.${slug}.example`).trim();
        const topupPath = String(body.topupPath || "/v1/topup").trim();
        const files = buildProviderFiles({ slug, displayName, origin, topupPath });
        const cliCommand = `npm run scaffold -- --slug ${slug} --display "${displayName.replace(/"/g, "")}" --origin ${origin} --topup-path ${topupPath}`;
        return jsonResponse(200, { ok: true, slug, cliCommand, files });
      } catch {
        return jsonResponse(400, {
          ok: false,
          error: "Invalid scaffold input: provide a valid lowercase slug, https origin, and path.",
        });
      }
    }

    if (method === "GET" && url.pathname === "/api/recon/summary") {
      const [genesisProbe, tokenKioskProbe] = await Promise.all([
        probeGenesis402({ origin: genesisOrigin, fetch: fetchImpl }),
        probeTokenKiosk({ origin: tokenKioskOrigin, amountMicroUsdc: 5_000_000n, fetch: fetchImpl }),
      ]);
      const recon = buildReconSummary({
        genesisProbe,
        tokenKioskProbe,
        bitgoDepositAddress: env.BITGO_BASE_USDC_DEPOSIT_ADDRESS,
        paxosAccountRef: env.PAXOS_ACCOUNT_REF,
      });
      return jsonResponse(200, recon);
    }

    if (url.pathname.startsWith("/api/")) {
      return jsonResponse(404, { ok: false, error: "Route not found" });
    }

    if (method === "GET" && url.pathname === "/one-pager") {
      const rewritten = new URL("/one-pager.html", url.origin);
      return withSecurityHeaders(await env.ASSETS.fetch(new Request(rewritten.toString(), request)));
    }

    return withSecurityHeaders(await env.ASSETS.fetch(request));
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "error",
        path: url.pathname,
        message: err instanceof Error ? err.message : String(err),
      })
    );
    return jsonResponse(500, { ok: false, error: "Internal operator console error" });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return handleWorkerRequest(request, env);
  },
};
