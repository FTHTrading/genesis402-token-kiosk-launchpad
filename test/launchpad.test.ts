import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildTopupRequestBody,
  formatMicroUsdc,
  formatUsdLabel,
  parseAtomicMicroUsdc,
  parseUsdToMicroUsdc,
} from "../src/lib/money.ts";
import { buildReconSummary } from "../src/lib/recon.ts";
import {
  TOKEN_KIOSK_LANES,
  probeCheckBeforeTopup,
  probeGenesis402,
  probeTokenKiosk,
  probeWalletBalance,
} from "../src/lib/x402-client.ts";
import { createServer } from "../src/server.ts";
import { handleWorkerRequest } from "../src/worker.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64");
const KIOSK_PAY_TO = "0xc9c7ec59a13d5b6d9d3c810095dd29884d615899";
const G402_PAY_TO = "0x7d9a65d06dcc435a52D5880C6310Bd6E96c156DB";
const WALLET = "0x14B444dFCC6b518a8AcA42d11A91476035E42c40";

async function startFakeServers() {
  const g402Server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const send = (status: number, body: unknown, headers: Record<string, string> = {}) => {
      res.writeHead(status, { "content-type": "application/json", connection: "close", ...headers });
      res.end(JSON.stringify(body));
    };
    if (req.method === "GET" && url.pathname === "/.well-known/x402") {
      return send(200, {
        x402Version: 2,
        services: [{ name: "check-address", endpoint: "/check/address", price: { usd: 0.01 } }],
      });
    }
    if (req.method === "POST" && url.pathname === "/check/address") {
      const pr = {
        x402Version: 2,
        accepts: [
          {
            scheme: "exact",
            network: "eip155:8453",
            asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
            amount: "10000",
            payTo: G402_PAY_TO,
          },
        ],
      };
      return send(402, pr, { "payment-required": b64(pr) });
    }
    return send(404, { error: "not_found" });
  });

  const kioskServer = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      const send = (status: number, body: unknown, headers: Record<string, string> = {}) => {
        res.writeHead(status, { "content-type": "application/json", connection: "close", ...headers });
        res.end(JSON.stringify(body));
      };
      if (req.method === "GET" && url.pathname === "/health") return send(200, { status: "ok" });
      if (req.method === "GET" && url.pathname === "/v1/models") {
        return send(200, { object: "list", data: [{ id: "qwen4-35b-a3b" }, { id: "deepseek-v4.1-flash-1214" }] });
      }
      if (req.method === "GET" && url.pathname === "/v1/pricings") {
        return send(200, { object: "list", data: [{ id: "qwen4-35b-a3b" }] });
      }
      if (req.method === "GET" && url.pathname.startsWith("/v1/balance/")) {
        return send(200, { wallet: WALLET.toLowerCase(), available_usdc: 4847848 });
      }
      if (req.method === "POST" && url.pathname === "/v1/topup") {
        const parsed = JSON.parse(raw || "{}");
        const micro = parseUsdToMicroUsdc(String(parsed.amount ?? ""));
        if (micro === null) return send(400, { error: "VALIDATION_ERROR" });
        const pr = {
          x402Version: 2,
          accepts: TOKEN_KIOSK_LANES.map((l) => ({
            scheme: "exact",
            network: l.network,
            asset: l.asset,
            amount: micro.toString(),
            payTo: KIOSK_PAY_TO,
            extra: { assetTransferMethod: l.transferMethod },
          })),
        };
        return send(402, pr, { "payment-required": b64(pr) });
      }
      return send(404, { error: "not_found" });
    });
  });

  await Promise.all([
    new Promise<void>((r) => g402Server.listen(0, "127.0.0.1", r)),
    new Promise<void>((r) => kioskServer.listen(0, "127.0.0.1", r)),
  ]);

  return {
    g402Origin: `http://127.0.0.1:${(g402Server.address() as { port: number }).port}`,
    kioskOrigin: `http://127.0.0.1:${(kioskServer.address() as { port: number }).port}`,
    close: async () => {
      await Promise.all([
        new Promise<void>((r) => g402Server.close(() => r())),
        new Promise<void>((r) => kioskServer.close(() => r())),
      ]);
    },
  };
}

