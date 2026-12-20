"use client";

import { useMemo, useState } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  Bot,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Filter,
  Scale,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import type { PaymentsAnalytics } from "@/lib/parser";
import type { StellarNetwork } from "@/lib/registry";
import {
  type BreakdownMode,
  buildEntityStats,
  buildHourlyActivity,
  buildPeriodComparison,
  buildSizeDistribution,
  buildTimeSeries,
  calcMean,
  calcMedian,
  filterPaymentsByRange,
  type Granularity,
  shortAddress,
  type TimeRangePreset,
} from "@/lib/analytics";

interface Props {
  data: PaymentsAnalytics | null;
  loading: boolean;
  error: string | null;
  includeSpam: boolean;
  onToggleSpam: (val: boolean) => void;
  onInspectAddress: (address: string, network: StellarNetwork) => void;
}

const FEED_PAGE_SIZE = 20;

const SERIES_COLORS = [
  "#38bdf8", // sky
  "#34d399", // emerald
  "#a78bfa", // violet
  "#fbbf24", // amber
  "#f472b6", // pink
  "#64748b", // slate (Others)
];

const BAR_CURSOR = { fill: "rgba(148, 163, 184, 0.08)" };
const LINE_CURSOR = { stroke: "#475569", strokeDasharray: "3 3" };

function formatTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function formatShortDate(ms: number) {
  return new Date(ms).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function formatAmount(num: number) {
  if (!Number.isFinite(num) || num === 0) return "0";
  if (num < 0.001) return num.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  if (num < 0.01) return num.toFixed(5).replace(/0+$/, "").replace(/\.$/, "");
  if (num < 1) return num.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
  return num.toLocaleString("en-US", { maximumFractionDigits: 4 });
}

function isRangeAvailable(preset: TimeRangePreset, spanDays: number): boolean {
  if (preset === "24h" || preset === "all" || preset === "custom") return true;
  if (preset === "7d") return spanDays >= 2;
  if (preset === "30d") return spanDays >= 8;
  if (preset === "60d") return spanDays >= 31;
  if (preset === "90d") return spanDays >= 61;
  return true;
}

function isGranularityAvailable(g: Granularity, spanDays: number): boolean {
  if (g === "hour" || g === "day") return true;
  if (g === "week") return spanDays >= 7;
  if (g === "month") return spanDays >= 28;
  return true;
}

function DarkTooltip({
  active,
  payload,
  label,
  unit,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
  label?: string;
  unit?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg border border-slate-700/90 bg-slate-900/95 px-3 py-2 text-xs shadow-2xl backdrop-blur">
      {label && <p className="mb-1.5 font-semibold text-slate-200">{label}</p>}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-300">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color || "#38bdf8" }}
              />
              {entry.name}
            </span>
            <span className="font-mono font-semibold text-white">
              {typeof entry.value === "number" ? formatAmount(entry.value) : entry.value}
              {unit ? ` ${unit}` : ""}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function PaymentsOverview({
  data,
  loading,
  error,
  includeSpam,
  onToggleSpam,
  onInspectAddress,
}: Props) {
  const [userRange, setUserRange] = useState<{
    network: StellarNetwork;
    value: TimeRangePreset;
  } | null>(null);
  const [userGranularity, setUserGranularity] = useState<{
    network: StellarNetwork;
    value: Granularity;
  } | null>(null);
  const [breakdownMode, setBreakdownMode] = useState<BreakdownMode>("service");
  const [assetFilter, setAssetFilter] = useState<string>("ALL");
  const [customStart, setCustomStart] = useState<string>("");
  const [customEnd, setCustomEnd] = useState<string>("");
  const [feedPage, setFeedPage] = useState<number>(1);

  const referenceNowMs = useMemo(() => {
    if (!data?.generatedAt) return 0;
    const ms = new Date(data.generatedAt).getTime();
    return Number.isFinite(ms) ? ms : 0;
  }, [data?.generatedAt]);

  const availableAssets = useMemo(() => {
    if (!data) return [];
    return data.summary.byAsset.map((a) => a.asset);
  }, [data]);

  const effectiveAsset = useMemo(() => {
    if (assetFilter !== "ALL" && availableAssets.includes(assetFilter)) {
      return assetFilter;
    }
    return "ALL";
  }, [assetFilter, availableAssets]);

  const unitLabel = useMemo(() => {
    if (effectiveAsset !== "ALL") return effectiveAsset;
    if (availableAssets.length === 1) return availableAssets[0];
    return "units";
  }, [effectiveAsset, availableAssets]);

  const allCleanPayments = useMemo(() => {
    if (!data) return [];
    return data.payments.filter((p) => !p.isSpam);
  }, [data]);

  // Calculate actual loaded time coverage from Horizon
  const dataSpan = useMemo(() => {
    if (allCleanPayments.length === 0) {
      return { spanDays: 0, label: "No data" };
    }
    let minMs = Infinity;
    let maxMs = -Infinity;
    for (const p of allCleanPayments) {
      const ms = new Date(p.timestamp).getTime();
      if (!Number.isFinite(ms)) continue;
      if (ms < minMs) minMs = ms;
      if (ms > maxMs) maxMs = ms;
    }
    if (!Number.isFinite(minMs) || !Number.isFinite(maxMs)) {
      return { spanDays: 0, label: "No data" };
    }
    const spanDays = Math.max(1, Math.ceil((maxMs - minMs) / (24 * 60 * 60 * 1000)) + 1);
    const startStr = formatShortDate(minMs);
    const endStr = formatShortDate(maxMs);
    const label = startStr === endStr ? startStr : `${startStr} - ${endStr} (${spanDays}d)`;
    return { spanDays, label };
  }, [allCleanPayments]);

  // Smart defaults: Hourly view when loaded history is short (e.g., Testnet bursts), Daily otherwise
  const range: TimeRangePreset = useMemo(() => {
    if (
      data &&
      userRange &&
      userRange.network === data.network &&
      isRangeAvailable(userRange.value, dataSpan.spanDays)
    ) {
      return userRange.value;
    }
    return "all";
  }, [data, userRange, dataSpan.spanDays]);

  const granularity: Granularity = useMemo(() => {
    const defaultG: Granularity =
      dataSpan.spanDays > 0 && dataSpan.spanDays <= 4 ? "hour" : "day";
    if (
      data &&
      userGranularity &&
      userGranularity.network === data.network &&
      isGranularityAvailable(userGranularity.value, dataSpan.spanDays)
    ) {
      return userGranularity.value;
    }
    return defaultG;
  }, [data, userGranularity, dataSpan.spanDays]);

  const filteredPayments = useMemo(() => {
    if (!data) return [];
    return filterPaymentsByRange(
      data.payments,
      range,
      customStart,
      customEnd,
      effectiveAsset,
      referenceNowMs
    );
  }, [data, range, customStart, customEnd, effectiveAsset, referenceNowMs]);

  const kpis = useMemo(() => {
    const amounts = filteredPayments.map((p) => p.amount);
    const totalVolume = amounts.reduce((acc, v) => acc + v, 0);
    const uniqueAgents = new Set(filteredPayments.map((p) => p.from));
    const uniqueRecipients = new Set(filteredPayments.map((p) => p.to));
    const smartAccounts = new Set(
      filteredPayments.filter((p) => p.fromType === "contract").map((p) => p.from)
    );

    const byAssetMap = new Map<string, number>();
    for (const p of filteredPayments) {
      byAssetMap.set(p.asset, (byAssetMap.get(p.asset) || 0) + p.amount);
    }

    return {
      txCount: filteredPayments.length,
      uniqueAgents: uniqueAgents.size,
      uniqueRecipients: uniqueRecipients.size,
      smartAccountCount: smartAccounts.size,
      totalVolume: Number(totalVolume.toFixed(6)),
      mean: calcMean(amounts),
      median: calcMedian(amounts),
      assetTotals: Array.from(byAssetMap.entries()).sort((a, b) => b[1] - a[1]),
    };
  }, [filteredPayments]);

  const entityStats = useMemo(
    () => buildEntityStats(filteredPayments, breakdownMode),
    [filteredPayments, breakdownMode]
  );

  const { rows: timeSeries, entityKeys } = useMemo(
    () => buildTimeSeries(filteredPayments, granularity, entityStats, breakdownMode),
    [filteredPayments, granularity, entityStats, breakdownMode]
  );

  const pieData = useMemo(() => {
    const top5 = entityStats.slice(0, 5).map((e) => ({
      name: e.label,
      shortName: e.shortLabel,
      address: e.inspectAddress,
      value: e.count,
      sharePct: e.sharePct,
    }));
    const rest = entityStats.slice(5);
    if (rest.length > 0) {
      const restCount = rest.reduce((acc, r) => acc + r.count, 0);
      const restPct = Number(
        ((restCount / Math.max(filteredPayments.length, 1)) * 100).toFixed(1)
      );
      top5.push({
        name: `Others (${rest.length})`,
        shortName: "Others",
        address: null,
        value: restCount,
        sharePct: restPct,
      });
    }
    return top5;
  }, [entityStats, filteredPayments.length]);

  const entityMeanMedianData = useMemo(
    () =>
      entityStats.slice(0, 6).map((e) => ({
        name: e.shortLabel,
        fullLabel: e.label,
        mean: e.mean,
        median: e.median,
        count: e.count,
      })),
    [entityStats]
  );

  const periodComparison = useMemo(() => {
    const allRows = buildPeriodComparison(allCleanPayments, effectiveAsset, referenceNowMs);
    return allRows.filter((row) =>
      isRangeAvailable(row.key as TimeRangePreset, dataSpan.spanDays)
    );
  }, [allCleanPayments, effectiveAsset, referenceNowMs, dataSpan.spanDays]);

  const sizeDist = useMemo(
    () => buildSizeDistribution(filteredPayments),
    [filteredPayments]
  );

  const hourlyActivity = useMemo(
    () => buildHourlyActivity(filteredPayments),
    [filteredPayments]
  );

  // Pagination for Live Payment Feed (20 rows per page)
  const feedRows = useMemo(() => {
    if (!data) return [];
    return includeSpam ? data.payments : filteredPayments;
  }, [data, includeSpam, filteredPayments]);

  const totalFeedPages = Math.max(1, Math.ceil(feedRows.length / FEED_PAGE_SIZE));
  const currentFeedPage = Math.min(feedPage, totalFeedPages);
  const feedStartIdx = (currentFeedPage - 1) * FEED_PAGE_SIZE;
  const paginatedFeedRows = useMemo(
    () => feedRows.slice(feedStartIdx, feedStartIdx + FEED_PAGE_SIZE),
    [feedRows, feedStartIdx]
  );

  const entityNoun = breakdownMode === "service" ? "Agent Service" : "Payer Wallet";
  const entityNounPlural = breakdownMode === "service" ? "Agent Services" : "Payer Wallets";

  if (error) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-200">
        Failed to load payments: {error}
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-xl border border-slate-800 bg-slate-900/60"
            />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-xl border border-slate-800 bg-slate-900/60" />
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* Global Analytics Controls Bar */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Timeframe Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1 text-xs font-medium text-slate-400">
              <Calendar className="h-3.5 w-3.5 text-sky-400" />
              Range:
            </span>
            {(
              [
                { id: "24h", label: "24H" },
                { id: "7d", label: "7D" },
                { id: "30d", label: "30D" },
                { id: "60d", label: "60D" },
                { id: "90d", label: "90D" },
                { id: "all", label: "All" },
                { id: "custom", label: "Custom" },
              ] as const
            ).map((preset) => {
              const enabled = isRangeAvailable(preset.id, dataSpan.spanDays);
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={!enabled}
                  title={
                    enabled
                      ? `Filter to ${preset.label}`
                      : `Live Horizon scan currently spans ${dataSpan.label} on ${data.network}`
                  }
                  onClick={() => {
                    setUserRange({ network: data.network, value: preset.id });
                    setFeedPage(1);
                    if (preset.id === "24h") {
                      setUserGranularity({ network: data.network, value: "hour" });
                    } else if (granularity === "hour" && dataSpan.spanDays > 4) {
                      setUserGranularity({ network: data.network, value: "day" });
                    }
                  }}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    range === preset.id
                      ? "bg-sky-500 text-slate-950"
                      : enabled
                        ? "bg-slate-800 text-slate-300 hover:bg-slate-700"
                        : "cursor-not-allowed bg-slate-900 text-slate-600"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Breakdown Mode + Granularity + Asset Filter */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setBreakdownMode("service")}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                  breakdownMode === "service"
                    ? "bg-violet-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                By Service
              </button>
              <button
                type="button"
                onClick={() => setBreakdownMode("payer")}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                  breakdownMode === "payer"
                    ? "bg-violet-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                By Wallet
              </button>
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
              {(
                [
                  { id: "hour", label: "Hourly" },
                  { id: "day", label: "Daily" },
                  { id: "week", label: "Weekly" },
                  { id: "month", label: "Monthly" },
                ] as const
              ).map((g) => {
                const enabled = isGranularityAvailable(g.id, dataSpan.spanDays);
                return (
                  <button
                    key={g.id}
                    type="button"
                    disabled={!enabled}
                    title={
                      enabled
                        ? `Group by ${g.label.toLowerCase()}`
                        : `Needs a wider history window (current scan: ${dataSpan.label})`
                    }
                    onClick={() =>
                      setUserGranularity({ network: data.network, value: g.id })
                    }
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                      granularity === g.id
                        ? "bg-slate-200 text-slate-950"
                        : enabled
                          ? "text-slate-400 hover:text-white"
                          : "cursor-not-allowed text-slate-600"
                    }`}
                  >
                    {g.label}
                  </button>
                );
              })}
            </div>

            {availableAssets.length > 1 && (
              <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setAssetFilter("ALL");
                    setFeedPage(1);
                  }}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                    effectiveAsset === "ALL"
                      ? "bg-emerald-500 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  All Assets
                </button>
                {availableAssets.map((asset) => (
                  <button
                    key={asset}
                    type="button"
                    onClick={() => {
                      setAssetFilter(asset);
                      setFeedPage(1);
                    }}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                      effectiveAsset === asset
                        ? "bg-emerald-500 text-slate-950"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {asset}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Live Scan Window Indicator */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5 text-[11px] text-slate-400">
          <span>
            Live Horizon window:{" "}
            <span className="font-medium text-slate-200">{dataSpan.label}</span>
            {" · "}
            <span className="font-mono text-slate-300">
              {data.summary.totalScannedTxs}
            </span>{" "}
            recent transactions scanned across {data.bySource.length} active{" "}
            {data.bySource.length === 1 ? "rail" : "rails"}
          </span>
          {data.network === "testnet" && dataSpan.spanDays <= 4 && (
            <span className="rounded bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-300">
              Auto-switched to Hourly view for Testnet burst clarity
            </span>
          )}
        </div>

        {/* Custom Date Range Pickers */}
        {range === "custom" && (
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-800 pt-3 text-xs">
            <label className="flex items-center gap-2 text-slate-400">
              <span>From:</span>
              <input
                type="date"
                value={customStart}
                onChange={(e) => {
                  setCustomStart(e.target.value);
                  setFeedPage(1);
                }}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-white focus:border-sky-500 focus:outline-none"
              />
            </label>
            <label className="flex items-center gap-2 text-slate-400">
              <span>To:</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => {
                  setCustomEnd(e.target.value);
                  setFeedPage(1);
                }}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-white focus:border-sky-500 focus:outline-none"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                setCustomStart("");
                setCustomEnd("");
                setFeedPage(1);
              }}
              className="text-sky-400 hover:underline"
            >
              Clear dates
            </button>
          </div>
        )}
      </div>

      {/* 6 KPI Number Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>Total Transactions</span>
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">{kpis.txCount}</p>
          <p className="mt-1 text-[11px] text-slate-500">
            {data.summary.spamFilteredCount} spam filtered
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>Tracked Agents</span>
            <Users className="h-3.5 w-3.5 text-violet-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">{kpis.uniqueAgents}</p>
          <p className="mt-1 text-[11px] text-slate-500">
            {kpis.smartAccountCount} Smart Accounts
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>Volume Transferred</span>
            <Wallet className="h-3.5 w-3.5 text-sky-400" />
          </div>
          <p className="mt-2 flex items-baseline gap-1.5 text-2xl font-bold text-white">
            <span>
              {kpis.assetTotals.length > 0
                ? formatAmount(kpis.assetTotals[0][1])
                : "0"}
            </span>
            <span className="text-xs font-medium text-slate-400">
              {kpis.assetTotals.length > 0 ? kpis.assetTotals[0][0] : unitLabel}
            </span>
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {kpis.assetTotals.length > 1
              ? `+ ${formatAmount(kpis.assetTotals[1][1])} ${kpis.assetTotals[1][0]}`
              : `${kpis.uniqueRecipients} recipient rails`}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>Mean Tx Size</span>
            <TrendingUp className="h-3.5 w-3.5 text-amber-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {formatAmount(kpis.mean)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Avg {unitLabel} / tx</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>Median Tx Size</span>
            <Scale className="h-3.5 w-3.5 text-pink-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {formatAmount(kpis.median)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Midpoint {unitLabel} / tx</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>Active Rails</span>
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {data.bySource.length}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {data.cached ? "Cached (2m)" : "Live Horizon"}
          </p>
        </div>
      </div>

      {/* Row 1: Transaction Activity + Volume (Period Bars + Cumulative Area on Right Axis) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Transactions Over Time
              </h2>
              <p className="text-xs text-slate-400">
                Grouped by {granularity} ({filteredPayments.length} txs)
              </p>
            </div>
          </div>

          {timeSeries.length === 0 ? (
            <div className="flex h-60 items-center justify-center text-xs text-slate-500">
              No transactions in this range.
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={timeSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip cursor={BAR_CURSOR} content={<DarkTooltip />} />
                  <Bar
                    dataKey="count"
                    name="Transactions"
                    fill="#38bdf8"
                    radius={[5, 5, 0, 0]}
                    maxBarSize={38}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Volume Transferred &amp; Cumulative Growth
              </h2>
              <p className="text-xs text-slate-400">
                {granularity} volume (left) with cumulative {unitLabel} behind (right axis)
              </p>
            </div>
          </div>

          {timeSeries.length === 0 ? (
            <div className="flex h-60 items-center justify-center text-xs text-slate-500">
              No volume in this range.
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={timeSeries}>
                  <defs>
                    <linearGradient id="cumVolGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="left"
                    tick={{ fill: "#34d399", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fill: "#38bdf8", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={48}
                  />
                  <Tooltip
                    cursor={BAR_CURSOR}
                    content={<DarkTooltip unit={unitLabel} />}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Area
                    yAxisId="right"
                    type="monotone"
                    dataKey="cumulativeVolume"
                    name="Cumulative"
                    stroke="#38bdf8"
                    strokeWidth={2}
                    fill="url(#cumVolGrad)"
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="volume"
                    name="Period Volume"
                    fill="#34d399"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Stacked Transactions by Named Service/Wallet + Mean vs Median Over Time */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-white">
              Transactions Over Time by {entityNoun}
            </h2>
            <p className="text-xs text-slate-400">
              Stacked by {breakdownMode === "service" ? "named agent service rail" : "top 5 payer wallets"} per {granularity}
            </p>
          </div>

          {timeSeries.length === 0 ? (
            <div className="flex h-64 items-center justify-center text-xs text-slate-500">
              No breakdown available.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={timeSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip cursor={BAR_CURSOR} content={<DarkTooltip />} />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  {entityKeys.map((ek, idx) => (
                    <Bar
                      key={ek.key}
                      dataKey={ek.key}
                      name={ek.label}
                      stackId="entities"
                      fill={SERIES_COLORS[idx % SERIES_COLORS.length]}
                      maxBarSize={38}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-white">
              Mean vs. Median Payment Size Over Time
            </h2>
            <p className="text-xs text-slate-400">
              Tracks average vs. typical ticket size ({unitLabel}) to spot outlier spikes
            </p>
          </div>

          {timeSeries.length === 0 ? (
            <div className="flex h-64 items-center justify-center text-xs text-slate-500">
              No data for mean/median series.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={timeSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={LINE_CURSOR}
                    content={<DarkTooltip unit={unitLabel} />}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Line
                    type="monotone"
                    dataKey="mean"
                    name="Mean"
                    stroke="#fbbf24"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="median"
                    name="Median"
                    stroke="#f472b6"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Row 3: Share Pie Chart + Mean vs Median per Service/Wallet */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-white">
              Transaction Share by {entityNoun}
            </h2>
            <p className="text-xs text-slate-400">
              Distribution of tracked payments across {entityNounPlural.toLowerCase()}
            </p>
          </div>

          {pieData.length === 0 ? (
            <div className="flex h-64 items-center justify-center text-xs text-slate-500">
              No data to display.
            </div>
          ) : (
            <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="shortName"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={82}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {pieData.map((_, idx) => (
                        <Cell
                          key={idx}
                          fill={SERIES_COLORS[idx % SERIES_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip content={<DarkTooltip unit="txs" />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-2 text-xs">
                {pieData.map((entry, idx) => (
                  <div
                    key={entry.name}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor: SERIES_COLORS[idx % SERIES_COLORS.length],
                        }}
                      />
                      {entry.address ? (
                        <button
                          type="button"
                          onClick={() => onInspectAddress(entry.address!, data.network)}
                          className="truncate text-left font-medium text-sky-300 hover:underline"
                          title={entry.address}
                        >
                          {entry.name}
                        </button>
                      ) : (
                        <span className="truncate text-slate-300">{entry.name}</span>
                      )}
                    </div>
                    <span className="shrink-0 font-medium text-white">
                      {entry.value}{" "}
                      <span className="text-slate-400">({entry.sharePct}%)</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-white">
              Mean vs. Median Volume per Tx by {entityNoun}
            </h2>
            <p className="text-xs text-slate-400">
              Compares average and median spend per call across {entityNounPlural.toLowerCase()} ({unitLabel})
            </p>
          </div>

          {entityMeanMedianData.length === 0 ? (
            <div className="flex h-64 items-center justify-center text-xs text-slate-500">
              No statistics available.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={entityMeanMedianData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis
                    dataKey="name"
                    interval={0}
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={BAR_CURSOR}
                    content={<DarkTooltip unit={unitLabel} />}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Bar
                    dataKey="mean"
                    name="Mean / Tx"
                    fill="#fbbf24"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="median"
                    name="Median / Tx"
                    fill="#a78bfa"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Row 4: Payment Size Distribution + Hourly UTC Rhythm */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-white">
              Payment Size Distribution
            </h2>
            <p className="text-xs text-slate-400">
              Breakdown of micropayment ticket sizes ({unitLabel})
            </p>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sizeDist}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#94a3b8", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "#94a3b8", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                />
                <Tooltip cursor={BAR_CURSOR} content={<DarkTooltip unit="txs" />} />
                <Bar
                  dataKey="count"
                  name="Payments"
                  fill="#a78bfa"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={44}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Hourly Bot Activity Rhythm (UTC)
              </h2>
              <p className="text-xs text-slate-400">
                Reveals scheduled cron bursts vs. continuous agent traffic
              </p>
            </div>
            <Clock className="h-4 w-4 text-sky-400" />
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hourlyActivity}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis
                  dataKey="hour"
                  interval={2}
                  tick={{ fill: "#94a3b8", fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "#94a3b8", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                />
                <Tooltip cursor={BAR_CURSOR} content={<DarkTooltip unit="txs" />} />
                <Bar
                  dataKey="count"
                  name="Payments"
                  fill="#34d399"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={20}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Timeframe Comparison Table */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70">
        <div className="border-b border-slate-800 px-5 py-4">
          <h2 className="text-sm font-semibold text-white">
            Timeframe Comparison Matrix
          </h2>
          <p className="text-xs text-slate-400">
            Side-by-side comparison of transactions, active agents, and transferred volume across rolling windows
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950/40 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-5 py-3">Window</th>
                <th className="px-5 py-3">Transactions</th>
                <th className="px-5 py-3">Active Agents</th>
                <th className="px-5 py-3">Recipients</th>
                <th className="px-5 py-3">Volume ({unitLabel})</th>
                <th className="px-5 py-3">Mean / Tx</th>
                <th className="px-5 py-3">Median / Tx</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {periodComparison.map((row) => (
                <tr
                  key={row.key}
                  onClick={() => {
                    setUserRange({
                      network: data.network,
                      value: row.key as TimeRangePreset,
                    });
                    setFeedPage(1);
                  }}
                  className={`cursor-pointer transition hover:bg-slate-800/40 ${
                    range === row.key ? "bg-sky-500/10" : ""
                  }`}
                >
                  <td className="whitespace-nowrap px-5 py-3 font-medium text-white">
                    {row.label}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 font-semibold text-sky-300">
                    {row.txCount}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-slate-200">
                    {row.uniqueAgents}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-slate-400">
                    {row.uniqueRecipients}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 font-semibold text-emerald-300">
                    {formatAmount(row.volume)}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 font-mono text-slate-300">
                    {formatAmount(row.mean)}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 font-mono text-slate-300">
                    {formatAmount(row.median)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Feed Table with Pagination (20 per page) */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Live Payment Feed
            </h2>
            <p className="text-xs text-slate-400">
              Click any address to inspect balances and history
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              onToggleSpam(!includeSpam);
              setFeedPage(1);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              includeSpam
                ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                : "border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-800"
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            {includeSpam
              ? `Showing Spam (${data.summary.spamFilteredCount})`
              : `Dust Spam Hidden (${data.summary.spamFilteredCount})`}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950/40 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-5 py-3">Time</th>
                <th className="px-5 py-3">Payer (Agent)</th>
                <th className="px-5 py-3">Recipient</th>
                <th className="px-5 py-3">Amount</th>
                <th className="px-5 py-3">Rail</th>
                <th className="px-5 py-3 text-right">Tx</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {paginatedFeedRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                    No transactions match the current filter.
                  </td>
                </tr>
              ) : (
                paginatedFeedRows.map((p) => (
                  <tr
                    key={p.id}
                    className={`transition hover:bg-slate-800/40 ${
                      p.isSpam ? "opacity-55" : ""
                    }`}
                  >
                    <td className="whitespace-nowrap px-5 py-3 text-slate-300">
                      {formatTime(p.timestamp)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspectAddress(p.from, p.network)}
                          className="font-mono text-sky-300 hover:underline"
                          title={p.from}
                        >
                          {shortAddress(p.from)}
                        </button>
                        {p.fromType === "contract" && (
                          <span
                            title="Smart Account / Contract Payer"
                            className="inline-flex items-center gap-0.5 rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-medium text-violet-300"
                          >
                            <Bot className="h-3 w-3" />
                            Smart
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <button
                        type="button"
                        onClick={() => onInspectAddress(p.to, p.network)}
                        className="text-left hover:underline"
                        title={p.to}
                      >
                        {p.toLabel ? (
                          <span className="font-medium text-emerald-300">
                            {p.toLabel}
                          </span>
                        ) : (
                          <span className="font-mono text-slate-300">
                            {shortAddress(p.to)}
                          </span>
                        )}
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 font-semibold text-white">
                      {formatAmount(p.amount)}{" "}
                      <span className="font-normal text-slate-400">{p.asset}</span>
                      {p.isSpam && (
                        <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                          dust
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-slate-400">
                      {p.sourceLabel}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right">
                      <a
                        href={p.explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-slate-400 hover:text-white"
                      >
                        <span>{p.txHash.slice(0, 6)}</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {feedRows.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 px-5 py-3 text-xs text-slate-400">
            <span>
              Showing{" "}
              <span className="font-medium text-slate-200">{feedStartIdx + 1}</span>
              {" - "}
              <span className="font-medium text-slate-200">
                {Math.min(feedStartIdx + FEED_PAGE_SIZE, feedRows.length)}
              </span>{" "}
              of <span className="font-medium text-slate-200">{feedRows.length}</span>{" "}
              transactions
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentFeedPage <= 1}
                onClick={() => setFeedPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>

              <span className="px-2 text-slate-300">
                Page <span className="font-semibold text-white">{currentFeedPage}</span> of{" "}
                {totalFeedPages}
              </span>

              <button
                type="button"
                disabled={currentFeedPage >= totalFeedPages}
                onClick={() => setFeedPage((p) => Math.min(totalFeedPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
