"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Bot,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Play,
  PlusCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { EXPLORER_ACCOUNT_URLS, type StellarNetwork } from "@/lib/registry";
import type { AgentRecordDTO, GlobalStatsDTO, SandboxService } from "@/lib/sandbox";

interface Props {
  onInspectAddress: (address: string, network: StellarNetwork) => void;
}

interface SandboxStateResponse {
  contractId: string;
  treasuryAddress: string;
  contractExplorerUrl: string;
  services: SandboxService[];
  stats: GlobalStatsDTO;
  agents: AgentRecordDTO[];
  activeAgent: AgentRecordDTO | null;
  activeBalanceXlm: number | null;
}

interface StoredAgent {
  address: string;
  secretKey: string;
  name: string;
}

interface ExecutionLog {
  id: string;
  serviceName: string;
  amountXlm: number;
  probeStatus: number;
  settled: boolean;
  txHash: string;
  explorerUrl: string;
  blockedReason: string | null;
  unlockedPayload: Record<string, unknown> | null;
}

const STORAGE_KEY = "pulra_sandbox_agent_v1";

const POLICY_PRESETS = [
  { label: "Standard Guard", daily: "3", perTx: "2", hint: "Blocks 5 XLM call" },
  { label: "Tight Daily Cap", daily: "1", perTx: "1", hint: "Hits 24h cap fast" },
  { label: "High Allowance", daily: "25", perTx: "5", hint: "Allows all 3 APIs" },
];

