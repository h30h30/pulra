import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
} from "@stellar/stellar-sdk";

export const SANDBOX_CONFIG = {
  network: "testnet" as const,
  contractId: "CCML3DSGHDUN72V3LTFX57B4KNYZKQQZQNSWFPO6BRL62RSKYW4O3DH2",
  xlmSac: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
  treasuryAddress: "GBP5MYUDCVQ67SQ3HHZ3ZSAYJPKCPXUN7RGQGCP5ELF3BIQEZ4Q7DWQT",
  sorobanRpcUrl: "https://soroban-testnet.stellar.org",
  horizonTestnetUrl: "https://horizon-testnet.stellar.org",
  friendbotUrl: "https://friendbot.stellar.org",
  contractExplorerUrl:
    "https://stellar.expert/explorer/testnet/contract/CCML3DSGHDUN72V3LTFX57B4KNYZKQQZQNSWFPO6BRL62RSKYW4O3DH2",
  txExplorerBase: "https://stellar.expert/explorer/testnet/tx/",
};

export interface SandboxService {
  id: string;
  name: string;
  description: string;
  priceXlm: number;
  tag: string;
}

export const SANDBOX_SERVICES: SandboxService[] = [
  {
    id: "ledger-pulse",
    name: "Live Ledger Pulse",
    description: "Fetches real-time Stellar Testnet ledger sequence, fee stats, and close time.",
    priceXlm: 0.5,
    tag: "Micro API",
  },
  {
    id: "rail-telemetry",
    name: "Guard Telemetry Snapshot",
    description: "Returns aggregated on-chain Soroban spending guard metrics and health check.",
    priceXlm: 1.5,
    tag: "Analytics API",
  },
  {
    id: "deep-audit",
    name: "High-Cost Deep Audit",
    description: "Premium heavy call designed to trigger your Soroban per-tx or daily cap.",
    priceXlm: 5.0,
    tag: "Guardrail Test",
  },
];

export interface AgentRecordDTO {
  address: string;
  name: string;
  dailyLimitXlm: number;
  maxPerTxXlm: number;
  spentTodayXlm: number;
  totalSpentXlm: number;
  txCount: number;
  blockedCount: number;
  createdAt: number;
  lastTxAt: number;
}

export interface GlobalStatsDTO {
  totalAgents: number;
  totalPayments: number;
  totalBlocked: number;
  totalVolumeXlm: number;
}

const STROOPS_PER_XLM = 10_000_000;

export function xlmToStroops(xlm: number): bigint {
  return BigInt(Math.round(xlm * STROOPS_PER_XLM));
}

export function stroopsToXlm(stroops: bigint | number | string): number {
  const n = typeof stroops === "bigint" ? Number(stroops) : Number(stroops || 0);
  return Number((n / STROOPS_PER_XLM).toFixed(4));
}

export function getRpcServer(): rpc.Server {
  return new rpc.Server(SANDBOX_CONFIG.sorobanRpcUrl);
}

function normalizeAgent(raw: Record<string, unknown>): AgentRecordDTO {
  return {
    address: String(raw.address ?? ""),
    name: String(raw.name ?? "Unnamed Agent"),
    dailyLimitXlm: stroopsToXlm(raw.daily_limit as bigint),
    maxPerTxXlm: stroopsToXlm(raw.max_per_tx as bigint),
    spentTodayXlm: stroopsToXlm(raw.spent_today as bigint),
    totalSpentXlm: stroopsToXlm(raw.total_spent as bigint),
    txCount: Number(raw.tx_count ?? 0),
    blockedCount: Number(raw.blocked_count ?? 0),
    createdAt: Number(raw.created_at ?? 0),
    lastTxAt: Number(raw.last_tx_at ?? 0),
  };
}

function normalizeStats(raw: Record<string, unknown>): GlobalStatsDTO {
  return {
    totalAgents: Number(raw.total_agents ?? 0),
    totalPayments: Number(raw.total_payments ?? 0),
    totalBlocked: Number(raw.total_blocked ?? 0),
    totalVolumeXlm: stroopsToXlm(raw.total_volume as bigint),
  };
}

