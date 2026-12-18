// Unpaid live contract verifier for Genesis402 (twin.unykorn.org) and GAIB Token Kiosk (api-token-kiosk.gaib.ai).
// Never signs payments or moves funds.
import {
  DEFAULT_WALLET,
  probeCheckBeforeTopup,
  probeGenesis402,
  probeTokenKiosk,
  probeWalletBalance,
} from "../src/lib/x402-client.ts";

const wallet = process.env.TOKEN_KIOSK_WALLET || DEFAULT_WALLET;

const rows = [];
let failed = 0;

function record(name, ok, detail) {
  rows.push({ check: name, status: ok ? "PASS" : "FAIL", detail });
  if (!ok) failed++;
}

const g402 = await probeGenesis402();
record(
  "Genesis402 /check/address (unpaid 402)",
  g402.ok && g402.httpStatus === 402 && g402.quote.atomic === "10000",
  g402.ok
    ? `${g402.quote.usdFormatted} (${g402.quote.atomic} atomic) -> ${g402.quote.payTo} in ${g402.latencyMs}ms`
    : g402.error
);

const kiosk = await probeTokenKiosk({ amountMicroUsdc: 5_000_000n });
record(
  "Token Kiosk /v1/topup (unpaid 402, $5.00)",
  kiosk.ok && kiosk.httpStatus === 402 && kiosk.lanes.length >= 4 && kiosk.modelCount > 0,
  kiosk.ok
    ? `health=${kiosk.healthStatus}, models=${kiosk.modelCount}, pricings=${kiosk.pricingCount}, lanes=${kiosk.lanes.length}, payTo=${kiosk.quote.payTo} (${kiosk.latencyMs}ms)`
    : kiosk.error
);

const composed = await probeCheckBeforeTopup({ amountUsd: "5.00" });
record(
  "Composed Check-Before-Topup handshake",
  composed.ok && composed.genesis402PayeeCheck.ok,
  composed.ok
    ? `topup=${composed.requestedUsdFormatted} -> check(${composed.tokenKiosk.primaryQuote.payTo}) quoted ${composed.genesis402PayeeCheck.ok ? composed.genesis402PayeeCheck.quote.usdFormatted : "err"} (${composed.totalHandshakeLatencyMs}ms)`
    : composed.error
);

const bal = await probeWalletBalance(wallet);
record(
  "Token Kiosk public /v1/balance",
  bal.ok && bal.availableMicroUsdc >= 0n,
  bal.ok ? `${bal.wallet} available=${bal.availableUsdFormatted} (${bal.availableMicroUsdc} micro-USDC, ${bal.latencyMs}ms)` : bal.error
);

console.table(rows);
if (failed > 0) {
  console.error(`\n${failed} live contract check(s) failed.`);
  process.exit(1);
}
console.log("\nAll live unpaid contract checks passed (zero funds spent).");
