import { NextRequest, NextResponse } from "next/server";
import { fetchNetworkPayments } from "@/lib/horizon";
import { extractPaymentFromEffects, HorizonEffect, ParsedAgentPayment } from "@/lib/parser";
import {
  EXPLORER_ACCOUNT_URLS,
  HORIZON_URLS,
  resolveAddressLabel,
  StellarNetwork,
} from "@/lib/registry";

interface HorizonBalance {
  asset_type: string;
  asset_code?: string;
  balance: string;
}

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const address = (searchParams.get("address") || "").trim().toUpperCase();
  const netParam = searchParams.get("network");
  const network: StellarNetwork = netParam === "testnet" ? "testnet" : "mainnet";

  if (!/^[GC][A-Z2-7]{55}$/.test(address)) {
    return NextResponse.json(
      { error: "Invalid Stellar address. Must be a 56-character G... account or C... contract." },
      { status: 400 }
    );
  }

  const addressType = address.startsWith("C") ? "contract" : "account";
  const label = resolveAddressLabel(address);
  const baseUrl = HORIZON_URLS[network];

  // Check tracked x402/MPP activity first (works for both G... and C... addresses)
  const networkData = await fetchNetworkPayments(network, { limitPerSource: 40 });
  const matchedTracked = networkData.payments.filter(
    (p) => p.from === address || p.to === address
  );

  let balances: { asset: string; balance: number }[] = [];
  let recentPayments: ParsedAgentPayment[] = matchedTracked;

  // For standard G... accounts, also fetch live balances and direct Horizon transactions
  if (addressType === "account") {
    const accountJson = await fetchJson<{ balances?: HorizonBalance[] }>(
      `${baseUrl}/accounts/${address}`
    );

    if (accountJson?.balances) {
      balances = accountJson.balances.map((b) => ({
        asset: b.asset_type === "native" ? "XLM" : b.asset_code || "UNKNOWN",
        balance: Number.parseFloat(b.balance),
      }));
    }

    if (matchedTracked.length === 0) {
      const txJson = await fetchJson<{ _embedded?: { records?: { hash: string; successful: boolean }[] } }>(
        `${baseUrl}/accounts/${address}/transactions?limit=15&order=desc`
      );
      const txs = (txJson?._embedded?.records ?? []).filter((t) => t.successful);

      const parsed = await Promise.all(
        txs.map(async (tx) => {
          const effJson = await fetchJson<{ _embedded?: { records?: HorizonEffect[] } }>(
            `${baseUrl}/transactions/${tx.hash}/effects?limit=15`
          );
          const effects = effJson?._embedded?.records ?? [];
          return extractPaymentFromEffects(effects, {
            txHash: tx.hash,
            network,
            sourceId: "direct-horizon",
            sourceLabel: "Direct Account Lookup",
            protocol: "x402",
          });
        })
      );

      recentPayments = parsed.filter((p): p is ParsedAgentPayment => p !== null && !p.isSpam);
    }
  }

  const sentByAsset: Record<string, number> = {};
  const receivedByAsset: Record<string, number> = {};
  let sentCount = 0;
  let receivedCount = 0;

  for (const p of recentPayments) {
    if (p.from === address) {
      sentCount += 1;
      sentByAsset[p.asset] = Number(((sentByAsset[p.asset] || 0) + p.amount).toFixed(6));
    }
    if (p.to === address) {
      receivedCount += 1;
      receivedByAsset[p.asset] = Number(((receivedByAsset[p.asset] || 0) + p.amount).toFixed(6));
    }
  }

  return NextResponse.json({
    address,
    addressType,
    label,
    network,
    explorerUrl: `${EXPLORER_ACCOUNT_URLS[network]}${address}`,
    balances,
    stats: {
      totalMatchedPayments: recentPayments.length,
      sentCount,
      receivedCount,
      sentByAsset,
      receivedByAsset,
    },
    payments: recentPayments,
  });
}