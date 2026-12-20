import { EXPLORER_TX_URLS, resolveAddressLabel, StellarNetwork } from "./registry";

const TESTNET_FRIENDBOT_ADDRESS =
  "GAIH3ULLFQ4DGSECF2AR555KZ4KNDGEKN4AFI4SU2M7B43MGK3QJZNSR";

export interface HorizonEffect {
  id: string;
  type: string;
  created_at: string;
  account?: string;
  contract?: string;
  asset_type?: string;
  asset_code?: string;
  asset_issuer?: string;
  amount?: string;
}

export interface ParsedAgentPayment {
  id: string;
  txHash: string;
  timestamp: string;
  network: StellarNetwork;
  from: string;
  fromType: "account" | "contract";
  to: string;
  toType: "account" | "contract";
  toLabel: string | null;
  amount: number;
  asset: string;
  sourceId: string;
  sourceLabel: string;
  protocol: "x402" | "mpp" | "both";
  isSpam: boolean;
  explorerUrl: string;
}

export interface AssetVolume {
  asset: string;
  totalVolume: number;
  count: number;
  avgAmount: number;
}

export interface SourceBreakdown {
  sourceLabel: string;
  count: number;
  volumes: Record<string, number>;
}

export interface DailyPoint {
  date: string;
  count: number;
  usdcVolume: number;
  xlmVolume: number;
}

export interface PaymentsAnalytics {
  network: StellarNetwork;
  generatedAt: string;
  cached: boolean;
  summary: {
    totalScannedTxs: number;
    cleanPaymentsCount: number;
    spamFilteredCount: number;
    uniquePayers: number;
    uniqueRecipients: number;
    smartAccountPayers: number;
    byAsset: AssetVolume[];
  };
  bySource: SourceBreakdown[];
  dailySeries: DailyPoint[];
  payments: ParsedAgentPayment[];
}

function getAssetCode(effect: HorizonEffect): string {
  if (effect.asset_type === "native") return "XLM";
  return effect.asset_code || "UNKNOWN";
}

function isDustSpam(asset: string, amount: number): boolean {
  return asset === "XLM" && amount <= 0.0001;
}

export function extractPaymentFromEffects(
  effects: HorizonEffect[],
  meta: {
    txHash: string;
    network: StellarNetwork;
    sourceId: string;
    sourceLabel: string;
    protocol: "x402" | "mpp" | "both";
  }
): ParsedAgentPayment | null {
  const debits = effects.filter(
    (e) => e.type === "account_debited" || e.type === "contract_debited"
  );
  const credits = effects.filter(
    (e) => e.type === "account_credited" || e.type === "contract_credited"
  );

  if (debits.length === 0 || credits.length === 0) return null;

  // Match debit and credit with the same asset and amount when possible
  let debit = debits[0];
  let credit = credits[0];

  outer: for (const d of debits) {
    const dAsset = getAssetCode(d);
    for (const c of credits) {
      if (getAssetCode(c) === dAsset && d.amount === c.amount) {
        debit = d;
        credit = c;
        break outer;
      }
    }
  }

  const asset = getAssetCode(credit);
  const amount = Number.parseFloat(credit.amount || "0");
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const fromType = debit.type === "contract_debited" ? "contract" : "account";
  const toType = credit.type === "contract_credited" ? "contract" : "account";
  const from = (fromType === "contract" ? debit.contract : debit.account) || "";
  const to = (toType === "contract" ? credit.contract : credit.account) || "";

  if (!from || !to || from === to) return null;

  // Exclude Testnet Friendbot faucet funding from agent payment analytics
  if (meta.network === "testnet" && from === TESTNET_FRIENDBOT_ADDRESS) {
    return null;
  }

  return {
    id: `${meta.txHash}:${credit.id}`,
    txHash: meta.txHash,
    timestamp: credit.created_at,
    network: meta.network,
    from,
    fromType,
    to,
    toType,
    toLabel: resolveAddressLabel(to),
    amount,
    asset,
    sourceId: meta.sourceId,
    sourceLabel: meta.sourceLabel,
    protocol: meta.protocol,
    isSpam: isDustSpam(asset, amount),
    explorerUrl: `${EXPLORER_TX_URLS[meta.network]}${meta.txHash}`,
  };
}

export function buildPaymentsAnalytics(
  allParsed: ParsedAgentPayment[],
  totalScannedTxs: number,
  network: StellarNetwork,
  cached: boolean,
  includeSpam: boolean
): PaymentsAnalytics {
  const clean = allParsed.filter((p) => !p.isSpam);
  const spamCount = allParsed.length - clean.length;

  const assetMap = new Map<string, { totalVolume: number; count: number }>();
  const sourceMap = new Map<string, { count: number; volumes: Record<string, number> }>();
  const dayMap = new Map<string, DailyPoint>();
  const payers = new Set<string>();
  const recipients = new Set<string>();
  const smartPayers = new Set<string>();

  for (const p of clean) {
    payers.add(p.from);
    recipients.add(p.to);
    if (p.fromType === "contract") smartPayers.add(p.from);

    const aEntry = assetMap.get(p.asset) || { totalVolume: 0, count: 0 };
    aEntry.totalVolume += p.amount;
    aEntry.count += 1;
    assetMap.set(p.asset, aEntry);

    const sEntry = sourceMap.get(p.sourceLabel) || { count: 0, volumes: {} };
    sEntry.count += 1;
    sEntry.volumes[p.asset] = (sEntry.volumes[p.asset] || 0) + p.amount;
    sourceMap.set(p.sourceLabel, sEntry);

    const day = p.timestamp.slice(0, 10);
    const dEntry = dayMap.get(day) || { date: day, count: 0, usdcVolume: 0, xlmVolume: 0 };
    dEntry.count += 1;
    if (p.asset === "USDC") dEntry.usdcVolume += p.amount;
    if (p.asset === "XLM") dEntry.xlmVolume += p.amount;
    dayMap.set(day, dEntry);
  }

  const byAsset: AssetVolume[] = Array.from(assetMap.entries())
    .map(([asset, stats]) => ({
      asset,
      totalVolume: Number(stats.totalVolume.toFixed(6)),
      count: stats.count,
      avgAmount: Number((stats.totalVolume / stats.count).toFixed(6)),
    }))
    .sort((a, b) => b.count - a.count);

  const bySource: SourceBreakdown[] = Array.from(sourceMap.entries())
    .map(([sourceLabel, stats]) => ({
      sourceLabel,
      count: stats.count,
      volumes: Object.fromEntries(
        Object.entries(stats.volumes).map(([k, v]) => [k, Number(v.toFixed(6))])
      ),
    }))
    .sort((a, b) => b.count - a.count);

  const dailySeries = Array.from(dayMap.values())
    .map((d) => ({
      ...d,
      usdcVolume: Number(d.usdcVolume.toFixed(6)),
      xlmVolume: Number(d.xlmVolume.toFixed(6)),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const visiblePayments = (includeSpam ? allParsed : clean).sort((a, b) =>
    b.timestamp.localeCompare(a.timestamp)
  );

  return {
    network,
    generatedAt: new Date().toISOString(),
    cached,
    summary: {
      totalScannedTxs,
      cleanPaymentsCount: clean.length,
      spamFilteredCount: spamCount,
      uniquePayers: payers.size,
      uniqueRecipients: recipients.size,
      smartAccountPayers: smartPayers.size,
      byAsset,
    },
    bySource,
    dailySeries,
    payments: visiblePayments,
  };
}
