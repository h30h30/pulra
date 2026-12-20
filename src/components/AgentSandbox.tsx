"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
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
  Terminal,
  Wallet,
} from "lucide-react";
import { EXPLORER_ACCOUNT_URLS, type StellarNetwork } from "@/lib/registry";
import type {
  AgentRecordDTO,
  GlobalStatsDTO,
  SandboxService,
} from "@/lib/sandbox";
import CopyButton from "./CopyButton";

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

type AgentSortKey = "name" | "usage" | "maxPerTx" | "totalSpent" | "txCount";
type SortDir = "asc" | "desc";

const STORAGE_KEY = "pulra_sandbox_agent_v1";

const POLICY_PRESETS = [
  {
    label: "Standard Guard",
    daily: "3",
    perTx: "2",
    hint: "Blocks 5 XLM call",
  },
  {
    label: "Tight Daily Cap",
    daily: "1",
    perTx: "1",
    hint: "Hits 24h cap fast",
  },
  {
    label: "High Allowance",
    daily: "25",
    perTx: "5",
    hint: "Allows all 3 APIs",
  },
];

// External store for localStorage so we avoid synchronous setState in useEffect
const storageListeners = new Set<() => void>();

function notifyStorageListeners() {
  for (const l of storageListeners) l();
}

function subscribeStoredAgent(callback: () => void) {
  storageListeners.add(callback);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) callback();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    storageListeners.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

