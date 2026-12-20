import type { ParsedAgentPayment } from "./parser";

export type TimeRangePreset = "24h" | "7d" | "30d" | "60d" | "90d" | "all" | "custom";
export type Granularity = "hour" | "day" | "week" | "month";
export type BreakdownMode = "service" | "payer";

export interface TimeSeriesRow {
  bucket: string;
  label: string;
  count: number;
  volume: number;
  mean: number;
  median: number;
  cumulativeVolume: number;
  cumulativeCount: number;
  [entityKey: string]: string | number;
}

export interface EntityStatRow {
  id: string;
  label: string;
  shortLabel: string;
  inspectAddress: string | null;
  isSmartAccount: boolean;
  count: number;
  sharePct: number;
  volume: number;
  mean: number;
  median: number;
}

export interface PeriodComparisonRow {
  key: string;
  label: string;
  txCount: number;
  uniqueAgents: number;
  uniqueRecipients: number;
  volume: number;
  mean: number;
  median: number;
}

export interface SizeBucketRow {
  label: string;
  count: number;
}

export interface HourlyActivityRow {
  hour: string;
  count: number;
  volume: number;
}

export function shortAddress(addr: string): string {
  if (addr.length <= 13) return addr;
  return `${addr.slice(0, 5)}...${addr.slice(-4)}`;
}

export function shortenServiceName(sourceLabel: string): string {
  if (sourceLabel.startsWith("MPP Router")) return "MPP Router";
  if (sourceLabel.startsWith("Stellar Indexer")) return "Creit Tech";
  if (sourceLabel.startsWith("x402.org")) return "x402.org";
  return sourceLabel;
}

export function calcMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const res =
    sorted.length % 2 === 0
      ? (sorted[mid - 1] + sorted[mid]) / 2
      : sorted[mid];
  return Number(res.toFixed(6));
}

export function calcMean(values: number[]): number {
  if (values.length === 0) return 0;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return Number((sum / values.length).toFixed(6));
}

export function filterPaymentsByRange(
  payments: ParsedAgentPayment[],
  range: TimeRangePreset,
  customStart: string,
  customEnd: string,
  assetFilter: string,
  referenceNowMs: number
): ParsedAgentPayment[] {
  const dayMs = 24 * 60 * 60 * 1000;

  return payments.filter((p) => {
    if (p.isSpam) return false;
    if (assetFilter !== "ALL" && p.asset !== assetFilter) return false;

    const ts = new Date(p.timestamp).getTime();
    if (!Number.isFinite(ts)) return false;

    if (range === "24h") return ts >= referenceNowMs - dayMs;
    if (range === "7d") return ts >= referenceNowMs - 7 * dayMs;
    if (range === "30d") return ts >= referenceNowMs - 30 * dayMs;
    if (range === "60d") return ts >= referenceNowMs - 60 * dayMs;
    if (range === "90d") return ts >= referenceNowMs - 90 * dayMs;

    if (range === "custom") {
      if (customStart) {
        const startMs = new Date(`${customStart}T00:00:00Z`).getTime();
        if (ts < startMs) return false;
      }
      if (customEnd) {
        const endMs = new Date(`${customEnd}T23:59:59.999Z`).getTime();
        if (ts > endMs) return false;
      }
    }

    return true;
  });
}

function getBucketInfo(iso: string, granularity: Granularity): { key: string; label: string } {
  const d = new Date(iso);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const hh = String(d.getUTCHours()).padStart(2, "0");

  if (granularity === "hour") {
    return { key: `${yyyy}-${mm}-${dd}T${hh}`, label: `${mm}-${dd} ${hh}:00` };
  }

  if (granularity === "day") {
    return { key: `${yyyy}-${mm}-${dd}`, label: `${mm}-${dd}` };
  }

  if (granularity === "week") {
    const tmp = new Date(Date.UTC(yyyy, d.getUTCMonth(), d.getUTCDate()));
    const dayOfWeek = tmp.getUTCDay() || 7;
    tmp.setUTCDate(tmp.getUTCDate() - dayOfWeek + 1);
    const wy = tmp.getUTCFullYear();
    const wm = String(tmp.getUTCMonth() + 1).padStart(2, "0");
    const wd = String(tmp.getUTCDate()).padStart(2, "0");
    return { key: `${wy}-${wm}-${wd}`, label: `W ${wm}-${wd}` };
  }

  return { key: `${yyyy}-${mm}`, label: `${yyyy}-${mm}` };
}

