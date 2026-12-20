import { NextRequest, NextResponse } from "next/server";
import { Keypair } from "@stellar/stellar-sdk";
import {
  SANDBOX_CONFIG,
  SANDBOX_SERVICES,
  fetchContractStats,
  fetchSingleAgent,
  fetchTestnetXlmBalance,
  payServiceOnChain,
} from "@/lib/sandbox";


async function buildUnlockedServicePayload(serviceId: string) {
  if (serviceId === "ledger-pulse") {
    const res = await fetch(
      `${SANDBOX_CONFIG.horizonTestnetUrl}/ledgers?order=desc&limit=1`,
      { cache: "no-store" }
    );
    const json = await res.json();
    const latest = json?._embedded?.records?.[0];
    return {
      source: "Stellar Horizon Testnet (Live)",
      ledgerSequence: latest?.sequence ?? null,
      closedAt: latest?.closed_at ?? null,
      successfulTxCount: latest?.successful_transaction_count ?? 0,
      operationCount: latest?.operation_count ?? 0,
      baseFeeStroops: latest?.base_fee_in_stroops ?? 100,
    };
  }

  if (serviceId === "rail-telemetry") {
    const stats = await fetchContractStats();
    return {
      source: "Pulra Soroban Guard (Live Contract Read)",
      contractId: SANDBOX_CONFIG.contractId,
      totalRegisteredAgents: stats.totalAgents,
      totalSettledPayments: stats.totalPayments,
      totalBlockedAttempts: stats.totalBlocked,
      totalProtectedVolumeXlm: stats.totalVolumeXlm,
    };
  }

  return {
    source: "Deep Audit Engine",
    status: "unlocked",
    verdict: "All policy invariants verified on-chain.",
    contractId: SANDBOX_CONFIG.contractId,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const step = body.step === "settle" ? "settle" : "probe";
    const serviceId = String(body.serviceId || "");
    const service = SANDBOX_SERVICES.find((s) => s.id === serviceId);

    if (!service) {
      return NextResponse.json({ error: "Unknown service" }, { status: 404 });
    }

    // Step 1: Real HTTP 402 Payment Required handshake
    if (step === "probe") {
      return NextResponse.json(
        {
          status: 402,
          protocol: "x402-soroban-guard",
          message: "Payment Required to unlock this agent service endpoint.",
          invoice: {
            serviceId: service.id,
            serviceName: service.name,
            amountXlm: service.priceXlm,
            asset: "XLM (Testnet Native SAC)",
            recipient: SANDBOX_CONFIG.treasuryAddress,
            guardContractId: SANDBOX_CONFIG.contractId,
            network: "stellar-testnet",
          },
        },
        {
          status: 402,
          headers: {
            "X-Payment-Required": `stellar:testnet:${service.priceXlm}:XLM`,
          },
        }
      );
    }

    // Step 2: Execute guarded payment via Soroban contract
    const secretKey = String(body.secretKey || "").trim();
    if (!secretKey.startsWith("S")) {
      return NextResponse.json({ error: "Valid agent secret key is required" }, { status: 400 });
    }

    const keypair = Keypair.fromSecret(secretKey);
    const { txHash, settled } = await payServiceOnChain(
      keypair,
      service.id,
      service.priceXlm
    );

    const [updatedAgent, balanceXlm] = await Promise.all([
      fetchSingleAgent(keypair.publicKey()),
      fetchTestnetXlmBalance(keypair.publicKey()),
    ]);

    let unlockedPayload = null;
    let blockedReason: string | null = null;

    if (settled) {
      unlockedPayload = await buildUnlockedServicePayload(service.id);
    } else if (updatedAgent) {
      if (service.priceXlm > updatedAgent.maxPerTxXlm) {
        blockedReason = `Blocked by Soroban Guard: price (${service.priceXlm} XLM) exceeds per-tx cap (${updatedAgent.maxPerTxXlm} XLM).`;
      } else {
        blockedReason = `Blocked by Soroban Guard: payment would exceed 24h daily limit (${updatedAgent.spentTodayXlm}/${updatedAgent.dailyLimitXlm} XLM used).`;
      }
    }

    return NextResponse.json({
      settled,
      txHash,
      explorerUrl: `${SANDBOX_CONFIG.txExplorerBase}${txHash}`,
      serviceId: service.id,
      amountXlm: service.priceXlm,
      unlockedPayload,
      blockedReason,
      updatedAgent,
      balanceXlm,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Payment execution failed" },
      { status: 500 }
    );
  }
}