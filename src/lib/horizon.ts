import {
  buildPaymentsAnalytics,
  extractPaymentFromEffects,
  HorizonEffect,
  ParsedAgentPayment,
  PaymentsAnalytics,
} from "./parser";
import { getSourcesByNetwork, HORIZON_URLS, StellarNetwork, TrackedSource } from "./registry";

interface HorizonTxRecord {
  hash: string;
  created_at: string;
  successful: boolean;
}

interface CacheEntry {
  expiresAt: number;
  allParsed: ParsedAgentPayment[];
  totalScannedTxs: number;
}

const CACHE_TTL_MS = 120_000;
const memoryCache = new Map<string, CacheEntry>();

async function fetchJson<T>(url: string, timeoutMs = 15_000, retries = 1): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (res.status === 429 && retries > 0) {
      await new Promise((r) => setTimeout(r, 500));
      return fetchJson<T>(url, timeoutMs, retries - 1);
    }
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let idx = 0;

  async function next() {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await worker(items[current]);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => next());
  await Promise.all(workers);
  return results;
}

export async function fetchNetworkPayments(
  network: StellarNetwork,
  options: { limitPerSource?: number; includeSpam?: boolean; forceRefresh?: boolean } = {}
): Promise<PaymentsAnalytics> {
  const limitPerSource = Math.min(Math.max(options.limitPerSource ?? 60, 5), 200);
  const includeSpam = options.includeSpam ?? false;
  const cacheKey = `${network}:${limitPerSource}`;

  const cachedEntry = memoryCache.get(cacheKey);
  if (!options.forceRefresh && cachedEntry && cachedEntry.expiresAt > Date.now()) {
    return buildPaymentsAnalytics(
      cachedEntry.allParsed,
      cachedEntry.totalScannedTxs,
      network,
      true,
      includeSpam
    );
  }

  const baseUrl = HORIZON_URLS[network];
  const sources = getSourcesByNetwork(network);

  // 1. Fetch recent transactions for each tracked address (Horizon supports up to 200 per page)
  const sourceTxBatches = await Promise.all(
    sources.map(async (source) => {
      const url = `${baseUrl}/accounts/${source.address}/transactions?limit=${limitPerSource}&order=desc`;
      const data = await fetchJson<{ _embedded?: { records?: HorizonTxRecord[] } }>(url);
      const records = data?._embedded?.records ?? [];
      return { source, records };
    })
  );

  // 2. Deduplicate transactions by txHash (important when facilitator has multiple signers)
  const uniqueTxMap = new Map<string, { tx: HorizonTxRecord; source: TrackedSource }>();
  for (const batch of sourceTxBatches) {
    for (const tx of batch.records) {
      if (!tx.successful) continue;
      if (!uniqueTxMap.has(tx.hash)) {
        uniqueTxMap.set(tx.hash, { tx, source: batch.source });
      }
    }
  }

  const uniqueTxs = Array.from(uniqueTxMap.values());

  // 3. Fetch effects for each unique transaction in bounded parallel batches
  const parsedResults = await runWithConcurrency(uniqueTxs, 10, async ({ tx, source }) => {
    const url = `${baseUrl}/transactions/${tx.hash}/effects?limit=20`;
    const data = await fetchJson<{ _embedded?: { records?: HorizonEffect[] } }>(url);
    const effects = data?._embedded?.records ?? [];
    return extractPaymentFromEffects(effects, {
      txHash: tx.hash,
      network,
      sourceId: source.id,
      sourceLabel: source.label,
      protocol: source.protocol,
    });
  });

  const allParsed = parsedResults.filter((p): p is ParsedAgentPayment => p !== null);

  memoryCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    allParsed,
    totalScannedTxs: uniqueTxs.length,
  });

  return buildPaymentsAnalytics(allParsed, uniqueTxs.length, network, false, includeSpam);
}