export function buildEntityStats(
  payments: ParsedAgentPayment[],
  mode: BreakdownMode
): EntityStatRow[] {
  const totalCount = payments.length;
  const map = new Map<
    string,
    {
      isSmart: boolean;
      amounts: number[];
      volume: number;
      recipients: Set<string>;
    }
  >();

  for (const p of payments) {
    const id = mode === "service" ? p.sourceLabel : p.from;
    const entry = map.get(id) || {
      isSmart: mode === "payer" && p.fromType === "contract",
      amounts: [],
      volume: 0,
      recipients: new Set<string>(),
    };
    entry.amounts.push(p.amount);
    entry.volume += p.amount;
    entry.recipients.add(p.to);
    map.set(id, entry);
  }

  const sorted = Array.from(map.entries()).sort(
    (a, b) => b[1].amounts.length - a[1].amounts.length
  );

  return sorted.map(([id, info], idx) => {
    if (mode === "service") {
      const singleRecipient =
        info.recipients.size === 1 ? Array.from(info.recipients)[0] : null;
      return {
        id,
        label: id,
        shortLabel: shortenServiceName(id),
        inspectAddress: singleRecipient,
        isSmartAccount: false,
        count: info.amounts.length,
        sharePct:
          totalCount > 0
            ? Number(((info.amounts.length / totalCount) * 100).toFixed(1))
            : 0,
        volume: Number(info.volume.toFixed(6)),
        mean: calcMean(info.amounts),
        median: calcMedian(info.amounts),
      };
    }

    const prefix = info.isSmart ? "Smart" : "Agent";
    const rankLabel = `${prefix} #${idx + 1}`;
    return {
      id,
      label: `${rankLabel} (${shortAddress(id)})`,
      shortLabel: rankLabel,
      inspectAddress: id,
      isSmartAccount: info.isSmart,
      count: info.amounts.length,
      sharePct:
        totalCount > 0
          ? Number(((info.amounts.length / totalCount) * 100).toFixed(1))
          : 0,
      volume: Number(info.volume.toFixed(6)),
      mean: calcMean(info.amounts),
      median: calcMedian(info.amounts),
    };
  });
}

export function buildTimeSeries(
  payments: ParsedAgentPayment[],
  granularity: Granularity,
  topEntities: EntityStatRow[],
  mode: BreakdownMode
): { rows: TimeSeriesRow[]; entityKeys: { key: string; label: string }[] } {
  const top5 = topEntities.slice(0, 5);
  const topSet = new Set(top5.map((e) => e.id));

  const entityKeys = top5.map((e, idx) => ({
    key: `entity_${idx}`,
    label: e.shortLabel,
  }));

  const hasOthers = payments.some((p) => {
    const id = mode === "service" ? p.sourceLabel : p.from;
    return !topSet.has(id);
  });
  if (hasOthers) {
    entityKeys.push({ key: "entity_other", label: "Others" });
  }

  const bucketMap = new Map<
    string,
    {
      label: string;
      amounts: number[];
      volume: number;
      entityCounts: Record<string, number>;
    }
  >();

  for (const p of payments) {
    const { key, label } = getBucketInfo(p.timestamp, granularity);
    const entry = bucketMap.get(key) || {
      label,
      amounts: [],
      volume: 0,
      entityCounts: {},
    };
    entry.amounts.push(p.amount);
    entry.volume += p.amount;

    const entityId = mode === "service" ? p.sourceLabel : p.from;
    const topIdx = top5.findIndex((e) => e.id === entityId);
    const eKey = topIdx >= 0 ? `entity_${topIdx}` : "entity_other";
    entry.entityCounts[eKey] = (entry.entityCounts[eKey] || 0) + 1;

    bucketMap.set(key, entry);
  }

  const sortedKeys = Array.from(bucketMap.keys()).sort((a, b) => a.localeCompare(b));
  let cumVol = 0;
  let cumCount = 0;

  const rows: TimeSeriesRow[] = sortedKeys.map((bucket) => {
    const entry = bucketMap.get(bucket)!;
    cumVol += entry.volume;
    cumCount += entry.amounts.length;

    const row: TimeSeriesRow = {
      bucket,
      label: entry.label,
      count: entry.amounts.length,
      volume: Number(entry.volume.toFixed(6)),
      mean: calcMean(entry.amounts),
      median: calcMedian(entry.amounts),
      cumulativeVolume: Number(cumVol.toFixed(6)),
      cumulativeCount: cumCount,
    };

    for (const ek of entityKeys) {
      row[ek.key] = entry.entityCounts[ek.key] || 0;
    }

    return row;
  });

  return { rows, entityKeys };
}