describe("integer-only money math", () => {
  test("parses, formats, and serializes bigint micro-USDC with zero floats", () => {
    assert.equal(parseUsdToMicroUsdc("5.00"), 5_000_000n);
    assert.equal(parseUsdToMicroUsdc("1.25"), 1_250_000n);
    assert.equal(parseUsdToMicroUsdc("-2"), null);
    assert.equal(parseUsdToMicroUsdc("1.1234567"), null);
    assert.equal(parseAtomicMicroUsdc("4847848"), 4_847_848n);
    assert.equal(parseAtomicMicroUsdc(1.25), null);
    assert.equal(formatMicroUsdc(5_000_000n), "5");
    assert.equal(formatUsdLabel(4_847_848n), "$4.847848");
    assert.equal(buildTopupRequestBody(5_000_000n), '{"amount":5}');
  });
});

describe("x402 probes and Launchpad HTTP server", () => {
  let fakes: Awaited<ReturnType<typeof startFakeServers>>;
  let launchpad: http.Server;
  let baseUrl = "";

  before(async () => {
    fakes = await startFakeServers();
    launchpad = createServer({ genesisOrigin: fakes.g402Origin, tokenKioskOrigin: fakes.kioskOrigin });
    await new Promise<void>((r) => launchpad.listen(0, "127.0.0.1", r));
    baseUrl = `http://127.0.0.1:${(launchpad.address() as { port: number }).port}`;
  });

  after(async () => {
    await new Promise<void>((r) => launchpad.close(() => r()));
    await fakes.close();
  });

  test("probe helpers inspect unpaid 402 quotes and balance cleanly", async () => {
    const g = await probeGenesis402({ origin: fakes.g402Origin });
    assert.equal(g.ok, true);
    if (g.ok) assert.equal(g.quote.atomic, "10000");

    const tk = await probeTokenKiosk({ origin: fakes.kioskOrigin });
    assert.equal(tk.ok, true);
    if (tk.ok) {
      assert.equal(tk.lanes.length, 4);
      assert.equal(tk.modelCount, 2);
    }

    const bal = await probeWalletBalance(WALLET, { origin: fakes.kioskOrigin });
    assert.equal(bal.ok, true);
    if (bal.ok) assert.equal(bal.availableMicroUsdc, 4_847_848n);

    const hs = await probeCheckBeforeTopup({
      amountUsd: "7.50",
      tokenKioskOrigin: fakes.kioskOrigin,
      genesisOrigin: fakes.g402Origin,
    });
    assert.equal(hs.ok, true);
    if (hs.ok) {
      assert.equal(hs.paid, false);
      assert.equal(hs.requestedMicroUsdc, 7_500_000n);
      assert.equal(hs.genesis402PayeeCheck.ok, true);
    }
  });

  test("HTTP server serves static assets and all JSON API endpoints", async () => {
    for (const p of ["/", "/one-pager", "/one-pager.html", "/one-pager.js", "/styles.css", "/app.js"]) {
      const r = await fetch(baseUrl + p);
      assert.equal(r.status, 200, p);
      assert.equal(r.headers.get("x-content-type-options"), "nosniff");
      assert.equal(r.headers.get("x-frame-options"), "DENY");
      assert.ok(r.headers.get("content-security-policy"));
    }

    const onePagerHtml = await (await fetch(baseUrl + "/one-pager")).text();
    assert.match(onePagerHtml, /\$2,500/);
    assert.match(onePagerHtml, /\$7,500/);

    const status = await (await fetch(baseUrl + "/api/status")).json();
    assert.equal(status.genesis402.ok, true);
    assert.equal(status.tokenKiosk.ok, true);

    const recon = await (await fetch(baseUrl + "/api/recon/summary")).json();
    assert.equal(recon.mode, "read_only_checklist");
    assert.equal(recon.automatedWithdrawalsEnabled, false);
    assert.equal(recon.clientFundsHeld, false);
    assert.equal(recon.collectors.payToMatch, true);
    assert.equal(recon.checklist.length, 5);

    const quote = await (
      await fetch(baseUrl + "/api/quote/topup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ amountUsd: "5.00" }),
      })
    ).json();
    assert.equal(quote.ok, true);
    assert.equal(quote.paid, false);
    assert.equal(quote.tokenKiosk.lanes.length, 4);

    const badQuote = await fetch(baseUrl + "/api/quote/topup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ amountUsd: "0.50" }),
    });
    assert.equal(badQuote.status, 400);

    const bal = await (await fetch(`${baseUrl}/api/balance?wallet=${WALLET}`)).json();
    assert.equal(bal.ok, true);
    assert.equal(bal.availableMicroUsdc, "4847848");

    const bench = await (await fetch(baseUrl + "/api/benchmarks")).json();
    assert.equal(bench.kind, "recorded_historical_benchmark");
    assert.equal(bench.results.length, 9);

    const preview = await (
      await fetch(baseUrl + "/api/scaffold/preview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug: "demo-rail", displayName: "Demo Rail", origin: "https://api.demo.example" }),
      })
    ).json();
    assert.equal(preview.ok, true);
    assert.equal(preview.files.length, 9);
  });

  test("Cloudflare Worker handler serves all API routes, recon, and /one-pager rewrite", async () => {
    const seenAssets: string[] = [];
    const env = {
      GENESIS402_ORIGIN: fakes.g402Origin,
      TOKEN_KIOSK_ORIGIN: fakes.kioskOrigin,
      BITGO_BASE_USDC_DEPOSIT_ADDRESS: "0x1111111111111111111111111111111111111111",
      PAXOS_ACCOUNT_REF: "PAXOS-TEST-01",
      ASSETS: {
        async fetch(req: Request | string) {
          const u = typeof req === "string" ? req : req.url;
          seenAssets.push(new URL(u).pathname);
          return new Response("ok-asset", { status: 200 });
        },
      },
    };

    const stRes = await handleWorkerRequest(new Request("https://console.genesis402.com/api/status"), env);
    assert.equal(stRes.status, 200);
    const stJson = await stRes.json();
    assert.equal(stJson.genesis402.ok, true);
    assert.equal(stJson.tokenKiosk.ok, true);

    const qRes = await handleWorkerRequest(
      new Request("https://console.genesis402.com/api/quote/topup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ amountUsd: "5.00" }),
      }),
      env
    );
    assert.equal(qRes.status, 200);
    assert.equal((await qRes.json()).paid, false);

    const bRes = await handleWorkerRequest(
      new Request(`https://console.genesis402.com/api/balance?wallet=${WALLET}`),
      env
    );
    assert.equal(bRes.status, 200);
    assert.equal((await bRes.json()).availableMicroUsdc, "4847848");

    const bmRes = await handleWorkerRequest(new Request("https://console.genesis402.com/api/benchmarks"), env);
    assert.equal(bmRes.status, 200);
    assert.equal((await bmRes.json()).results.length, 9);

    const scRes = await handleWorkerRequest(
      new Request("https://console.genesis402.com/api/scaffold/preview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug: "demo-rail", displayName: "Demo Rail", origin: "https://api.demo.example" }),
      }),
      env
    );
    assert.equal(scRes.status, 200);
    assert.equal((await scRes.json()).files.length, 9);

    const rcRes = await handleWorkerRequest(new Request("https://console.genesis402.com/api/recon/summary"), env);
    assert.equal(rcRes.status, 200);
    const rcJson = await rcRes.json();
    assert.equal(rcJson.collectors.payToMatch, true);
    assert.equal(rcJson.settlementTargets.bitgoEnterpriseUsdc, "0x1111111111111111111111111111111111111111");
    assert.equal(rcJson.settlementTargets.paxosOfframpRef, "PAXOS-TEST-01");

    const opRes = await handleWorkerRequest(new Request("https://console.genesis402.com/one-pager"), env);
    assert.equal(opRes.status, 200);
    assert.equal(opRes.headers.get("x-content-type-options"), "nosniff");
    assert.equal(opRes.headers.get("x-frame-options"), "DENY");
    assert.ok(opRes.headers.get("content-security-policy"));
    assert.deepEqual(seenAssets, ["/one-pager.html"]);

    // Oversized POST body without Content-Length must stream-reject cleanly with 400
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"amountUsd":"5.00","pad":"' + "a".repeat(20_000) + '"}'));
        controller.close();
      },
    });
    const bigReq = new Request("https://console.genesis402.com/api/quote/topup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: stream,
      duplex: "half",
    } as RequestInit);
    const bigRes = await handleWorkerRequest(bigReq, env);
    assert.equal(bigRes.status, 400);
  });

  test("buildReconSummary requires payToMatch before marking Step 1 verified_live", () => {
    const mismatch = buildReconSummary({
      genesisProbe: {
        ok: true,
        quote: {
          payTo: "0x000000000000000000000000000000000000dead",
          network: "eip155:8453",
          atomic: "10000",
          usdFormatted: "$0.01",
        },
      },
      tokenKioskProbe: {
        ok: true,
        quote: {
          payTo: KIOSK_PAY_TO,
          network: "eip155:8453",
          atomic: "5000000",
          usdFormatted: "$5.00",
        },
        lanes: [],
      },
    });
    assert.equal(mismatch.collectors.payToMatch, false);
    assert.equal(mismatch.checklist[0].status, "pending_operator_input");
    assert.match(mismatch.checklist[0].detail, /MISMATCH/);
  });
});

