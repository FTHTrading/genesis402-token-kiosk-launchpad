// Live unpaid x402 contract probes for Genesis402 (twin.unykorn.org) and GAIB Token Kiosk (api-token-kiosk.gaib.ai).
// Never signs payments, never moves funds, and never holds or reads private keys.
import {
  MIN_TOPUP_MICRO_USDC,
  buildTopupRequestBody,
  formatUsdLabel,
  parseAtomicMicroUsdc,
  parseUsdToMicroUsdc,
} from "./money.ts";

export const DEFAULT_GENESIS402_ORIGIN = "https://twin.unykorn.org";
export const DEFAULT_TOKEN_KIOSK_ORIGIN = "https://api-token-kiosk.gaib.ai";
export const DEFAULT_PROBE_ADDRESS = "0x4838B106FCe9647Bdf1E7877BF73cE8B0BAD5f97";
export const DEFAULT_WALLET = "0x14B444dFCC6b518a8AcA42d11A91476035E42c40";

export const MAX_BODY_BYTES = 256 * 1024;
export const MAX_CATALOG_BYTES = 2 * 1024 * 1024;

export interface TokenKioskLaneSpec {
  network: "eip155:8453" | "eip155:42161";
  networkLabel: "Base" | "Arbitrum";
  asset: string;
  assetSymbol: "USDC" | "USDT";
  transferMethod: "eip3009" | "permit2";
}

export const TOKEN_KIOSK_LANES: readonly TokenKioskLaneSpec[] = [
  {
    network: "eip155:8453",
    networkLabel: "Base",
    asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    assetSymbol: "USDC",
    transferMethod: "eip3009",
  },
  {
    network: "eip155:8453",
    networkLabel: "Base",
    asset: "0xfde4c96c8593536e31f229ea8f37b2ada2699bb2",
    assetSymbol: "USDT",
    transferMethod: "permit2",
  },
  {
    network: "eip155:42161",
    networkLabel: "Arbitrum",
    asset: "0xaf88d065e77c8cc2239327c5edb3a432268e5831",
    assetSymbol: "USDC",
    transferMethod: "eip3009",
  },
  {
    network: "eip155:42161",
    networkLabel: "Arbitrum",
    asset: "0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9",
    assetSymbol: "USDT",
    transferMethod: "permit2",
  },
];

const EVM_RE = /^0x[0-9a-fA-F]{40}$/;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const lc = (v: unknown): string => String(v ?? "").toLowerCase();

export function resolveOrigin(raw?: string): string | null {
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol === "https:") return u.origin;
  if (u.protocol === "http:" && LOCAL_HOSTS.has(u.hostname)) return u.origin;
  return null;
}

function isRedirect(res: Response): boolean {
  return (res.status >= 300 && res.status < 400) || res.type === "opaqueredirect";
}

