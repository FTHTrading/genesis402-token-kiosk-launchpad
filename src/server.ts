// 1-click Launchpad HTTP server for Genesis402 x GAIB Token Kiosk.
// Queries live endpoints with unpaid x402 probes (no mocked balances, no private keys).
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { MIN_TOPUP_MICRO_USDC, parseUsdToMicroUsdc } from "./lib/money.ts";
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
import { buildReconSummary } from "./lib/recon.ts";
import { buildProviderFiles } from "./lib/scaffold-core.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const BENCHMARKS_FILE = path.join(ROOT, "data", "benchmarks-2026-12-17.json");
const MAX_REQ_BYTES = 16 * 1024;
const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};

export interface LaunchpadServerOptions {
  genesisOrigin?: string;
  tokenKioskOrigin?: string;
  fetch?: typeof fetch;
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    connection: "close",
    ...SECURITY_HEADERS,
  });
  res.end(serializeBigIntJson(payload));
}

function sendStatic(res: http.ServerResponse, filePath: string, contentType: string) {
  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8", ...SECURITY_HEADERS });
    return res.end("Not found");
  }
  res.writeHead(200, {
    "content-type": contentType,
    "cache-control": "no-store",
    connection: "close",
    ...SECURITY_HEADERS,
  });
  res.end(fs.readFileSync(filePath));
}

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      total += c.byteLength;
      if (total > MAX_REQ_BYTES) {
        reject(new Error("Request body exceeded 16 KB"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8").trim();
        const parsed = raw ? JSON.parse(raw) : {};
        resolve(parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {});
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

export function createServer(opts: LaunchpadServerOptions = {}): http.Server {
  const genesisOrigin = opts.genesisOrigin ?? DEFAULT_GENESIS402_ORIGIN;
  const tokenKioskOrigin = opts.tokenKioskOrigin ?? DEFAULT_TOKEN_KIOSK_ORIGIN;
  const baseFetch = opts.fetch ?? fetch;

  return http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const method = req.method || "GET";

    if (method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      return sendStatic(res, path.join(PUBLIC_DIR, "index.html"), "text/html; charset=utf-8");
    }
    if (method === "GET" && (url.pathname === "/one-pager" || url.pathname === "/one-pager.html")) {
      return sendStatic(res, path.join(PUBLIC_DIR, "one-pager.html"), "text/html; charset=utf-8");
    }
    if (method === "GET" && url.pathname === "/styles.css") {
      return sendStatic(res, path.join(PUBLIC_DIR, "styles.css"), "text/css; charset=utf-8");
    }
    if (method === "GET" && url.pathname === "/app.js") {
      return sendStatic(res, path.join(PUBLIC_DIR, "app.js"), "application/javascript; charset=utf-8");
    }
    if (method === "GET" && url.pathname === "/one-pager.js") {
      return sendStatic(res, path.join(PUBLIC_DIR, "one-pager.js"), "application/javascript; charset=utf-8");
    }

    if (method === "GET" && url.pathname === "/api/status") {
      const [genesis402, tokenKiosk] = await Promise.all([
        probeGenesis402({ origin: genesisOrigin, fetch: baseFetch }),
        probeTokenKiosk({ origin: tokenKioskOrigin, amountMicroUsdc: 5_000_000n, fetch: baseFetch }),
      ]);
      return sendJson(res, 200, {
        at: new Date().toISOString(),
        genesis402,
        tokenKiosk,
      });
    }

    if (method === "POST" && url.pathname === "/api/quote/topup") {
      let body: Record<string, unknown>;
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { ok: false, error: "Invalid JSON request body or exceeded 16 KB limit." });
      }
      const amountUsd = typeof body.amountUsd === "string" ? body.amountUsd : "5.00";
      const micro = parseUsdToMicroUsdc(amountUsd);
      if (micro === null || micro < MIN_TOPUP_MICRO_USDC) {
        return sendJson(res, 400, { ok: false, error: "amountUsd must be a valid decimal >= 1.00 (up to 6 decimals)." });
      }
      const handshake = await probeCheckBeforeTopup({
        amountMicroUsdc: micro,
        tokenKioskOrigin,
        genesisOrigin,
        fetch: baseFetch,
      });
      return sendJson(res, handshake.ok ? 200 : 502, handshake);
    }

    if (method === "GET" && url.pathname === "/api/balance") {
      const wallet = url.searchParams.get("wallet") || DEFAULT_WALLET;
      const result = await probeWalletBalance(wallet, { origin: tokenKioskOrigin, fetch: baseFetch });
      const status = result.ok ? 200 : result.error.includes("0x-prefixed") ? 400 : 502;
      return sendJson(res, status, result);
    }

    if (method === "GET" && url.pathname === "/api/benchmarks") {
      const raw = JSON.parse(fs.readFileSync(BENCHMARKS_FILE, "utf8"));
      return sendJson(res, 200, raw);
    }

    if (method === "POST" && url.pathname === "/api/scaffold/preview") {
      let body: Record<string, unknown>;
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { ok: false, error: "Invalid JSON request body or exceeded 16 KB limit." });
      }
      try {
        const slug = String(body.slug || "").trim().toLowerCase();
        const displayName = String(body.displayName || slug).trim();
        const origin = String(body.origin || `https://api.${slug}.example`).trim();
        const topupPath = String(body.topupPath || "/v1/topup").trim();
        const files = buildProviderFiles({ slug, displayName, origin, topupPath });
        const cliCommand = `npm run scaffold -- --slug ${slug} --display "${displayName.replace(/"/g, "")}" --origin ${origin} --topup-path ${topupPath}`;
        return sendJson(res, 200, { ok: true, slug, cliCommand, files });
      } catch {
        return sendJson(res, 400, {
          ok: false,
          error: "Invalid scaffold input: provide a valid lowercase slug, https origin, and path.",
        });
      }
    }

    if (method === "GET" && url.pathname === "/api/recon/summary") {
      const [genesisProbe, tokenKioskProbe] = await Promise.all([
        probeGenesis402({ origin: genesisOrigin, fetch: baseFetch }),
        probeTokenKiosk({ origin: tokenKioskOrigin, amountMicroUsdc: 5_000_000n, fetch: baseFetch }),
      ]);
      return sendJson(
        res,
        200,
        buildReconSummary({
          genesisProbe,
          tokenKioskProbe,
          bitgoDepositAddress: process.env.BITGO_BASE_USDC_DEPOSIT_ADDRESS,
          paxosAccountRef: process.env.PAXOS_ACCOUNT_REF,
        })
      );
    }

    return sendJson(res, 404, { ok: false, error: "Route not found" });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const host = process.env.HOST || "127.0.0.1";
  const port = Number(process.env.PORT || 4020);
  const server = createServer();
  server.listen(port, host, () => {
    console.log(`Genesis402 x Token Kiosk Launchpad listening on http://${host}:${port}`);
  });
}
