"use client";

import { useMemo, useRef, useState } from "react";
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
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bot,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Filter,
  Scale,
  Search,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
  X,
} from "lucide-react";
import type { PaymentsAnalytics } from "@/lib/parser";
import type { StellarNetwork } from "@/lib/registry";
import type { ThemeMode } from "@/lib/theme";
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
import CopyButton from "./CopyButton";

interface Props {
  data: PaymentsAnalytics | null;
  loading: boolean;
  error: string | null;
  includeSpam: boolean;
  onToggleSpam: (val: boolean) => void;
  onInspectAddress: (address: string, network: StellarNetwork) => void;
  urlRange?: TimeRangePreset | null;
  onRangeChange?: (range: TimeRangePreset) => void;
  theme: ThemeMode;
}

type FeedSortKey = "time" | "amount" | "rail";
type SortDir = "asc" | "desc";

const FEED_PAGE_SIZE = 20;

const SERIES_COLORS_DARK = [
  "#38bdf8", // sky
  "#34d399", // emerald
  "#a78bfa", // violet
  "#fbbf24", // amber
  "#f472b6", // pink
  "#64748b", // slate (Others)
];

const SERIES_COLORS_LIGHT = [
  "#0284c7", // sky-600
  "#059669", // emerald-600
  "#7c3aed", // violet-600
  "#d97706", // amber-600
  "#db2777", // pink-600
  "#64748b", // slate-500 (Others)
];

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