function getStoredAgentRaw(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function getServerStoredAgentRaw(): string | null {
  return null;
}

function shortAddr(addr: string) {
  if (addr.length <= 13) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-5)}`;
}

function SortIcon({ active, dir }: { active: boolean; dir: SortDir }) {
  if (!active) return <ArrowUpDown className="h-3 w-3 opacity-45" />;
  return dir === "asc" ? (
    <ArrowUp className="h-3 w-3 text-sky-600 dark:text-sky-400" />
  ) : (
    <ArrowDown className="h-3 w-3 text-sky-600 dark:text-sky-400" />
  );
}

export default function AgentSandbox({ onInspectAddress }: Props) {
  const storedRaw = useSyncExternalStore(
    subscribeStoredAgent,
    getStoredAgentRaw,
    getServerStoredAgentRaw
  );

  const storedAgent = useMemo<StoredAgent | null>(() => {
    if (!storedRaw) return null;
    try {
      const parsed = JSON.parse(storedRaw) as StoredAgent;
      if (parsed?.address && parsed?.secretKey) return parsed;
      return null;
    } catch {
      return null;
    }
  }, [storedRaw]);

  const [refreshTick, setRefreshTick] = useState(0);
  const [chainState, setChainState] = useState<{
    key: string;
    data: SandboxStateResponse | null;
    error: string | null;
  }>({ key: "", data: null, error: null });

  const [actionError, setActionError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createStep, setCreateStep] = useState<string>("");
  const [agentName, setAgentName] = useState("Research Bot #1");
  const [dailyLimit, setDailyLimit] = useState("3");
  const [maxPerTx, setMaxPerTx] = useState("2");

  const [runningServiceId, setRunningServiceId] = useState<string | null>(null);
  const [runPhase, setRunPhase] = useState<string>("");
  const [logs, setLogs] = useState<ExecutionLog[]>([]);

  const [sortKey, setSortKey] = useState<AgentSortKey>("totalSpent");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const activeAddress = storedAgent?.address ?? "";
  const stateKey = `${activeAddress}:${refreshTick}`;

  useEffect(() => {
    let cancelled = false;
    const qs = activeAddress
      ? `?agent=${encodeURIComponent(activeAddress)}`
      : "";

    fetch(`/api/sandbox/state${qs}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok)
          throw new Error(json.error || "Failed to load sandbox state");
        return json as SandboxStateResponse;
      })
      .then((json) => {
        if (!cancelled) {
          setChainState({ key: stateKey, data: json, error: null });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setChainState((prev) => ({
            key: stateKey,
            data: prev.data,
            error: err instanceof Error ? err.message : "Unknown error",
          }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeAddress, stateKey]);

  const state = chainState.data;
  const loading = chainState.key !== stateKey;
  const error =
    actionError ?? (chainState.key === stateKey ? chainState.error : null);

  function triggerSync() {
    setActionError(null);
    setRefreshTick((n) => n + 1);
  }

  async function handleCreateAgent(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setActionError(null);
    setCreateStep(
      "Generating Testnet wallet, funding via Friendbot & registering on Soroban..."
    );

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
      notifyStorageListeners();
      setLogs([]);
      setRefreshTick((n) => n + 1);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to create agent"
      );
    } finally {
      setCreating(false);
      setCreateStep("");
    }
  }

  async function handleCallService(service: SandboxService) {
    if (!storedAgent) return;
    setRunningServiceId(service.id);
    setActionError(null);

    try {
      setRunPhase(
        `Calling endpoint → expecting HTTP 402 invoice (${service.priceXlm} XLM)...`
      );
      const probeRes = await fetch("/api/sandbox/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: "probe", serviceId: service.id }),
      });
      const probeStatus = probeRes.status;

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
        throw new Error(
          settleJson.error || "Failed to execute Soroban payment"
        );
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

      setRefreshTick((n) => n + 1);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Execution error");
    } finally {
      setRunningServiceId(null);
      setRunPhase("");
    }
  }

  function handleResetActiveAgent() {
    localStorage.removeItem(STORAGE_KEY);
    notifyStorageListeners();
    setLogs([]);
    setRefreshTick((n) => n + 1);
  }

  function handleToggleSort(key: AgentSortKey) {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "name" ? "asc" : "desc");
    }
  }

  const sortedAgents = useMemo(() => {
    const list = state?.agents ?? [];
    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortKey === "name") {
        cmp = a.name.localeCompare(b.name);
      } else if (sortKey === "usage") {
        const ua = a.spentTodayXlm / Math.max(a.dailyLimitXlm, 0.0001);
        const ub = b.spentTodayXlm / Math.max(b.dailyLimitXlm, 0.0001);
        cmp = ua - ub;
      } else if (sortKey === "maxPerTx") {
        cmp = a.maxPerTxXlm - b.maxPerTxXlm;
      } else if (sortKey === "totalSpent") {
        cmp = a.totalSpentXlm - b.totalSpentXlm;
      } else {
        cmp = a.txCount - b.txCount;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [state?.agents, sortKey, sortDir]);

  const activeRecord = state?.activeAgent ?? null;
  const spentPct = activeRecord
    ? Math.min(
        100,
        Math.round(
          (activeRecord.spentTodayXlm /
            Math.max(activeRecord.dailyLimitXlm, 0.0001)) *
            100
        )
      )
    : 0;
  const remainingToday = activeRecord
    ? Math.max(
        0,
        Number((activeRecord.dailyLimitXlm - activeRecord.spentTodayXlm).toFixed(4))
      )
    : 0;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="panel-card relative overflow-hidden rounded-2xl p-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-emerald-500/10 blur-3xl"
        />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-500/25 dark:text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Live Soroban Testnet Contract
              </span>
              <span className="text-xs text-slate-500">
                Zero wallet setup needed
              </span>
            </div>
            <h2 className="mt-2.5 text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
              Guarded Agent Payment Sandbox
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Spawn an autonomous Testnet agent wallet, register its
              per-transaction and 24-hour spending caps on-chain, and fire real
              HTTP 402 requests. Compliant payments settle through the contract;
              overspending attempts are blocked on-chain with a verifiable
              explorer event.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {state?.contractExplorerUrl && (
              <a
                href={state.contractExplorerUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-sky-500/50 hover:text-slate-950 dark:border-slate-700/80 dark:bg-slate-950/90 dark:text-slate-200 dark:hover:text-white"
              >
                <span className="font-mono text-slate-500 dark:text-slate-400">
                  {shortAddr(state.contractId)}
                </span>
                <span>Explorer</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={triggerSync}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/90 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  loading ? "animate-spin text-sky-500 dark:text-sky-400" : ""
                }`}
              />
              Sync Chain
            </button>
          </div>
        </div>

        {/* 3-Step Flow Indicator */}
        <div className="relative mt-4 grid grid-cols-1 gap-2 border-t border-slate-200/80 pt-4 sm:grid-cols-3 dark:border-slate-800/70">
          {[
            {
              step: "01",
              title: "Fund & Set Caps",
              desc: "Friendbot wallet + Soroban policy",
            },
            {
              step: "02",
              title: "HTTP 402 Probe",
              desc: "Real invoice handshake from API",
            },
            {
              step: "03",
              title: "On-Chain Guard",
              desc: "Settle or revert with audit trail",
            },
          ].map((item) => (
            <div
              key={item.step}
              className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/90 px-3 py-2 dark:border-slate-800/70 dark:bg-slate-950/50"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-sky-500/15 font-mono text-[10px] font-semibold text-sky-700 ring-1 ring-sky-500/25 dark:text-sky-300">
                {item.step}
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                  {item.title}
                </p>
                <p className="truncate text-[10px] text-slate-500">
                  {item.desc}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* 4 Live On-Chain Global KPIs */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="panel-card panel-card-interactive rounded-2xl p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>Registered Agents</span>
            <span className="rounded-lg bg-violet-500/10 p-1.5 ring-1 ring-violet-500/20">
              <Bot className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
            </span>
          </div>
          <p className="mt-2.5 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
            {state?.stats.totalAgents ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Stored in Soroban state
          </p>
        </div>

        <div className="panel-card panel-card-interactive rounded-2xl p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>Settled Payments</span>
            <span className="rounded-lg bg-emerald-500/10 p-1.5 ring-1 ring-emerald-500/20">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            </span>
          </div>
          <p className="mt-2.5 text-2xl font-semibold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-300">
            {state?.stats.totalPayments ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Passed spending policy
          </p>
        </div>

        <div className="panel-card panel-card-interactive rounded-2xl p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>Blocked Overspends</span>
            <span className="rounded-lg bg-rose-500/10 p-1.5 ring-1 ring-rose-500/20">
              <ShieldAlert className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
            </span>
          </div>
          <p className="mt-2.5 text-2xl font-semibold tracking-tight tabular-nums text-rose-600 dark:text-rose-300">
            {state?.stats.totalBlocked ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Prevented on-chain</p>
        </div>

        <div className="panel-card panel-card-interactive rounded-2xl p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>Protected Volume</span>
            <span className="rounded-lg bg-sky-500/10 p-1.5 ring-1 ring-sky-500/20">
              <Wallet className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            </span>
          </div>
          <p className="mt-2.5 flex items-baseline gap-1.5 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
            <span>{state?.stats.totalVolumeXlm ?? 0}</span>
            <span className="text-[11px] font-medium text-sky-600 dark:text-sky-300/90">
              XLM
            </span>
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Settled via native SAC
          </p>
        </div>
      </div>

      {/* Main Split: Agent Builder/Card + x402 Test Bench */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Create or Active Agent */}
        <div className="space-y-4 lg:col-span-5">
          {!storedAgent || !activeRecord ? (
            <form
              onSubmit={handleCreateAgent}
              className="panel-card rounded-2xl p-5 space-y-4"
            >
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <Sparkles className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  1. Deploy a Guarded Testnet Agent
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Auto-funds a fresh Testnet wallet with Friendbot and registers
                  your spending caps on Soroban.
                </p>
              </div>

              {/* Quick Policy Presets */}
              <div className="grid grid-cols-3 gap-2">
                {POLICY_PRESETS.map((preset) => {
                  const selected =
                    dailyLimit === preset.daily && maxPerTx === preset.perTx;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setDailyLimit(preset.daily);
                        setMaxPerTx(preset.perTx);
                      }}
                      className={`rounded-xl border px-2.5 py-2 text-left transition ${
                        selected
                          ? "border-sky-500/50 bg-sky-500/10 text-slate-900 ring-1 ring-sky-500/25 dark:text-white"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-300 dark:hover:border-slate-700"
                      }`}
                    >
                      <p className="text-[11px] font-semibold leading-tight">
                        {preset.label}
                      </p>
                      <p className="mt-1 font-mono text-[10px] text-sky-700 dark:text-sky-300/90">
                        {preset.daily}d / {preset.perTx}tx
                      </p>
                      <p className="mt-0.5 text-[9px] text-slate-500">
                        {preset.hint}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Agent Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={32}
                    value={agentName}
                    onChange={(e) => setAgentName(e.target.value)}
                    placeholder="e.g. Arbitrage Scout"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 transition focus:border-sky-500/70 focus:outline-none dark:border-slate-800 dark:bg-slate-950/90 dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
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
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 tabular-nums transition focus:border-sky-500/70 focus:outline-none dark:border-slate-800 dark:bg-slate-950/90 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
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
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 tabular-nums transition focus:border-sky-500/70 focus:outline-none dark:border-slate-800 dark:bg-slate-950/90 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={creating}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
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
                <p className="rounded-lg border border-sky-500/20 bg-sky-500/5 px-3 py-2 text-[11px] text-sky-700 dark:text-sky-300">
                  {createStep}
                </p>
              )}
            </form>
          ) : (
            <div className="rounded-2xl border border-emerald-500/35 bg-gradient-to-b from-emerald-500/[0.08] to-white p-5 shadow-lg space-y-4 dark:border-emerald-500/30 dark:from-emerald-500/[0.06] dark:to-[#0b1120]">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-500/25 dark:text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
                    Active On-Chain Agent
                  </span>
                  <h3 className="mt-2 text-base font-semibold text-slate-900 dark:text-white">
                    {activeRecord.name}
                  </h3>
                  <div className="mt-1 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onInspectAddress(activeRecord.address, "testnet")
                      }
                      className="font-mono text-xs text-sky-600 hover:underline dark:text-sky-400"
                      title="Inspect this agent in Address Inspector"
                    >
                      {shortAddr(activeRecord.address)}
                    </button>
                    <CopyButton
                      value={activeRecord.address}
                      title="Copy agent address"
                      iconClassName="h-3 w-3"
                    />
                    <a
                      href={`${EXPLORER_ACCOUNT_URLS.testnet}${activeRecord.address}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 text-[11px] text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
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
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700/80 dark:bg-slate-950/90 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  New Agent
                </button>
              </div>

              {/* Daily Budget Bar */}
              <div className="rounded-xl border border-slate-200 bg-white/80 p-3.5 space-y-2.5 dark:border-slate-800/80 dark:bg-slate-950/70">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">
                    24h Budget Used
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                    {activeRecord.spentTodayXlm} / {activeRecord.dailyLimitXlm}{" "}
                    XLM{" "}
                    <span className="text-slate-500 dark:text-slate-400">
                      ({spentPct}%)
                    </span>
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800/90">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      spentPct >= 90
                        ? "bg-gradient-to-r from-rose-500 to-rose-400"
                        : spentPct >= 60
                          ? "bg-gradient-to-r from-amber-500 to-amber-300"
                          : "bg-gradient-to-r from-emerald-500 to-teal-400"
                    }`}
                    style={{ width: `${spentPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  <span>Max / Tx: {activeRecord.maxPerTxXlm} XLM</span>
                  <span>Remaining: {remainingToday} XLM</span>
                </div>
              </div>

              {/* Agent Metrics */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-slate-200 bg-white/80 p-3 dark:border-slate-800/80 dark:bg-slate-950/60">
                  <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    Balance
                  </p>
                  <p className="mt-1 font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                    {state?.activeBalanceXlm?.toLocaleString("en-US", {
                      maximumFractionDigits: 2,
                    }) ?? "—"}{" "}
                    XLM
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white/80 p-3 dark:border-slate-800/80 dark:bg-slate-950/60">
                  <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    Paid Txs
                  </p>
                  <p className="mt-1 text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-300">
                    {activeRecord.txCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white/80 p-3 dark:border-slate-800/80 dark:bg-slate-950/60">
                  <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    Blocked Txs
                  </p>
                  <p className="mt-1 text-xs font-semibold tabular-nums text-rose-600 dark:text-rose-300">
                    {activeRecord.blockedCount}
                  </p>
                </div>
              </div>

              <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] leading-relaxed text-slate-600 dark:border-slate-800/70 dark:bg-slate-950/50 dark:text-slate-400">
                Tip: Test both guardrails — call an API priced above{" "}
                <span className="font-mono text-slate-900 dark:text-slate-200">
                  {activeRecord.maxPerTxXlm} XLM
                </span>{" "}
                for a per-tx block, or spend past{" "}
                <span className="font-mono text-slate-900 dark:text-slate-200">
                  {remainingToday} XLM
                </span>{" "}
                remaining for a 24h budget block.
              </p>
            </div>
          )}
        </div>

        {/* Right: x402 Service Endpoints */}
        <div className="space-y-4 lg:col-span-7">
          <div className="panel-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <Activity className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  2. Fire Real x402 Requests Through Soroban Guard
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Each call runs a live HTTP 402 invoice handshake, then submits{" "}
                  <code className="text-sky-600 dark:text-sky-300">
                    pay_service()
                  </code>{" "}
                  to Testnet.
                </p>
              </div>
              {(!storedAgent || !activeRecord) && (
                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/20">
                  Create an agent first
                </span>
              )}
            </div>

            <div className="space-y-2.5">
              {(state?.services || []).map((svc) => {
                const isRunning = runningServiceId === svc.id;
                const willExceedPerTx =
                  activeRecord && svc.priceXlm > activeRecord.maxPerTxXlm;
                const willExceedDaily =
                  activeRecord &&
                  !willExceedPerTx &&
                  activeRecord.spentTodayXlm + svc.priceXlm >
                    activeRecord.dailyLimitXlm;

                return (
                  <div
                    key={svc.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-slate-50/90 p-4 transition dark:bg-slate-950/60 ${
                      willExceedPerTx
                        ? "border-rose-500/30 hover:border-rose-500/50 dark:border-rose-500/25 dark:hover:border-rose-500/45"
                        : willExceedDaily
                          ? "border-amber-500/30 hover:border-amber-500/50 dark:border-amber-500/25 dark:hover:border-amber-500/45"
                          : "border-slate-200 hover:border-slate-300 dark:border-slate-800/90 dark:hover:border-slate-700"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white">
                          {svc.name}
                        </span>
                        <span className="rounded-md bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800/90 dark:text-slate-300">
                          {svc.tag}
                        </span>
                        <span className="font-mono text-xs font-semibold tabular-nums text-sky-700 dark:text-sky-300">
                          {svc.priceXlm} XLM
                        </span>
                        {willExceedPerTx && (
                          <span className="rounded-md bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-700 ring-1 ring-rose-500/25 dark:text-rose-300">
                            Will Block (Max/Tx)
                          </span>
                        )}
                        {willExceedDaily && (
                          <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-amber-500/25 dark:text-amber-300">
                            Will Block (24h Cap)
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {svc.description}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={
                        !storedAgent ||
                        !activeRecord ||
                        runningServiceId !== null
                      }
                      onClick={() => handleCallService(svc)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-35 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white"
                    >
                      {isRunning ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Settling...</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" />
                          <span>Call API</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>

            {runPhase && (
              <div className="flex items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2.5 text-xs text-sky-800 dark:text-sky-200">
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                <span>{runPhase}</span>
              </div>
            )}

            {/* Execution Trace Output */}
            <div className="space-y-3 border-t border-slate-200/80 pt-4 dark:border-slate-800/70">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <Terminal className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                <span>Live Execution Trace</span>
              </div>

              {logs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/40">
                  Trigger any endpoint above to inspect the live HTTP 402 probe
                  and Soroban contract response here.
                </div>
              ) : (
                logs.map((log) => (
                  <div
                    key={log.id}
                    className={`rounded-xl border p-3.5 text-xs space-y-2 ${
                      log.settled
                        ? "border-emerald-500/35 bg-emerald-500/[0.06]"
                        : "border-rose-500/35 bg-rose-500/[0.06]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {log.settled ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <ShieldAlert className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                        )}
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {log.serviceName} ({log.amountXlm} XLM)
                        </span>
                        <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] text-amber-800 dark:bg-slate-800 dark:text-amber-300">
                          HTTP {log.probeStatus}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            log.settled
                              ? "bg-emerald-500/20 text-emerald-800 dark:text-emerald-300"
                              : "bg-rose-500/20 text-rose-800 dark:text-rose-300"
                          }`}
                        >
                          {log.settled
                            ? "SETTLED ON-CHAIN"
                            : "BLOCKED BY GUARD"}
                        </span>
                      </div>

                      <a
                        href={log.explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-sky-600 hover:underline dark:text-sky-300"
                      >
                        <span>Explorer</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    {log.blockedReason && (
                      <p className="text-rose-700 dark:text-rose-200">
                        {log.blockedReason}
                      </p>
                    )}

                    {log.unlockedPayload && (
                      <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] text-emerald-200 dark:border-slate-800">
                        {JSON.stringify(log.unlockedPayload, null, 2)}
                      </pre>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Table: Sortable On-Chain Guarded Agents Registry */}
      <div className="panel-card overflow-hidden rounded-2xl">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800/80">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            On-Chain Guarded Agents Registry
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Live state read directly from{" "}
            <code className="text-sky-600 dark:text-sky-300">list_agents()</code>{" "}
            on Soroban Testnet — click headers to sort
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-slate-950/60 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3">
                  <button
                    type="button"
                    onClick={() => handleToggleSort("name")}
                    className="inline-flex items-center gap-1 uppercase tracking-wider transition hover:text-slate-900 dark:hover:text-white"
                  >
                    <span>Agent</span>
                    <SortIcon active={sortKey === "name"} dir={sortDir} />
                  </button>
                </th>
                <th className="px-5 py-3">Wallet</th>
                <th className="px-5 py-3">
                  <button
                    type="button"
                    onClick={() => handleToggleSort("usage")}
                    className="inline-flex items-center gap-1 uppercase tracking-wider transition hover:text-slate-900 dark:hover:text-white"
                  >
                    <span>24h Budget Usage</span>
                    <SortIcon active={sortKey === "usage"} dir={sortDir} />
                  </button>
                </th>
                <th className="px-5 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleToggleSort("maxPerTx")}
                    className="inline-flex items-center gap-1 uppercase tracking-wider transition hover:text-slate-900 dark:hover:text-white"
                  >
                    <span>Max / Tx</span>
                    <SortIcon active={sortKey === "maxPerTx"} dir={sortDir} />
                  </button>
                </th>
                <th className="px-5 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleToggleSort("totalSpent")}
                    className="inline-flex items-center gap-1 uppercase tracking-wider transition hover:text-slate-900 dark:hover:text-white"
                  >
                    <span>Total Spent</span>
                    <SortIcon active={sortKey === "totalSpent"} dir={sortDir} />
                  </button>
                </th>
                <th className="px-5 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleToggleSort("txCount")}
                    className="inline-flex items-center gap-1 uppercase tracking-wider transition hover:text-slate-900 dark:hover:text-white"
                  >
                    <span>Paid / Blocked</span>
                    <SortIcon active={sortKey === "txCount"} dir={sortDir} />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60">
              {sortedAgents.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-10 text-center text-slate-500"
                  >
                    No agents registered yet. Create the first guarded agent
                    above.
                  </td>
                </tr>
              ) : (
                sortedAgents.map((ag) => {
                  const isYou = storedAgent?.address === ag.address;
                  const pct = Math.min(
                    100,
                    Math.round(
                      (ag.spentTodayXlm / Math.max(ag.dailyLimitXlm, 0.0001)) *
                        100
                    )
                  );
                  return (
                    <tr
                      key={ag.address}
                      className={`group transition hover:bg-slate-100/70 dark:hover:bg-slate-800/35 ${
                        isYou ? "bg-emerald-500/[0.06]" : ""
                      }`}
                    >
                      <td className="whitespace-nowrap px-5 py-3 font-semibold text-slate-900 dark:text-white">
                        <span className="inline-flex items-center gap-2">
                          {ag.name}
                          {isYou && (
                            <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                              You
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onInspectAddress(ag.address, "testnet")
                            }
                            className="font-mono text-sky-600 hover:underline dark:text-sky-300"
                          >
                            {shortAddr(ag.address)}
                          </button>
                          <CopyButton
                            value={ag.address}
                            iconClassName="h-3 w-3"
                            className="opacity-0 group-hover:opacity-100 focus:opacity-100"
                          />
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                            <div
                              className={`h-full rounded-full ${
                                pct >= 90
                                  ? "bg-rose-500"
                                  : pct >= 60
                                    ? "bg-amber-400"
                                    : "bg-emerald-500 dark:bg-emerald-400"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {ag.spentTodayXlm} / {ag.dailyLimitXlm} XLM
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {ag.maxPerTxXlm} XLM
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                        {ag.totalSpentXlm} XLM
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right font-mono tabular-nums">
                        <span className="text-emerald-600 dark:text-emerald-300">
                          {ag.txCount}
                        </span>
                        <span className="mx-1 text-slate-400 dark:text-slate-600">
                          /
                        </span>
                        <span className="text-rose-600 dark:text-rose-300">
                          {ag.blockedCount}
                        </span>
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