export function buildPeriodComparison(
  allPayments: ParsedAgentPayment[],
  assetFilter: string,
  referenceNowMs: number
): PeriodComparisonRow[] {
  const clean = allPayments.filter(
    (p) => !p.isSpam && (assetFilter === "ALL" || p.asset === assetFilter)
  );
  const dayMs = 24 * 60 * 60 * 1000;

  const periods: { key: string; label: string; cutoff: number | null }[] = [
    { key: "24h", label: "Last 24 Hours", cutoff: referenceNowMs - dayMs },
    { key: "7d", label: "Last 7 Days", cutoff: referenceNowMs - 7 * dayMs },
    { key: "30d", label: "Last 30 Days", cutoff: referenceNowMs - 30 * dayMs },
    { key: "60d", label: "Last 60 Days", cutoff: referenceNowMs - 60 * dayMs },
    { key: "90d", label: "Last 90 Days", cutoff: referenceNowMs - 90 * dayMs },
    { key: "all", label: "All Scanned", cutoff: null },
  ];

  return periods.map((period) => {
    const slice =
      period.cutoff === null
        ? clean
        : clean.filter((p) => new Date(p.timestamp).getTime() >= period.cutoff!);

    const amounts = slice.map((p) => p.amount);
    const volume = amounts.reduce((acc, v) => acc + v, 0);
    const agents = new Set(slice.map((p) => p.from));
    const recipients = new Set(slice.map((p) => p.to));

    return {
      key: period.key,
      label: period.label,
      txCount: slice.length,
      uniqueAgents: agents.size,
      uniqueRecipients: recipients.size,
      volume: Number(volume.toFixed(6)),
      mean: calcMean(amounts),
      median: calcMedian(amounts),
    };
  });
}

export function buildSizeDistribution(payments: ParsedAgentPayment[]): SizeBucketRow[] {
  const buckets = [
    { label: "< 0.002", max: 0.002, count: 0 },
    { label: "0.002 - 0.01", max: 0.01, count: 0 },
    { label: "0.01 - 0.05", max: 0.05, count: 0 },
    { label: "0.05 - 1.0", max: 1.0, count: 0 },
    { label: "1.0+", max: Infinity, count: 0 },
  ];

  for (const p of payments) {
    for (const b of buckets) {
      if (p.amount < b.max) {
        b.count += 1;
        break;
      }
    }
  }

  return buckets.map(({ label, count }) => ({ label, count }));
}

export function buildHourlyActivity(payments: ParsedAgentPayment[]): HourlyActivityRow[] {
  const hours = Array.from({ length: 24 }, (_, h) => ({
    hour: `${String(h).padStart(2, "0")}:00`,
    count: 0,
    volume: 0,
  }));

  for (const p of payments) {
    const h = new Date(p.timestamp).getUTCHours();
    if (h >= 0 && h < 24) {
      hours[h].count += 1;
      hours[h].volume = Number((hours[h].volume + p.amount).toFixed(6));
    }
  }

  return hours;
}