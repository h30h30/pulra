import { NextRequest, NextResponse } from "next/server";
import { Keypair } from "@stellar/stellar-sdk";
import {
  SANDBOX_CONFIG,
  fetchTestnetXlmBalance,
  fundWithFriendbot,
  registerAgentOnChain,
} from "@/lib/sandbox";


export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const name = String(body.name || "").trim().slice(0, 32);
    const dailyLimitXlm = Number(body.dailyLimitXlm);
    const maxPerTxXlm = Number(body.maxPerTxXlm);

    if (!name) {
      return NextResponse.json({ error: "Agent name is required" }, { status: 400 });
    }
    if (!Number.isFinite(dailyLimitXlm) || dailyLimitXlm <= 0 || dailyLimitXlm > 1000) {
      return NextResponse.json(
        { error: "Daily limit must be between 0.1 and 1000 XLM" },
        { status: 400 }
      );
    }
    if (!Number.isFinite(maxPerTxXlm) || maxPerTxXlm <= 0 || maxPerTxXlm > dailyLimitXlm) {
      return NextResponse.json(
        { error: "Max per transaction must be positive and <= daily limit" },
        { status: 400 }
      );
    }

    const keypair = Keypair.random();
    const publicKey = keypair.publicKey();
    const secretKey = keypair.secret();

    await fundWithFriendbot(publicKey);
    const { txHash, record } = await registerAgentOnChain(
      keypair,
      name,
      dailyLimitXlm,
      maxPerTxXlm
    );
    const balanceXlm = await fetchTestnetXlmBalance(publicKey);

    return NextResponse.json({
      address: publicKey,
      secretKey,
      txHash,
      explorerUrl: `${SANDBOX_CONFIG.txExplorerBase}${txHash}`,
      record,
      balanceXlm,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create agent" },
      { status: 500 }
    );
  }
}