describe("automated provider scaffolder end-to-end", () => {
  test("scaffolds demo-rail into temp dir and its generated tests pass under node --test", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "g402-scaffold-"));
    try {
      const outDir = path.join(tmpDir, "demo-rail");
      execFileSync(
        process.execPath,
        [
          path.join(ROOT, "scripts", "scaffold-provider.mjs"),
          "--slug",
          "demo-rail",
          "--display",
          "Demo Rail",
          "--origin",
          "https://api.demo.example",
          "--out",
          outDir,
        ],
        { cwd: ROOT, stdio: "pipe" }
      );
      for (const rel of [
        "LICENSE",
        "package.json",
        "README.md",
        "tsconfig.json",
        "tsconfig.build.json",
        "src/money.ts",
        "src/index.ts",
        "test/adapter.test.ts",
        "test/live-contract.test.ts",
      ]) {
        assert.ok(fs.existsSync(path.join(outDir, rel)), `missing ${rel}`);
      }
      execFileSync(process.execPath, ["--test", "test/adapter.test.ts"], { cwd: outDir, stdio: "pipe" });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("UI & secret hygiene", () => {
  test("public UI contains zero emojis", () => {
    const emojiRe = /\p{Extended_Pictographic}/u;
    for (const f of ["public/index.html", "public/one-pager.html", "public/one-pager.js", "public/styles.css", "public/app.js"]) {
      const txt = fs.readFileSync(path.join(ROOT, f), "utf8");
      assert.equal(emojiRe.test(txt), false, `${f} must not contain emojis`);
    }
  });

  test("repo contains zero embedded secrets or promo codes", () => {
    const secretRe = /UFPIOXX3-WD3XF54R|sk-[0-9a-f]{32,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/;
    const walk = (dir: string, out: string[] = []): string[] => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if ([".git", "node_modules", "dist", "reports"].includes(e.name)) continue;
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p, out);
        else out.push(p);
      }
      return out;
    };
    for (const abs of walk(ROOT)) {
      if (abs.endsWith(".test.ts")) continue;
      const txt = fs.readFileSync(abs, "utf8");
      assert.equal(secretRe.test(txt), false, `secret-like literal in ${abs}`);
    }
  });
});