function ChartTooltip({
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
    <div className="rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2.5 text-xs shadow-xl backdrop-blur-md dark:border-slate-700/80 dark:bg-[#0b1120]/95 dark:shadow-black/60">
      {label && (
        <p className="mb-1.5 border-b border-slate-200 pb-1 text-[11px] font-semibold text-slate-800 dark:border-slate-800/80 dark:text-slate-200">
          {label}
        </p>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-5">
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span
                className="h-2 w-2 rounded-full ring-1 ring-black/10 dark:ring-white/10"
                style={{ backgroundColor: entry.color || "#38bdf8" }}
              />
              {entry.name}
            </span>
            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
              {typeof entry.value === "number"
                ? formatAmount(entry.value)
                : entry.value}
              {unit ? ` ${unit}` : ""}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SortIcon({
  active,
  dir,
}: {
  active: boolean;
  dir: SortDir;
}) {
  if (!active) return <ArrowUpDown className="h-3 w-3 opacity-45" />;
  return dir === "asc" ? (
    <ArrowUp className="h-3 w-3 text-sky-600 dark:text-sky-400" />
  ) : (
    <ArrowDown className="h-3 w-3 text-sky-600 dark:text-sky-400" />
  );
}

export default function PaymentsOverview({
  data,
  loading,
  error,
  includeSpam,
  onToggleSpam,
  onInspectAddress,
  urlRange,
  onRangeChange,
  theme,
}: Props) {
  const isDark = theme === "dark";
  const seriesColors = isDark ? SERIES_COLORS_DARK : SERIES_COLORS_LIGHT;
  const gridStroke = isDark ? "#1e293b" : "#e2e8f0";
  const tickColor = isDark ? "#94a3b8" : "#64748b";
  const volAxisColor = isDark ? "#34d399" : "#059669";
  const cumAxisColor = isDark ? "#38bdf8" : "#0284c7";
  const barCursor = {
    fill: isDark ? "rgba(148, 163, 184, 0.08)" : "rgba(15, 23, 42, 0.04)",
  };
  const lineCursor = {
    stroke: isDark ? "#475569" : "#94a3b8",
    strokeDasharray: "3 3",
  };
  const legendStyle = {
    fontSize: "11px",
    color: isDark ? "#cbd5e1" : "#475569",
  };

  const feedRef = useRef<HTMLDivElement>(null);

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
  const [feedSearch, setFeedSearch] = useState<string>("");
  const [feedPage, setFeedPage] = useState<number>(1);

  // Interactive cross-filter (click chart slice/bar/legend)
  const [entityFilter, setEntityFilter] = useState<{
    mode: BreakdownMode;
    id: string;
    label: string;
  } | null>(null);

  // Table sorting
  const [sortKey, setSortKey] = useState<FeedSortKey>("time");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const generatedAt = data ? data.generatedAt : null;
  const referenceNowMs = useMemo(() => {
    if (!generatedAt) return 0;
    const ms = new Date(generatedAt).getTime();
    return Number.isFinite(ms) ? ms : 0;
  }, [generatedAt]);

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
    const spanDays = Math.max(
      1,
      Math.ceil((maxMs - minMs) / (24 * 60 * 60 * 1000)) + 1
    );
    const startStr = formatShortDate(minMs);
    const endStr = formatShortDate(maxMs);
    const label =
      startStr === endStr ? startStr : `${startStr} - ${endStr} (${spanDays}d)`;
    return { spanDays, label };
  }, [allCleanPayments]);

  const range: TimeRangePreset = useMemo(() => {
    if (
      data &&
      userRange &&
      userRange.network === data.network &&
      isRangeAvailable(userRange.value, dataSpan.spanDays)
    ) {
      return userRange.value;
    }
    if (urlRange && isRangeAvailable(urlRange, dataSpan.spanDays)) {
      return urlRange;
    }
    return "all";
  }, [data, userRange, urlRange, dataSpan.spanDays]);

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
      filteredPayments
        .filter((p) => p.fromType === "contract")
        .map((p) => p.from)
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
    () =>
      buildTimeSeries(filteredPayments, granularity, entityStats, breakdownMode),
    [filteredPayments, granularity, entityStats, breakdownMode]
  );

  const pieData = useMemo(() => {
    const top5 = entityStats.slice(0, 5).map((e) => ({
      entityId: e.id as string | null,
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
        entityId: null,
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
        entityId: e.id,
        name: e.shortLabel,
        fullLabel: e.label,
        mean: e.mean,
        median: e.median,
        count: e.count,
      })),
    [entityStats]
  );

  const periodComparison = useMemo(() => {
    const allRows = buildPeriodComparison(
      allCleanPayments,
      effectiveAsset,
      referenceNowMs
    );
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

  const activeEntityFilter =
    entityFilter && entityFilter.mode === breakdownMode ? entityFilter : null;

  // Pagination + cross-filter + search + sort for Live Payment Feed
  const feedRows = useMemo(() => {
    if (!data) return [];
    let rows = includeSpam ? data.payments : filteredPayments;

    if (activeEntityFilter) {
      rows = rows.filter((p) =>
        activeEntityFilter.mode === "service"
          ? p.sourceLabel === activeEntityFilter.id
          : p.from === activeEntityFilter.id
      );
    }

    const q = feedSearch.trim().toLowerCase();
    if (q) {
      rows = rows.filter(
        (p) =>
          p.from.toLowerCase().includes(q) ||
          p.to.toLowerCase().includes(q) ||
          (p.toLabel && p.toLabel.toLowerCase().includes(q)) ||
          p.sourceLabel.toLowerCase().includes(q) ||
          p.asset.toLowerCase().includes(q) ||
          p.txHash.toLowerCase().includes(q)
      );
    }

    const sorted = [...rows].sort((a, b) => {
      let cmp = 0;
      if (sortKey === "time") {
        cmp = new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
      } else if (sortKey === "amount") {
        cmp = a.amount - b.amount;
      } else {
        cmp = a.sourceLabel.localeCompare(b.sourceLabel);
      }
      return sortDir === "asc" ? cmp : -cmp;
    });

    return sorted;
  }, [
    data,
    includeSpam,
    filteredPayments,
    activeEntityFilter,
    feedSearch,
    sortKey,
    sortDir,
  ]);

  const totalFeedPages = Math.max(1, Math.ceil(feedRows.length / FEED_PAGE_SIZE));
  const currentFeedPage = Math.min(feedPage, totalFeedPages);
  const feedStartIdx = (currentFeedPage - 1) * FEED_PAGE_SIZE;
  const paginatedFeedRows = useMemo(
    () => feedRows.slice(feedStartIdx, feedStartIdx + FEED_PAGE_SIZE),
    [feedRows, feedStartIdx]
  );

  function selectRange(preset: TimeRangePreset) {
    if (!data) return;
    setUserRange({ network: data.network, value: preset });
    onRangeChange?.(preset);
    setFeedPage(1);
    if (preset === "24h") {
      setUserGranularity({ network: data.network, value: "hour" });
    } else if (granularity === "hour" && dataSpan.spanDays > 4) {
      setUserGranularity({ network: data.network, value: "day" });
    }
  }

  function handleToggleEntityFilter(id: string | null, label: string) {
    if (!id) return;
    setFeedPage(1);
    setEntityFilter((prev) => {
      if (prev && prev.mode === breakdownMode && prev.id === id) {
        return null;
      }
      return { mode: breakdownMode, id, label };
    });
  }

  function handleToggleSort(key: FeedSortKey) {
    setFeedPage(1);
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "rail" ? "asc" : "desc");
    }
  }

  function handleExportCsv() {
    if (feedRows.length === 0) return;
    const header = [
      "Timestamp",
      "Network",
      "From",
      "FromType",
      "To",
      "ToLabel",
      "Amount",
      "Asset",
      "Rail",
      "TxHash",
      "IsSpam",
    ];
    const escape = (val: string | number | boolean | null) => {
      const s = String(val ?? "");
      return s.includes(",") || s.includes('"')
        ? `"${s.replace(/"/g, '""')}"`
        : s;
    };
    const lines = [
      header.join(","),
      ...feedRows.map((p) =>
        [
          p.timestamp,
          p.network,
          p.from,
          p.fromType,
          p.to,
          p.toLabel ?? "",
          p.amount,
          p.asset,
          p.sourceLabel,
          p.txHash,
          p.isSpam,
        ]
          .map(escape)
          .join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pulra-${data?.network ?? "stellar"}-payments.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const entityNoun = breakdownMode === "service" ? "Agent Service" : "Payer Wallet";

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-700 dark:text-rose-200">
        Failed to load payments: {error}
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white/70 dark:border-slate-800/80 dark:bg-slate-900/50" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white/70 dark:border-slate-800/80 dark:bg-slate-900/50"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white/70 dark:border-slate-800/80 dark:bg-slate-900/50" />
          <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white/70 dark:border-slate-800/80 dark:bg-slate-900/50" />
        </div>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div
      className={`space-y-6 transition-opacity duration-200 ${
        loading ? "opacity-75" : "opacity-100"
      }`}
    >
      {/* Global Analytics Controls Bar */}
      <div className="panel-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Timeframe Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Calendar className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              Range
            </span>
            <div className="inline-flex flex-wrap items-center gap-0.5 rounded-xl border border-slate-200 bg-slate-100/90 p-0.5 dark:border-slate-800/90 dark:bg-slate-950/80">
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
                    onClick={() => selectRange(preset.id)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium tabular-nums transition ${
                      range === preset.id
                        ? "bg-white text-sky-700 shadow-sm ring-1 ring-sky-500/30 dark:bg-sky-500/20 dark:text-sky-200 dark:shadow-none dark:ring-sky-500/40"
                        : enabled
                          ? "text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-slate-100"
                          : "cursor-not-allowed text-slate-400/70 dark:text-slate-600/80"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Breakdown Mode + Granularity + Asset Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-0.5 rounded-xl border border-slate-200 bg-slate-100/90 p-0.5 text-xs dark:border-slate-800/90 dark:bg-slate-950/80">
              <button
                type="button"
                onClick={() => {
                  setBreakdownMode("service");
                  setEntityFilter(null);
                }}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                  breakdownMode === "service"
                    ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-300 dark:bg-slate-800 dark:text-white dark:shadow-none dark:ring-slate-600/70"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                By Service
              </button>
              <button
                type="button"
                onClick={() => {
                  setBreakdownMode("payer");
                  setEntityFilter(null);
                }}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                  breakdownMode === "payer"
                    ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-300 dark:bg-slate-800 dark:text-white dark:shadow-none dark:ring-slate-600/70"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                By Wallet
              </button>
            </div>

            <div className="flex items-center gap-0.5 rounded-xl border border-slate-200 bg-slate-100/90 p-0.5 text-xs dark:border-slate-800/90 dark:bg-slate-950/80">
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
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                      granularity === g.id
                        ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-300 dark:bg-slate-800 dark:text-white dark:shadow-none dark:ring-slate-600/70"
                        : enabled
                          ? "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                          : "cursor-not-allowed text-slate-400/70 dark:text-slate-600/80"
                    }`}
                  >
                    {g.label}
                  </button>
                );
              })}
            </div>

            {availableAssets.length > 1 && (
              <div className="flex items-center gap-0.5 rounded-xl border border-slate-200 bg-slate-100/90 p-0.5 text-xs dark:border-slate-800/90 dark:bg-slate-950/80">
                <button
                  type="button"
                  onClick={() => {
                    setAssetFilter("ALL");
                    setFeedPage(1);
                  }}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                    effectiveAsset === "ALL"
                      ? "bg-white text-emerald-700 shadow-sm ring-1 ring-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-200 dark:shadow-none dark:ring-emerald-500/35"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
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
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                      effectiveAsset === asset
                        ? "bg-white text-emerald-700 shadow-sm ring-1 ring-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-200 dark:shadow-none dark:ring-emerald-500/35"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5 text-[11px] text-slate-500 dark:border-slate-800/70 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
            <span>
              Horizon window:{" "}
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {dataSpan.label}
              </span>
            </span>
            <span className="text-slate-300 dark:text-slate-600">·</span>
            <span>
              <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {data.summary.totalScannedTxs.toLocaleString("en-US")}
              </span>{" "}
              transactions scanned across {data.bySource.length} active{" "}
              {data.bySource.length === 1 ? "rail" : "rails"}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activeEntityFilter && (
              <button
                type="button"
                onClick={() => setEntityFilter(null)}
                className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[10px] font-medium text-sky-700 ring-1 ring-sky-500/30 transition hover:bg-sky-500/25 dark:text-sky-300"
              >
                <span>Feed filtered: {activeEntityFilter.label}</span>
                <X className="h-3 w-3" />
              </button>
            )}
            {data.network === "testnet" && dataSpan.spanDays <= 4 && (
              <span className="rounded-full bg-sky-500/10 px-2.5 py-0.5 text-[10px] font-medium text-sky-700 ring-1 ring-sky-500/20 dark:text-sky-300">
                Auto-switched to Hourly view for Testnet burst clarity
              </span>
            )}
          </div>
        </div>

        {/* Custom Date Range Pickers */}
        {range === "custom" && (
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-200/80 pt-3 text-xs dark:border-slate-800/70">
            <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
              <span>From:</span>
              <input
                type="date"
                value={customStart}
                onChange={(e) => {
                  setCustomStart(e.target.value);
                  setFeedPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700/80 dark:bg-slate-950 dark:text-white"
              />
            </label>
            <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
              <span>To:</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => {
                  setCustomEnd(e.target.value);
                  setFeedPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700/80 dark:bg-slate-950 dark:text-white"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                setCustomStart("");
                setCustomEnd("");
                setFeedPage(1);
              }}
              className="text-sky-600 hover:underline dark:text-sky-400"
            >
              Clear dates
            </button>
          </div>
        )}
      </div>

      {/* 6 KPI Number Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <div className="panel-card panel-card-interactive relative overflow-hidden rounded-2xl p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>Total Transactions</span>
            <span className="rounded-lg bg-emerald-500/10 p-1.5 ring-1 ring-emerald-500/20">
              <Activity className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            </span>
          </div>
          <p className="mt-2.5 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
            {kpis.txCount.toLocaleString("en-US")}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {data.summary.spamFilteredCount} dust spam filtered
          </p>
        </div>

        <div className="panel-card panel-card-interactive relative overflow-hidden rounded-2xl p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>Tracked Agents</span>
            <span className="rounded-lg bg-violet-500/10 p-1.5 ring-1 ring-violet-500/20">
              <Users className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
            </span>
          </div>
          <p className="mt-2.5 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
            {kpis.uniqueAgents.toLocaleString("en-US")}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {kpis.smartAccountCount} Smart Accounts
          </p>
        </div>

        <div className="panel-card panel-card-interactive relative overflow-hidden rounded-2xl p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>Volume Transferred</span>
            <span className="rounded-lg bg-sky-500/10 p-1.5 ring-1 ring-sky-500/20">
              <Wallet className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            </span>
          </div>
          <p className="mt-2.5 flex items-baseline gap-1.5 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
            <span>
              {kpis.assetTotals.length > 0
                ? formatAmount(kpis.assetTotals[0][1])
                : "0"}
            </span>
            <span className="text-[11px] font-medium text-sky-600 dark:text-sky-300/90">
              {kpis.assetTotals.length > 0 ? kpis.assetTotals[0][0] : unitLabel}
            </span>
          </p>
          <p className="mt-1 truncate text-[11px] tabular-nums text-slate-500">
            {kpis.assetTotals.length > 1
              ? `+ ${formatAmount(kpis.assetTotals[1][1])} ${kpis.assetTotals[1][0]}`
              : `${kpis.uniqueRecipients} recipient rails`}
          </p>
        </div>

        <div className="panel-card panel-card-interactive relative overflow-hidden rounded-2xl p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>Mean Tx Size</span>
            <span className="rounded-lg bg-amber-500/10 p-1.5 ring-1 ring-amber-500/20">
              <TrendingUp className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            </span>
          </div>
          <p className="mt-2.5 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
            {formatAmount(kpis.mean)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Avg {unitLabel} / tx
          </p>
        </div>

        <div className="panel-card panel-card-interactive relative overflow-hidden rounded-2xl p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>Median Tx Size</span>
            <span className="rounded-lg bg-pink-500/10 p-1.5 ring-1 ring-pink-500/20">
              <Scale className="h-3.5 w-3.5 text-pink-600 dark:text-pink-400" />
            </span>
          </div>
          <p className="mt-2.5 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
            {formatAmount(kpis.median)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Midpoint {unitLabel} / tx
          </p>
        </div>

        <div className="panel-card panel-card-interactive relative overflow-hidden rounded-2xl p-4">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>Active Rails</span>
            <span className="rounded-lg bg-emerald-500/10 p-1.5 ring-1 ring-emerald-500/20">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            </span>
          </div>
          <p className="mt-2.5 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
            {data.bySource.length}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {data.cached ? "Cached (2m TTL)" : "Live Horizon"}
          </p>
        </div>
      </div>

      {/* Row 1: Transaction Activity + Volume */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="panel-card rounded-2xl p-5">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Transactions Over Time
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Grouped by {granularity} (
                {filteredPayments.length.toLocaleString("en-US")} txs)
              </p>
            </div>
            <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-400">
              Count
            </span>
          </div>

          {timeSeries.length === 0 ? (
            <div className="flex h-60 items-center justify-center text-xs text-slate-500">
              No transactions in this range.
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={timeSeries}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={gridStroke}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: tickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip cursor={barCursor} content={<ChartTooltip />} />
                  <Bar
                    dataKey="count"
                    name="Transactions"
                    fill={seriesColors[0]}
                    radius={[5, 5, 0, 0]}
                    maxBarSize={38}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="panel-card rounded-2xl p-5">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Volume Transferred &amp; Cumulative Growth
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {granularity} volume (left) with cumulative {unitLabel} (right
                axis)
              </p>
            </div>
            <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-emerald-700 dark:border-slate-800 dark:bg-slate-950/70 dark:text-emerald-300/90">
              {unitLabel}
            </span>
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
                      <stop
                        offset="5%"
                        stopColor={cumAxisColor}
                        stopOpacity={isDark ? 0.28 : 0.2}
                      />
                      <stop
                        offset="95%"
                        stopColor={cumAxisColor}
                        stopOpacity={0.02}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={gridStroke}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="left"
                    tick={{ fill: volAxisColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fill: cumAxisColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={48}
                  />
                  <Tooltip
                    cursor={barCursor}
                    content={<ChartTooltip unit={unitLabel} />}
                  />
                  <Legend wrapperStyle={legendStyle} />
                  <Area
                    yAxisId="right"
                    type="monotone"
                    dataKey="cumulativeVolume"
                    name="Cumulative"
                    stroke={cumAxisColor}
                    strokeWidth={2}
                    fill="url(#cumVolGrad)"
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="volume"
                    name="Period Volume"
                    fill={volAxisColor}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Stacked Transactions + Mean vs Median Over Time */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="panel-card rounded-2xl p-5">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Transactions Over Time by {entityNoun}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Stacked by{" "}
                {breakdownMode === "service"
                  ? "named agent service rail"
                  : "top 5 payer wallets"}{" "}
                per {granularity}
              </p>
            </div>
            <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-400">
              Stacked
            </span>
          </div>

          {timeSeries.length === 0 ? (
            <div className="flex h-64 items-center justify-center text-xs text-slate-500">
              No breakdown available.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={timeSeries}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={gridStroke}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: tickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip cursor={barCursor} content={<ChartTooltip />} />
                  <Legend wrapperStyle={legendStyle} />
                  {entityKeys.map((ek, idx) => (
                    <Bar
                      key={ek.key}
                      dataKey={ek.key}
                      name={ek.label}
                      stackId="entities"
                      fill={seriesColors[idx % seriesColors.length]}
                      maxBarSize={38}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="panel-card rounded-2xl p-5">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Mean vs. Median Payment Size Over Time
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Tracks average vs. typical ticket size ({unitLabel}) to spot
                outlier spikes
              </p>
            </div>
            <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-amber-700 dark:border-slate-800 dark:bg-slate-950/70 dark:text-amber-300/90">
              {unitLabel}
            </span>
          </div>

          {timeSeries.length === 0 ? (
            <div className="flex h-64 items-center justify-center text-xs text-slate-500">
              No data for mean/median series.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={timeSeries}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={gridStroke}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: tickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={lineCursor}
                    content={<ChartTooltip unit={unitLabel} />}
                  />
                  <Legend wrapperStyle={legendStyle} />
                  <Line
                    type="monotone"
                    dataKey="mean"
                    name="Mean"
                    stroke={seriesColors[3]}
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="median"
                    name="Median"
                    stroke={seriesColors[4]}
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

      {/* Row 3: Interactive Share Pie Chart + Mean vs Median per Service/Wallet */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="panel-card rounded-2xl p-5">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Transaction Share by {entityNoun}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Click any slice or row to filter the payment feed below
              </p>
            </div>
            <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-400">
              Drill-down
            </span>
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
                      onClick={(slice) => {
                        const item = slice as unknown as {
                          entityId?: string | null;
                          name?: string;
                        };
                        if (item?.entityId) {
                          handleToggleEntityFilter(
                            item.entityId,
                            item.name || item.entityId
                          );
                          feedRef.current?.scrollIntoView({
                            behavior: "smooth",
                            block: "nearest",
                          });
                        }
                      }}
                      className="cursor-pointer"
                    >
                      {pieData.map((entry, idx) => {
                        const isFiltered =
                          activeEntityFilter &&
                          entry.entityId === activeEntityFilter.id;
                        const dimmed = Boolean(
                          activeEntityFilter && !isFiltered
                        );
                        return (
                          <Cell
                            key={entry.name}
                            fill={seriesColors[idx % seriesColors.length]}
                            fillOpacity={dimmed ? 0.3 : 1}
                          />
                        );
                      })}
                    </Pie>
                    <Tooltip content={<ChartTooltip unit="txs" />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-1.5 text-xs">
                {pieData.map((entry, idx) => {
                  const isFiltered = Boolean(
                    activeEntityFilter &&
                      entry.entityId === activeEntityFilter.id
                  );
                  return (
                    <div
                      key={entry.name}
                      onClick={() =>
                        handleToggleEntityFilter(entry.entityId, entry.name)
                      }
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition ${
                        entry.entityId ? "cursor-pointer" : ""
                      } ${
                        isFiltered
                          ? "border-sky-500/50 bg-sky-500/10 ring-1 ring-sky-500/25"
                          : "border-slate-200 bg-slate-50/90 hover:border-slate-300 dark:border-slate-800/80 dark:bg-slate-950/60 dark:hover:border-slate-700"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{
                            backgroundColor:
                              seriesColors[idx % seriesColors.length],
                          }}
                        />
                        <span
                          className={`truncate font-medium ${
                            isFiltered
                              ? "text-sky-700 dark:text-sky-200"
                              : "text-slate-800 dark:text-slate-200"
                          }`}
                          title={
                            entry.entityId
                              ? `Click to filter feed by ${entry.name}`
                              : entry.name
                          }
                        >
                          {entry.name}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="font-medium tabular-nums text-slate-900 dark:text-white">
                          {entry.value}{" "}
                          <span className="text-slate-500 dark:text-slate-400">
                            ({entry.sharePct}%)
                          </span>
                        </span>
                        {entry.address && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onInspectAddress(entry.address!, data.network);
                            }}
                            title={`Inspect ${entry.address}`}
                            className="rounded p-0.5 text-slate-400 transition hover:bg-slate-200 hover:text-sky-600 dark:hover:bg-slate-800 dark:hover:text-sky-300"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="panel-card rounded-2xl p-5">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Mean vs. Median Volume per Tx by {entityNoun}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Click any bar to cross-filter the feed ({unitLabel})
              </p>
            </div>
            <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-400">
              Per Tx
            </span>
          </div>

          {entityMeanMedianData.length === 0 ? (
            <div className="flex h-64 items-center justify-center text-xs text-slate-500">
              No statistics available.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={entityMeanMedianData}
                  onClick={(state) => {
                    const idx =
                      typeof state?.activeTooltipIndex === "number"
                        ? state.activeTooltipIndex
                        : -1;
                    const item = idx >= 0 ? entityMeanMedianData[idx] : null;
                    if (item) {
                      handleToggleEntityFilter(item.entityId, item.fullLabel);
                    }
                  }}
                  className="cursor-pointer"
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={gridStroke}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="name"
                    interval={0}
                    tick={{ fill: tickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: tickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={barCursor}
                    content={<ChartTooltip unit={unitLabel} />}
                  />
                  <Legend wrapperStyle={legendStyle} />
                  <Bar
                    dataKey="mean"
                    name="Mean / Tx"
                    fill={seriesColors[3]}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="median"
                    name="Median / Tx"
                    fill={seriesColors[2]}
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
        <div className="panel-card rounded-2xl p-5">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Payment Size Distribution
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Breakdown of micropayment ticket sizes ({unitLabel})
              </p>
            </div>
            <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-violet-700 dark:border-slate-800 dark:bg-slate-950/70 dark:text-violet-300/90">
              Buckets
            </span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sizeDist}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={gridStroke}
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: tickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: tickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                />
                <Tooltip
                  cursor={barCursor}
                  content={<ChartTooltip unit="txs" />}
                />
                <Bar
                  dataKey="count"
                  name="Payments"
                  fill={seriesColors[2]}
                  radius={[5, 5, 0, 0]}
                  maxBarSize={44}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel-card rounded-2xl p-5">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Hourly Bot Activity Rhythm (UTC)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Reveals scheduled cron bursts vs. continuous agent traffic
              </p>
            </div>
            <span className="rounded-lg bg-sky-500/10 p-1.5 ring-1 ring-sky-500/20">
              <Clock className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            </span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hourlyActivity}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={gridStroke}
                  vertical={false}
                />
                <XAxis
                  dataKey="hour"
                  interval={2}
                  tick={{ fill: tickColor, fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: tickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                />
                <Tooltip
                  cursor={barCursor}
                  content={<ChartTooltip unit="txs" />}
                />
                <Bar
                  dataKey="count"
                  name="Payments"
                  fill={seriesColors[1]}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={20}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Timeframe Comparison Table */}
      <div className="panel-card overflow-hidden rounded-2xl">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800/80">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Timeframe Comparison Matrix
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Click any rolling window row to filter the dashboard above
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-slate-950/60 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3">Window</th>
                <th className="px-5 py-3 text-right">Transactions</th>
                <th className="px-5 py-3 text-right">Active Agents</th>
                <th className="px-5 py-3 text-right">Recipients</th>
                <th className="px-5 py-3 text-right">Volume ({unitLabel})</th>
                <th className="px-5 py-3 text-right">Mean / Tx</th>
                <th className="px-5 py-3 text-right">Median / Tx</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60">
              {periodComparison.map((row) => {
                const isSelected = range === row.key;
                return (
                  <tr
                    key={row.key}
                    onClick={() => selectRange(row.key as TimeRangePreset)}
                    className={`cursor-pointer transition hover:bg-slate-100/80 dark:hover:bg-slate-800/40 ${
                      isSelected ? "bg-sky-500/[0.08]" : ""
                    }`}
                  >
                    <td
                      className={`whitespace-nowrap px-5 py-3 font-medium text-slate-900 dark:text-white ${
                        isSelected
                          ? "border-l-2 border-l-sky-500 pl-[18px] dark:border-l-sky-400"
                          : ""
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        {row.label}
                        {isSelected && (
                          <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
                            Active
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right font-semibold tabular-nums text-sky-700 dark:text-sky-300">
                      {row.txCount.toLocaleString("en-US")}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right tabular-nums text-slate-700 dark:text-slate-200">
                      {row.uniqueAgents.toLocaleString("en-US")}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right tabular-nums text-slate-500 dark:text-slate-400">
                      {row.uniqueRecipients.toLocaleString("en-US")}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                      {formatAmount(row.volume)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatAmount(row.mean)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatAmount(row.median)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Feed Table with Cross-Filter, Search, Sort, CSV Export & Pagination */}
      <div ref={feedRef} className="panel-card overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800/80">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Live Payment Feed
              </h2>
              {activeEntityFilter && (
                <button
                  type="button"
                  onClick={() => setEntityFilter(null)}
                  className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[10px] font-medium text-sky-700 ring-1 ring-sky-500/30 transition hover:bg-sky-500/25 dark:text-sky-300"
                >
                  <span>
                    {activeEntityFilter.mode === "service" ? "Rail" : "Wallet"}:{" "}
                    {activeEntityFilter.label}
                  </span>
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Click any address to inspect balances, or column headers to sort
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
              <input
                type="text"
                value={feedSearch}
                onChange={(e) => {
                  setFeedSearch(e.target.value);
                  setFeedPage(1);
                }}
                placeholder="Filter address, rail, hash..."
                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-7 text-xs text-slate-900 placeholder-slate-400 transition focus:border-sky-500/70 focus:outline-none dark:border-slate-800 dark:bg-slate-950/90 dark:text-slate-100 dark:placeholder-slate-500"
              />
              {feedSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setFeedSearch("");
                    setFeedPage(1);
                  }}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-800 dark:text-slate-500 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                onToggleSpam(!includeSpam);
                setFeedPage(1);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                includeSpam
                  ? "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-200"
                  : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:text-white"
              }`}
            >
              <Filter className="h-3.5 w-3.5" />
              {includeSpam
                ? `Spam Shown (${data.summary.spamFilteredCount})`
                : `Spam Hidden (${data.summary.spamFilteredCount})`}
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={feedRows.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:text-white"
              title="Download visible payments as CSV"
            >
              <Download className="h-3.5 w-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-slate-950/60 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3">
                  <button
                    type="button"
                    onClick={() => handleToggleSort("time")}
                    className="inline-flex items-center gap-1 uppercase tracking-wider transition hover:text-slate-900 dark:hover:text-white"
                  >
                    <span>Time</span>
                    <SortIcon active={sortKey === "time"} dir={sortDir} />
                  </button>
                </th>
                <th className="px-5 py-3">Payer (Agent)</th>
                <th className="px-5 py-3">Recipient</th>
                <th className="px-5 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleToggleSort("amount")}
                    className="inline-flex items-center gap-1 uppercase tracking-wider transition hover:text-slate-900 dark:hover:text-white"
                  >
                    <span>Amount</span>
                    <SortIcon active={sortKey === "amount"} dir={sortDir} />
                  </button>
                </th>
                <th className="px-5 py-3">
                  <button
                    type="button"
                    onClick={() => handleToggleSort("rail")}
                    className="inline-flex items-center gap-1 uppercase tracking-wider transition hover:text-slate-900 dark:hover:text-white"
                  >
                    <span>Rail</span>
                    <SortIcon active={sortKey === "rail"} dir={sortDir} />
                  </button>
                </th>
                <th className="px-5 py-3 text-right">Tx</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60">
              {paginatedFeedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-10 text-center text-slate-500"
                  >
                    No transactions match the current filter.
                  </td>
                </tr>
              ) : (
                paginatedFeedRows.map((p) => (
                  <tr
                    key={p.id}
                    className={`group transition hover:bg-slate-100/70 dark:hover:bg-slate-800/35 ${
                      p.isSpam ? "opacity-55" : ""
                    }`}
                  >
                    <td className="whitespace-nowrap px-5 py-3 tabular-nums text-slate-500 dark:text-slate-400">
                      {formatTime(p.timestamp)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspectAddress(p.from, p.network)}
                          className="font-mono text-sky-600 hover:text-sky-800 hover:underline dark:text-sky-300 dark:hover:text-sky-200"
                          title={p.from}
                        >
                          {shortAddress(p.from)}
                        </button>
                        <CopyButton
                          value={p.from}
                          title="Copy payer address"
                          iconClassName="h-3 w-3"
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100"
                        />
                        {p.fromType === "contract" && (
                          <span
                            title="Smart Account / Contract Payer"
                            className="inline-flex items-center gap-0.5 rounded-md bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-medium text-violet-700 ring-1 ring-violet-500/20 dark:text-violet-300"
                          >
                            <Bot className="h-3 w-3" />
                            Smart
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspectAddress(p.to, p.network)}
                          className="text-left hover:underline"
                          title={p.to}
                        >
                          {p.toLabel ? (
                            <span className="font-medium text-emerald-700 dark:text-emerald-300">
                              {p.toLabel}
                            </span>
                          ) : (
                            <span className="font-mono text-slate-700 dark:text-slate-300">
                              {shortAddress(p.to)}
                            </span>
                          )}
                        </button>
                        <CopyButton
                          value={p.to}
                          title="Copy recipient address"
                          iconClassName="h-3 w-3"
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100"
                        />
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatAmount(p.amount)}{" "}
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        {p.asset}
                      </span>
                      {p.isSpam && (
                        <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-800 dark:text-amber-300">
                          dust
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <button
                        type="button"
                        onClick={() => {
                          setBreakdownMode("service");
                          setEntityFilter({
                            mode: "service",
                            id: p.sourceLabel,
                            label: p.sourceLabel,
                          });
                          setFeedPage(1);
                        }}
                        title="Filter feed to this rail"
                        className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700 transition hover:border-sky-500/40 hover:text-sky-700 dark:border-slate-800/90 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:text-sky-300"
                      >
                        {p.sourceLabel}
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <CopyButton
                          value={p.txHash}
                          title="Copy transaction hash"
                          iconClassName="h-3 w-3"
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100"
                        />
                        <a
                          href={p.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-slate-500 transition hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-300"
                        >
                          <span>{p.txHash.slice(0, 6)}</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {feedRows.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-5 py-3 text-xs text-slate-500 dark:border-slate-800/80 dark:bg-slate-950/30 dark:text-slate-400">
            <span className="tabular-nums">
              Showing{" "}
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {feedStartIdx + 1}
              </span>
              {" – "}
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {Math.min(feedStartIdx + FEED_PAGE_SIZE, feedRows.length)}
              </span>{" "}
              of{" "}
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {feedRows.length.toLocaleString("en-US")}
              </span>{" "}
              transactions
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentFeedPage <= 1}
                onClick={() => setFeedPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-700 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>

              <span className="px-2 tabular-nums text-slate-600 dark:text-slate-300">
                Page{" "}
                <span className="font-semibold text-slate-900 dark:text-white">
                  {currentFeedPage}
                </span>{" "}
                of {totalFeedPages}
              </span>

              <button
                type="button"
                disabled={currentFeedPage >= totalFeedPages}
                onClick={() =>
                  setFeedPage((p) => Math.min(totalFeedPages, p + 1))
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-700 dark:hover:bg-slate-800"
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
