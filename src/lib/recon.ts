// Read-only BitGo / Paxos daily x402 treasury reconciliation helper.
// Tracks UnyKorn LLC's own x402 rail fee collectors in integer micro-USDC and paper-checklist mode.
// Zero client funds held; zero automated withdrawals or key exports.

export const UNYKORN_TREASURY_PAYTO = "0x7d9a65d06dcc435a52D5880C6310Bd6E96c156DB";
export const SETTLEMENT_TWIN_ADDRESS = "0x69595cce62bD0D128d5760774406bb253Ea97DB1";
export const KIOSK_PAYTO_ADDRESS = "0xc9c7ec59a13d5b6d9d3c810095dd29884d615899";

export interface ReconProbeSlice {
  ok: boolean;
  origin?: string;
  quote?: {
    payTo: string;
    network: string;
    networkLabel?: string;
    atomic: string;
    usdFormatted: string;
  };
  lanes?: Array<{
    network: string;
    networkLabel?: string;
    assetSymbol: string;
    transferMethod: string;
    payTo: string;
  }>;
  error?: string;
}

export interface ReconSummaryInput {
  genesisProbe: ReconProbeSlice;
  tokenKioskProbe: ReconProbeSlice;
  bitgoDepositAddress?: string;
  paxosAccountRef?: string;
}

export interface ReconChecklistStep {
  step: number;
  title: string;
  status: "verified_live" | "pending_operator_input" | "operator_manual_gate";
  detail: string;
}

export function buildReconSummary(input: ReconSummaryInput) {
  const liveGenesisPayTo = input.genesisProbe.ok && input.genesisProbe.quote ? input.genesisProbe.quote.payTo : null;
  const payToMatch =
    liveGenesisPayTo !== null && liveGenesisPayTo.toLowerCase() === UNYKORN_TREASURY_PAYTO.toLowerCase();

  const liveKioskPayTo =
    input.tokenKioskProbe.ok && input.tokenKioskProbe.quote ? input.tokenKioskProbe.quote.payTo : null;
  const kioskLanes = input.tokenKioskProbe.ok && input.tokenKioskProbe.lanes ? input.tokenKioskProbe.lanes.length : 0;

  const bitgoTarget =
    input.bitgoDepositAddress && input.bitgoDepositAddress.trim()
      ? input.bitgoDepositAddress.trim()
      : "PENDING_OPERATOR_ASSIGNMENT";
  const paxosTarget =
    input.paxosAccountRef && input.paxosAccountRef.trim()
      ? input.paxosAccountRef.trim()
      : "PENDING_OPERATOR_ASSIGNMENT";

  const checklist: ReconChecklistStep[] = [
    {
      step: 1,
      title: "Unpaid 402 contract verification",
      status: input.genesisProbe.ok && input.tokenKioskProbe.ok && payToMatch ? "verified_live" : "pending_operator_input",
      detail:
        input.genesisProbe.ok && input.tokenKioskProbe.ok
          ? payToMatch
            ? `Genesis402 payTo=${liveGenesisPayTo} (matches UnyKorn Treasury) | Token Kiosk payTo=${liveKioskPayTo} (${kioskLanes} lanes)`
            : `MISMATCH: Genesis402 live payTo=${liveGenesisPayTo} != expected ${UNYKORN_TREASURY_PAYTO}; halt sweeps and inspect Worker/DNS.`
          : "One or more unpaid rail probes failed; inspect /api/status before reconciling.",
    },
    {
      step: 2,
      title: "Base/Polygon/Solana USDC inflow tally in bigint micro-USDC",
      status: "operator_manual_gate",
      detail: `Sum settled x402 receipts into ${UNYKORN_TREASURY_PAYTO} and settlement twin ${SETTLEMENT_TWIN_ADDRESS} using integer micro-USDC (1_000_000n = $1.00).`,
    },
    {
      step: 3,
      title: "BitGo Enterprise qualified custody deposit match",
      status: bitgoTarget === "PENDING_OPERATOR_ASSIGNMENT" ? "pending_operator_input" : "operator_manual_gate",
      detail:
        bitgoTarget === "PENDING_OPERATOR_ASSIGNMENT"
          ? "Set BITGO_BASE_USDC_DEPOSIT_ADDRESS (read-only deposit destination) after confirming BitGo Enterprise wallet ID in session."
          : `Match Base/Polygon USDC transfers against BitGo deposit address ${bitgoTarget} (explicit operator approval required before any sweep).`,
    },
    {
      step: 4,
      title: "Paxos / itBit USD conversion recon",
      status: paxosTarget === "PENDING_OPERATOR_ASSIGNMENT" ? "pending_operator_input" : "operator_manual_gate",
      detail:
        paxosTarget === "PENDING_OPERATOR_ASSIGNMENT"
          ? "Set PAXOS_ACCOUNT_REF once Paxos/itBit settlement account reference is assigned for USD off-ramp tracking."
          : `Reconcile USDC-to-USD settlement tickets under Paxos reference ${paxosTarget}.`,
    },
    {
      step: 5,
      title: "Outbound domain/vendor burn audit",
      status: "operator_manual_gate",
      detail: "Verify net service-fee margin against Cloudflare, domain renewals, and LLM gateway usage; retire any unused non-UnyKorn vendor hostnames.",
    },
  ];

  return {
    at: new Date().toISOString(),
    mode: "read_only_checklist" as const,
    automatedWithdrawalsEnabled: false as const,
    clientFundsHeld: false as const,
    collectors: {
      unykornTreasuryExpected: UNYKORN_TREASURY_PAYTO,
      genesis402PayToLive: liveGenesisPayTo,
      payToMatch,
      settlementTwin: SETTLEMENT_TWIN_ADDRESS,
      tokenKioskPayToLive: liveKioskPayTo,
      tokenKioskExpected: KIOSK_PAYTO_ADDRESS,
      tokenKioskLaneCount: kioskLanes,
    },
    settlementTargets: {
      bitgoEnterpriseUsdc: bitgoTarget,
      paxosOfframpRef: paxosTarget,
    },
    checklist,
  };
}