function shortAddr(addr: string) {
  if (addr.length <= 13) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-5)}`;
}

export default function AgentSandbox({ onInspectAddress }: Props) {
  const [state, setState] = useState<SandboxStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [storedAgent, setStoredAgent] = useState<StoredAgent | null>(null);
  const [creating, setCreating] = useState(false);
  const [createStep, setCreateStep] = useState<string>("");
  const [agentName, setAgentName] = useState("Research Bot #1");
  const [dailyLimit, setDailyLimit] = useState("3");
  const [maxPerTx, setMaxPerTx] = useState("2");

  const [runningServiceId, setRunningServiceId] = useState<string | null>(null);
  const [runPhase, setRunPhase] = useState<string>("");
  const [logs, setLogs] = useState<ExecutionLog[]>([]);

  const loadState = useCallback(async (agentAddress?: string | null) => {
    setLoading(true);
    setError(null);
    try {
      const qs = agentAddress ? `?agent=${encodeURIComponent(agentAddress)}` : "";
      const res = await fetch(`/api/sandbox/state${qs}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load sandbox state");
      setState(json as SandboxStateResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let saved: StoredAgent | null = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) saved = JSON.parse(raw) as StoredAgent;
    } catch {
      saved = null;
    }
    if (saved?.address && saved?.secretKey) {
      setStoredAgent(saved);
      loadState(saved.address);
    } else {
      loadState(null);
    }
  }, [loadState]);

  async function handleCreateAgent(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    setCreateStep("Generating Testnet wallet, funding via Friendbot & registering on Soroban...");

    try {
      const res = await fetch("/api/sandbox/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: agentName,
          dailyLimitXlm: Number(dailyLimit),
          maxPerTxXlm: Number(maxPerTx),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to create agent");

      const nextStored: StoredAgent = {
        address: json.address,
        secretKey: json.secretKey,
        name: json.record?.name || agentName,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextStored));
      setStoredAgent(nextStored);
      setLogs([]);
      await loadState(nextStored.address);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create agent");
    } finally {
      setCreating(false);
      setCreateStep("");
    }
  }

  async function handleCallService(service: SandboxService) {
    if (!storedAgent) return;
    setRunningServiceId(service.id);
    setError(null);

    try {
      // Step 1: Real HTTP 402 Probe
      setRunPhase(`Calling endpoint → expecting HTTP 402 invoice (${service.priceXlm} XLM)...`);
      const probeRes = await fetch("/api/sandbox/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: "probe", serviceId: service.id }),
      });
      const probeStatus = probeRes.status;

      // Step 2: Settle via Soroban Guard Contract
      setRunPhase(
        `HTTP ${probeStatus} received → invoking pay_service() on Soroban Guard...`
      );
      const settleRes = await fetch("/api/sandbox/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          step: "settle",
          serviceId: service.id,
          secretKey: storedAgent.secretKey,
        }),
      });
      const settleJson = await settleRes.json();
      if (!settleRes.ok) {
        throw new Error(settleJson.error || "Failed to execute Soroban payment");
      }

      setLogs((prev) => [
        {
          id: `${settleJson.txHash}-${prev.length}`,
          serviceName: service.name,
          amountXlm: service.priceXlm,
          probeStatus,
          settled: Boolean(settleJson.settled),
          txHash: settleJson.txHash,
          explorerUrl: settleJson.explorerUrl,
          blockedReason: settleJson.blockedReason || null,
          unlockedPayload: settleJson.unlockedPayload || null,
        },
        ...prev,
      ]);

      await loadState(storedAgent.address);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Execution error");
    } finally {
      setRunningServiceId(null);
      setRunPhase("");
    }
  }

  function handleResetActiveAgent() {
    localStorage.removeItem(STORAGE_KEY);
    setStoredAgent(null);
    setLogs([]);
    loadState(null);
  }

  const activeRecord = state?.activeAgent ?? null;
  const spentPct = activeRecord
    ? Math.min(
        100,
        Math.round((activeRecord.spentTodayXlm / Math.max(activeRecord.dailyLimitXlm, 0.0001)) * 100)
      )
    : 0;
  const remainingToday = activeRecord
    ? Math.max(0, Number((activeRecord.dailyLimitXlm - activeRecord.spentTodayXlm).toFixed(4)))
    : 0;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Live Soroban Testnet Contract
              </span>
              <span className="text-xs text-slate-500">Zero wallet setup needed</span>
            </div>
            <h2 className="mt-2 text-lg font-bold text-white">
              Guarded Agent Payment Sandbox (x402 + Soroban)
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-400">
              Spawn an autonomous Testnet agent wallet, register its per-transaction and 24-hour
              spending caps on-chain, and fire real HTTP 402 requests. Payments within policy
              settle XLM through the contract and appear live in the Testnet analytics feed;
              overspending attempts are blocked on-chain with a verifiable explorer event.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {state?.contractExplorerUrl && (
              <a
                href={state.contractExplorerUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500/50 hover:text-white"
              >
                <span className="font-mono text-slate-400">
                  {shortAddr(state.contractId)}
                </span>
                <span>Open in Explorer</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={() => loadState(storedAgent?.address)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Sync Chain
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* 4 Live On-Chain Global KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>Registered Agents</span>
            <Bot className="h-3.5 w-3.5 text-violet-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {state?.stats.totalAgents ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Stored in Soroban state</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>Settled Payments</span>
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-300">
            {state?.stats.totalPayments ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Passed spending policy</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>Blocked Overspends</span>
            <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-rose-300">
            {state?.stats.totalBlocked ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Prevented on-chain</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>Protected Volume</span>
            <Wallet className="h-3.5 w-3.5 text-sky-400" />
          </div>
          <p className="mt-2 flex items-baseline gap-1.5 text-2xl font-bold text-white">
            <span>{state?.stats.totalVolumeXlm ?? 0}</span>
            <span className="text-xs font-medium text-slate-400">XLM</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Settled via native SAC</p>
        </div>
      </div>

      {/* Main Split: Agent Builder/Card + x402 Test Bench */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Create or Active Agent */}
        <div className="space-y-4 lg:col-span-5">
          {!storedAgent || !activeRecord ? (
            <form
              onSubmit={handleCreateAgent}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4"
            >
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Sparkles className="h-4 w-4 text-sky-400" />
                  1. Deploy a Guarded Testnet Agent
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Auto-funds a fresh Testnet wallet with Friendbot and registers your spending caps
                  on Soroban.
                </p>
              </div>

              {/* Quick Policy Presets */}
              <div className="grid grid-cols-3 gap-2">
                {POLICY_PRESETS.map((preset) => {
                  const selected = dailyLimit === preset.daily && maxPerTx === preset.perTx;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setDailyLimit(preset.daily);
                        setMaxPerTx(preset.perTx);
                      }}
                      className={`rounded-lg border px-2 py-2 text-left transition ${
                        selected
                          ? "border-sky-500/60 bg-sky-500/10 text-white"
                          : "border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700"
                      }`}
                    >
                      <p className="text-[11px] font-semibold">{preset.label}</p>
                      <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                        {preset.daily}d / {preset.perTx}tx
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Agent Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={32}
                    value={agentName}
                    onChange={(e) => setAgentName(e.target.value)}
                    placeholder="e.g. Arbitrage Scout"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      24h Daily Limit (XLM)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      max="1000"
                      required
                      value={dailyLimit}
                      onChange={(e) => setDailyLimit(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Max per Tx (XLM)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      max={dailyLimit || "1000"}
                      required
                      value={maxPerTx}
                      onChange={(e) => setMaxPerTx(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={creating}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {creating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Deploying on Testnet...</span>
                  </>
                ) : (
                  <>
                    <PlusCircle className="h-4 w-4" />
                    <span>Create &amp; Register Agent on Soroban</span>
                  </>
                )}
              </button>

              {createStep && (
                <p className="text-[11px] text-sky-300">{createStep}</p>
              )}
            </form>
          ) : (
            <div className="rounded-xl border border-emerald-500/30 bg-slate-900/80 p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    Active On-Chain Agent
                  </span>
                  <h3 className="mt-1.5 text-base font-bold text-white">
                    {activeRecord.name}
                  </h3>
                  <div className="mt-1 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onInspectAddress(activeRecord.address, "testnet")}
                      className="font-mono text-xs text-sky-400 hover:underline"
                      title="Inspect this agent in Address Inspector"
                    >
                      {shortAddr(activeRecord.address)}
                    </button>
                    <a
                      href={`${EXPLORER_ACCOUNT_URLS.testnet}${activeRecord.address}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 text-[11px] text-slate-400 hover:text-white"
                      title="View wallet on Stellar Expert Testnet"
                    >
                      <span>Explorer</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleResetActiveAgent}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  New Agent
                </button>
              </div>

              {/* Daily Budget Bar */}
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">24h Budget Used</span>
                  <span className="font-mono font-semibold text-white">
                    {activeRecord.spentTodayXlm} / {activeRecord.dailyLimitXlm} XLM ({spentPct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full transition-all ${
                      spentPct >= 90 ? "bg-rose-500" : spentPct >= 60 ? "bg-amber-400" : "bg-emerald-400"
                    }`}
                    style={{ width: `${spentPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Max per Tx: {activeRecord.maxPerTxXlm} XLM</span>
                  <span>Remaining: {remainingToday} XLM</span>
                </div>
              </div>

              {/* Agent Metrics */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
                  <p className="text-[10px] text-slate-400">Wallet Balance</p>
                  <p className="mt-1 font-mono text-xs font-bold text-white">
                    {state?.activeBalanceXlm?.toLocaleString("en-US", {
                      maximumFractionDigits: 2,
                    }) ?? "—"}{" "}
                    XLM
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
                  <p className="text-[10px] text-slate-400">Paid Txs</p>
                  <p className="mt-1 text-xs font-bold text-emerald-300">
                    {activeRecord.txCount}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
                  <p className="text-[10px] text-slate-400">Blocked Txs</p>
                  <p className="mt-1 text-xs font-bold text-rose-300">
                    {activeRecord.blockedCount}
                  </p>
                </div>
              </div>

              <p className="rounded-lg border border-slate-800/80 bg-slate-950/50 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
                Tip: Test both guardrails on-chain — fire an API priced above{" "}
                <span className="font-mono text-slate-200">{activeRecord.maxPerTxXlm} XLM</span>{" "}
                for a per-tx block, or spend past{" "}
                <span className="font-mono text-slate-200">{remainingToday} XLM</span> remaining
                for a 24h budget block.
              </p>
            </div>
          )}
        </div>

        {/* Right: x402 Service Endpoints */}
        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                <Activity className="h-4 w-4 text-emerald-400" />
                2. Fire Real x402 Requests Through Soroban Guard
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Each button triggers an actual HTTP 402 invoice handshake, then submits{" "}
                <code className="text-sky-300">pay_service()</code> to the Testnet contract.
              </p>
            </div>

            <div className="space-y-3">
              {(state?.services || []).map((svc) => {
                const isRunning = runningServiceId === svc.id;
                const willExceedPerTx =
                  activeRecord && svc.priceXlm > activeRecord.maxPerTxXlm;
                const willExceedDaily =
                  activeRecord &&
                  !willExceedPerTx &&
                  activeRecord.spentTodayXlm + svc.priceXlm > activeRecord.dailyLimitXlm;

                return (
                  <div
                    key={svc.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-white">
                          {svc.name}
                        </span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                          {svc.tag}
                        </span>
                        <span className="font-mono text-xs font-bold text-sky-300">
                          {svc.priceXlm} XLM
                        </span>
                        {willExceedPerTx && (
                          <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-300">
                            Exceeds Max/Tx Cap
                          </span>
                        )}
                        {willExceedDaily && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                            Exceeds 24h Daily Cap
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-400">{svc.description}</p>
                    </div>

                    <button
                      type="button"
                      disabled={!storedAgent || !activeRecord || runningServiceId !== null}
                      onClick={() => handleCallService(svc)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {isRunning ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Settling...</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" />
                          <span>Call x402 API</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>

            {runPhase && (
              <div className="flex items-center gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                <span>{runPhase}</span>
              </div>
            )}

            {/* Execution Trace Output */}
            {logs.length > 0 && (
              <div className="space-y-3 border-t border-slate-800 pt-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Live x402 + Soroban Execution Trace
                </h4>
                {logs.map((log) => (
                  <div
                    key={log.id}
                    className={`rounded-xl border p-3.5 text-xs space-y-2 ${
                      log.settled
                        ? "border-emerald-500/30 bg-emerald-500/5"
                        : "border-rose-500/30 bg-rose-500/5"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {log.settled ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <ShieldAlert className="h-4 w-4 text-rose-400" />
                        )}
                        <span className="font-semibold text-white">
                          {log.serviceName} ({log.amountXlm} XLM)
                        </span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                          HTTP {log.probeStatus}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            log.settled
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-rose-500/20 text-rose-300"
                          }`}
                        >
                          {log.settled ? "SETTLED ON-CHAIN" : "BLOCKED BY GUARD"}
                        </span>
                      </div>

                      <a
                        href={log.explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-sky-300 hover:underline"
                      >
                        <span>Open in Explorer</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    {log.blockedReason && (
                      <p className="text-rose-200">{log.blockedReason}</p>
                    )}

                    {log.unlockedPayload && (
                      <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-2.5 font-mono text-[11px] text-emerald-200">
                        {JSON.stringify(log.unlockedPayload, null, 2)}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Table: On-Chain Guarded Agents Registry */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70">
        <div className="border-b border-slate-800 px-5 py-4">
          <h3 className="text-sm font-semibold text-white">
            On-Chain Guarded Agents Registry
          </h3>
          <p className="text-xs text-slate-400">
            Live state read directly from <code className="text-sky-300">list_agents()</code> on
            Soroban Testnet
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950/40 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-5 py-3">Agent</th>
                <th className="px-5 py-3">Wallet</th>
                <th className="px-5 py-3">24h Budget Usage</th>
                <th className="px-5 py-3">Max / Tx</th>
                <th className="px-5 py-3">Total Spent</th>
                <th className="px-5 py-3 text-right">Paid / Blocked</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {!state || state.agents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                    No agents registered yet. Create the first guarded agent above.
                  </td>
                </tr>
              ) : (
                state.agents.map((ag) => {
                  const pct = Math.min(
                    100,
                    Math.round((ag.spentTodayXlm / Math.max(ag.dailyLimitXlm, 0.0001)) * 100)
                  );
                  return (
                    <tr key={ag.address} className="hover:bg-slate-800/40">
                      <td className="whitespace-nowrap px-5 py-3 font-semibold text-white">
                        {ag.name}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3">
                        <button
                          type="button"
                          onClick={() => onInspectAddress(ag.address, "testnet")}
                          className="font-mono text-sky-300 hover:underline"
                        >
                          {shortAddr(ag.address)}
                        </button>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-800">
                            <div
                              className={`h-full ${
                                pct >= 90 ? "bg-rose-500" : "bg-emerald-400"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="font-mono text-slate-300">
                            {ag.spentTodayXlm} / {ag.dailyLimitXlm} XLM
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 font-mono text-slate-300">
                        {ag.maxPerTxXlm} XLM
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 font-mono font-semibold text-emerald-300">
                        {ag.totalSpentXlm} XLM
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right font-mono">
                        <span className="text-emerald-300">{ag.txCount}</span>
                        <span className="mx-1 text-slate-600">/</span>
                        <span className="text-rose-300">{ag.blockedCount}</span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