function b64json(s: string | null): unknown {
  if (!s) return null;
  try {
    const bin = atob(s);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

async function readJsonBounded(res: Response, maxBytes = MAX_BODY_BYTES): Promise<{ json: unknown; tooLarge?: boolean }> {
  const len = Number(res.headers.get("content-length"));
  if (Number.isFinite(len) && len > maxBytes) {
    try {
      await res.body?.cancel();
    } catch {
      /* ignore */
    }
    return { json: null, tooLarge: true };
  }
  if (!res.body) return { json: null };
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try {
        await reader.cancel();
      } catch {
        /* ignore */
      }
      return { json: null, tooLarge: true };
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    buf.set(c, off);
    off += c.byteLength;
  }
  try {
    return { json: JSON.parse(new TextDecoder().decode(buf)) };
  } catch {
    return { json: null };
  }
}

export function decodeX402Challenge(headerValue: string | null, body: unknown): { accepts: Array<Record<string, unknown>> } | null {
  const h = b64json(headerValue);
  if (isObj(h) && Array.isArray(h.accepts)) return h as { accepts: Array<Record<string, unknown>> };
  if (isObj(body) && Array.isArray(body.accepts)) return body as { accepts: Array<Record<string, unknown>> };
  return null;
}

export interface DecodedLane {
  scheme: string;
  network: string;
  networkLabel: string;
  asset: string;
  assetSymbol: string;
  transferMethod: string;
  atomic: string;
  microUsdc: bigint;
  usdFormatted: string;
  payTo: string;
}

function parseAcceptedLanes(accepts: Array<Record<string, unknown>>): DecodedLane[] {
  const out: DecodedLane[] = [];
  for (const lane of accepts) {
    if (!isObj(lane)) continue;
    const scheme = typeof lane.scheme === "string" ? lane.scheme : "";
    const network = typeof lane.network === "string" ? lane.network : "";
    const asset = typeof lane.asset === "string" ? lane.asset : "";
    const payTo = typeof lane.payTo === "string" ? lane.payTo : "";
    const micro = parseAtomicMicroUsdc(lane.amount ?? lane.maxAmountRequired);
    if (!scheme || !network || !asset || !payTo || micro === null) continue;
    const known = TOKEN_KIOSK_LANES.find((k) => k.network === network && lc(k.asset) === lc(asset));
    const extra = isObj(lane.extra) ? lane.extra : {};
    const transferMethod =
      known?.transferMethod ??
      (typeof extra.assetTransferMethod === "string" ? extra.assetTransferMethod : "eip3009");
    out.push({
      scheme,
      network,
      networkLabel: known?.networkLabel ?? (network === "eip155:8453" ? "Base" : network === "eip155:42161" ? "Arbitrum" : network),
      asset,
      assetSymbol: known?.assetSymbol ?? "USDC",
      transferMethod,
      atomic: micro.toString(),
      microUsdc: micro,
      usdFormatted: formatUsdLabel(micro),
      payTo,
    });
  }
  return out;
}

export async function probeGenesis402(opts: {
  origin?: string;
  address?: string;
  fetch?: typeof fetch;
} = {}) {
  const origin = resolveOrigin(opts.origin ?? DEFAULT_GENESIS402_ORIGIN);
  if (!origin) return { ok: false as const, error: "Invalid Genesis402 origin" };
  const address = opts.address ?? DEFAULT_PROBE_ADDRESS;
  if (!EVM_RE.test(address)) return { ok: false as const, error: "Invalid EVM address" };
  const baseFetch = opts.fetch ?? fetch;

  const t0 = Date.now();
  let manifestOk = false;
  let checkAddressPriceUsd: string | null = null;
  let serviceCount = 0;

  try {
    const mRes = await baseFetch(origin + "/.well-known/x402", { method: "GET", redirect: "manual" });
    if (!isRedirect(mRes) && mRes.status === 200) {
      const mRead = await readJsonBounded(mRes, MAX_BODY_BYTES);
      if (isObj(mRead.json) && Array.isArray(mRead.json.services)) {
        manifestOk = true;
        serviceCount = mRead.json.services.length;
        const svc = mRead.json.services.find((s) => isObj(s) && s.name === "check-address");
        if (isObj(svc)) {
          const p = isObj(svc.price) ? svc.price.usd : svc.price;
          if (p !== undefined && p !== null) checkAddressPriceUsd = String(p);
        }
      }
    }

    const qRes = await baseFetch(origin + "/check/address", {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ params: { value: address, chain: "base" } }),
    });
    const latencyMs = Date.now() - t0;
    if (isRedirect(qRes)) return { ok: false as const, origin, latencyMs, error: `Unexpected redirect ${qRes.status}` };
    const qRead = await readJsonBounded(qRes, MAX_BODY_BYTES);
    if (qRead.tooLarge) return { ok: false as const, origin, latencyMs, error: "Response exceeded size cap" };
    if (qRes.status !== 402) {
      return { ok: false as const, origin, latencyMs, httpStatus: qRes.status, error: `Expected 402, received ${qRes.status}` };
    }
    const ch = decodeX402Challenge(qRes.headers.get("payment-required"), qRead.json);
    const lanes = ch ? parseAcceptedLanes(ch.accepts) : [];
    const baseLane = lanes.find((l) => l.network === "eip155:8453") ?? lanes[0] ?? null;
    if (!baseLane) return { ok: false as const, origin, latencyMs, error: "402 contained no valid x402 lane" };
    return {
      ok: true as const,
      origin,
      endpoint: "/check/address",
      httpStatus: 402 as const,
      latencyMs,
      manifestOk,
      serviceCount,
      checkAddressPriceUsd,
      quote: baseLane,
      lanes,
      paid: false as const,
    };
  } catch (err) {
    return {
      ok: false as const,
      origin,
      latencyMs: Date.now() - t0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function probeTokenKiosk(opts: {
  origin?: string;
  amountMicroUsdc?: bigint;
  fetch?: typeof fetch;
} = {}) {
  const origin = resolveOrigin(opts.origin ?? DEFAULT_TOKEN_KIOSK_ORIGIN);
  if (!origin) return { ok: false as const, error: "Invalid Token Kiosk origin" };
  const amountMicroUsdc = opts.amountMicroUsdc ?? 5_000_000n;
  if (amountMicroUsdc < MIN_TOPUP_MICRO_USDC) {
    return { ok: false as const, error: "Top-up probe amount must be >= 1_000_000 micro-USDC ($1.00)" };
  }
  const baseFetch = opts.fetch ?? fetch;
  const t0 = Date.now();

  try {
    const [hRes, mRes, pRes, tRes] = await Promise.all([
      baseFetch(origin + "/health", { method: "GET", redirect: "manual" }),
      baseFetch(origin + "/v1/models", { method: "GET", redirect: "manual" }),
      baseFetch(origin + "/v1/pricings", { method: "GET", redirect: "manual" }),
      baseFetch(origin + "/v1/topup", {
        method: "POST",
        redirect: "manual",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: buildTopupRequestBody(amountMicroUsdc),
      }),
    ]);
    const latencyMs = Date.now() - t0;

    let healthStatus = `HTTP ${hRes.status}`;
    if (hRes.status === 200) {
      const hr = await readJsonBounded(hRes, MAX_BODY_BYTES);
      if (isObj(hr.json) && typeof hr.json.status === "string") healthStatus = hr.json.status;
    }

    let modelCount = 0;
    if (mRes.status === 200) {
      const mr = await readJsonBounded(mRes, MAX_CATALOG_BYTES);
      if (isObj(mr.json) && Array.isArray(mr.json.data)) modelCount = mr.json.data.length;
    }

    let pricingCount = 0;
    if (pRes.status === 200) {
      const pr = await readJsonBounded(pRes, MAX_CATALOG_BYTES);
      if (isObj(pr.json) && Array.isArray(pr.json.data)) pricingCount = pr.json.data.length;
    }

    if (isRedirect(tRes)) return { ok: false as const, origin, latencyMs, error: `Unexpected redirect ${tRes.status}` };
    const tRead = await readJsonBounded(tRes, MAX_BODY_BYTES);
    if (tRead.tooLarge) return { ok: false as const, origin, latencyMs, error: "Top-up 402 exceeded size cap" };
    if (tRes.status !== 402) {
      return { ok: false as const, origin, latencyMs, httpStatus: tRes.status, error: `Expected 402 from /v1/topup, received ${tRes.status}` };
    }
    const ch = decodeX402Challenge(tRes.headers.get("payment-required"), tRead.json);
    const lanes = ch ? parseAcceptedLanes(ch.accepts) : [];
    const primaryQuote = lanes.find((l) => l.network === "eip155:8453" && l.assetSymbol === "USDC") ?? lanes[0] ?? null;
    if (!primaryQuote) return { ok: false as const, origin, latencyMs, error: "402 contained no valid x402 lane" };

    return {
      ok: true as const,
      origin,
      endpoint: "/v1/topup",
      httpStatus: 402 as const,
      latencyMs,
      healthStatus,
      modelCount,
      pricingCount,
      quote: primaryQuote,
      lanes,
      paid: false as const,
    };
  } catch (err) {
    return {
      ok: false as const,
      origin,
      latencyMs: Date.now() - t0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function probeWalletBalance(
  wallet: string,
  opts: { origin?: string; fetch?: typeof fetch } = {}
) {
  const origin = resolveOrigin(opts.origin ?? DEFAULT_TOKEN_KIOSK_ORIGIN);
  if (!origin) return { ok: false as const, error: "Invalid Token Kiosk origin" };
  const w = String(wallet || "").trim();
  if (!EVM_RE.test(w)) return { ok: false as const, error: "wallet must be a 0x-prefixed 40-hex EVM address" };
  const baseFetch = opts.fetch ?? fetch;
  const t0 = Date.now();
  try {
    const res = await baseFetch(`${origin}/v1/balance/${w}`, { method: "GET", redirect: "manual" });
    const latencyMs = Date.now() - t0;
    if (isRedirect(res)) return { ok: false as const, latencyMs, error: `Redirect ${res.status}` };
    const read = await readJsonBounded(res, MAX_BODY_BYTES);
    if (res.status !== 200 || !isObj(read.json)) {
      return { ok: false as const, latencyMs, httpStatus: res.status, error: `HTTP ${res.status}` };
    }
    const micro = parseAtomicMicroUsdc(read.json.available_usdc ?? read.json.available_usd);
    if (micro === null) return { ok: false as const, latencyMs, error: "Missing integer micro-USDC balance" };
    return {
      ok: true as const,
      origin,
      wallet: String(read.json.wallet ?? w),
      availableMicroUsdc: micro,
      availableUsdFormatted: formatUsdLabel(micro),
      latencyMs,
    };
  } catch (err) {
    return { ok: false as const, latencyMs: Date.now() - t0, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function probeCheckBeforeTopup(opts: {
  amountUsd?: string;
  amountMicroUsdc?: bigint;
  tokenKioskOrigin?: string;
  genesisOrigin?: string;
  fetch?: typeof fetch;
} = {}) {
  const micro =
    opts.amountMicroUsdc ??
    (opts.amountUsd !== undefined ? parseUsdToMicroUsdc(opts.amountUsd) : 5_000_000n);
  if (micro === null || micro < MIN_TOPUP_MICRO_USDC) {
    return { ok: false as const, error: "Top-up amount must be at least $1.00 (up to 6 decimals)." };
  }

  const t0 = Date.now();
  const kioskOrigin = resolveOrigin(opts.tokenKioskOrigin ?? DEFAULT_TOKEN_KIOSK_ORIGIN);
  if (!kioskOrigin) return { ok: false as const, error: "Invalid Token Kiosk origin" };
  const baseFetch = opts.fetch ?? fetch;

  let kioskQuoteRes: Response;
  try {
    kioskQuoteRes = await baseFetch(kioskOrigin + "/v1/topup", {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: buildTopupRequestBody(micro),
    });
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
  }
  const kioskLatencyMs = Date.now() - t0;
  if (isRedirect(kioskQuoteRes) || kioskQuoteRes.status !== 402) {
    return { ok: false as const, error: `Expected 402 from Token Kiosk /v1/topup, received ${kioskQuoteRes.status}` };
  }
  const kRead = await readJsonBounded(kioskQuoteRes, MAX_BODY_BYTES);
  const ch = decodeX402Challenge(kioskQuoteRes.headers.get("payment-required"), kRead.json);
  const lanes = ch ? parseAcceptedLanes(ch.accepts) : [];
  const primary = lanes.find((l) => l.network === "eip155:8453" && l.assetSymbol === "USDC") ?? lanes[0];
  if (!primary) return { ok: false as const, error: "No valid x402 lane in Token Kiosk 402" };

  const genesisCheck = await probeGenesis402({
    origin: opts.genesisOrigin,
    address: primary.payTo,
    fetch: baseFetch,
  });

  return {
    ok: true as const,
    paid: false as const,
    requestedMicroUsdc: micro,
    requestedUsdFormatted: formatUsdLabel(micro),
    tokenKiosk: {
      origin: kioskOrigin,
      endpoint: "/v1/topup",
      httpStatus: 402 as const,
      latencyMs: kioskLatencyMs,
      primaryQuote: primary,
      lanes,
    },
    genesis402PayeeCheck: genesisCheck,
    totalHandshakeLatencyMs: Date.now() - t0,
  };
}

export function serializeBigIntJson(value: unknown): string {
  return JSON.stringify(
    value,
    (_k, v) => (typeof v === "bigint" ? v.toString() : v),
    2
  );
}
