import { NextRequest, NextResponse } from "next/server";
import { fetchNetworkPayments } from "@/lib/horizon";
import { StellarNetwork } from "@/lib/registry";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const netParam = searchParams.get("network");
  const network: StellarNetwork = netParam === "testnet" ? "testnet" : "mainnet";

  // Scan deeper on Testnet so multi-day x402 facilitator + Pulra Sandbox history is visible
  const defaultLimit = network === "testnet" ? 150 : 60;
  const rawLimit = searchParams.get("limit");
  const parsedLimit = rawLimit !== null ? Number(rawLimit) : defaultLimit;
  const limitPerSource =
    Number.isFinite(parsedLimit) && parsedLimit > 0
      ? Math.min(Math.floor(parsedLimit), 200)
      : defaultLimit;

  const includeSpam = searchParams.get("includeSpam") === "true";
  const forceRefresh = searchParams.get("refresh") === "true";

  try {
    const data = await fetchNetworkPayments(network, {
      limitPerSource,
      includeSpam,
      forceRefresh,
    });

    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load Stellar payments";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