async function simulateReadOnly<T>(
  method: string,
  ...args: Parameters<Contract["call"]> extends [string, ...infer R] ? R : never
): Promise<T | null> {
  const server = getRpcServer();
  const contract = new Contract(SANDBOX_CONFIG.contractId);
  const dummySource = new Account(SANDBOX_CONFIG.treasuryAddress, "0");

  const tx = new TransactionBuilder(dummySource, {
    fee: BASE_FEE,
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    throw new Error(sim.error || `Simulation failed for ${method}`);
  }
  if (!sim.result?.retval) return null;
  return scValToNative(sim.result.retval) as T;
}

export async function fetchContractStats(): Promise<GlobalStatsDTO> {
  const raw = await simulateReadOnly<Record<string, unknown>>("get_stats");
  if (!raw) {
    return { totalAgents: 0, totalPayments: 0, totalBlocked: 0, totalVolumeXlm: 0 };
  }
  return normalizeStats(raw);
}

export async function fetchAllAgents(): Promise<AgentRecordDTO[]> {
  const raw = await simulateReadOnly<Array<Record<string, unknown>>>("list_agents");
  if (!Array.isArray(raw)) return [];
  return raw.map(normalizeAgent).sort((a, b) => b.createdAt - a.createdAt);
}

export async function fetchSingleAgent(address: string): Promise<AgentRecordDTO | null> {
  const raw = await simulateReadOnly<Record<string, unknown> | null>(
    "get_agent",
    new Address(address).toScVal()
  );
  if (!raw) return null;
  return normalizeAgent(raw);
}

export async function fetchTestnetXlmBalance(address: string): Promise<number> {
  try {
    const res = await fetch(`${SANDBOX_CONFIG.horizonTestnetUrl}/accounts/${address}`, {
      cache: "no-store",
    });
    if (!res.ok) return 0;
    const json = await res.json();
    const native = (json.balances || []).find(
      (b: { asset_type: string; balance: string }) => b.asset_type === "native"
    );
    return native ? Number(Number(native.balance).toFixed(4)) : 0;
  } catch {
    return 0;
  }
}

export async function fundWithFriendbot(address: string): Promise<void> {
  const res = await fetch(
    `${SANDBOX_CONFIG.friendbotUrl}?addr=${encodeURIComponent(address)}`,
    { cache: "no-store" }
  );
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Friendbot funding failed: ${text.slice(0, 160)}`);
  }
}

async function waitForRpcAccount(server: rpc.Server, address: string) {
  for (let i = 0; i < 6; i++) {
    try {
      return await server.getAccount(address);
    } catch {
      await new Promise((r) => setTimeout(r, 1200));
    }
  }
  return server.getAccount(address);
}

async function submitAndWait(
  keypair: Keypair,
  method: string,
  args: Parameters<Contract["call"]> extends [string, ...infer R] ? R : never
): Promise<{ txHash: string; returnValue: unknown }> {
  const server = getRpcServer();
  const account = await waitForRpcAccount(server, keypair.publicKey());
  const contract = new Contract(SANDBOX_CONFIG.contractId);

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(60)
    .build();

  const prepared = await server.prepareTransaction(tx);
  prepared.sign(keypair);

  const sendRes = await server.sendTransaction(prepared);
  if (sendRes.status === "ERROR") {
    throw new Error(`Transaction rejected by Soroban RPC: ${JSON.stringify(sendRes.errorResult)}`);
  }

  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 1200));
    const txRes = await server.getTransaction(sendRes.hash);
    if (txRes.status === "SUCCESS") {
      const returnValue = txRes.returnValue ? scValToNative(txRes.returnValue) : null;
      return { txHash: sendRes.hash, returnValue };
    }
    if (txRes.status === "FAILED") {
      throw new Error(`On-chain execution failed (tx: ${sendRes.hash})`);
    }
  }

  throw new Error(`Transaction confirmation timed out (tx: ${sendRes.hash})`);
}

export async function registerAgentOnChain(
  keypair: Keypair,
  name: string,
  dailyLimitXlm: number,
  maxPerTxXlm: number
): Promise<{ txHash: string; record: AgentRecordDTO }> {
  const { txHash, returnValue } = await submitAndWait(keypair, "register_agent", [
    new Address(keypair.publicKey()).toScVal(),
    nativeToScVal(name, { type: "string" }),
    nativeToScVal(xlmToStroops(dailyLimitXlm), { type: "i128" }),
    nativeToScVal(xlmToStroops(maxPerTxXlm), { type: "i128" }),
  ]);

  const record = returnValue
    ? normalizeAgent(returnValue as Record<string, unknown>)
    : (await fetchSingleAgent(keypair.publicKey()))!;

  return { txHash, record };
}

export async function payServiceOnChain(
  keypair: Keypair,
  serviceId: string,
  amountXlm: number
): Promise<{ txHash: string; settled: boolean }> {
  const { txHash, returnValue } = await submitAndWait(keypair, "pay_service", [
    new Address(keypair.publicKey()).toScVal(),
    new Address(SANDBOX_CONFIG.treasuryAddress).toScVal(),
    nativeToScVal(serviceId, { type: "string" }),
    nativeToScVal(xlmToStroops(amountXlm), { type: "i128" }),
  ]);

  return {
    txHash,
    settled: Boolean(returnValue),
  };
}