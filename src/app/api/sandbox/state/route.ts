import { NextRequest, NextResponse } from "next/server";
import {
  SANDBOX_CONFIG,
  SANDBOX_SERVICES,
  fetchAllAgents,
  fetchContractStats,
  fetchSingleAgent,
  fetchTestnetXlmBalance,
} from "@/lib/sandbox";


export async function GET(req: NextRequest) {
  try {
    const activeAddress = req.nextUrl.searchParams.get("agent");

    const [stats, agents, activeAgent, activeBalance] = await Promise.all([
      fetchContractStats(),
      fetchAllAgents(),
      activeAddress ? fetchSingleAgent(activeAddress) : Promise.resolve(null),
      activeAddress ? fetchTestnetXlmBalance(activeAddress) : Promise.resolve(null),
    ]);

    return NextResponse.json({
      contractId: SANDBOX_CONFIG.contractId,
      treasuryAddress: SANDBOX_CONFIG.treasuryAddress,
      contractExplorerUrl: SANDBOX_CONFIG.contractExplorerUrl,
      services: SANDBOX_SERVICES,
      stats,
      agents,
      activeAgent,
      activeBalanceXlm: activeBalance,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to read Soroban state" },
      { status: 500 }
    );
  }
}