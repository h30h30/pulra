export interface RawCatalogService {
  id: string;
  name: string;
  category?: string;
  categories?: string[];
  description?: string;
  public_path?: string;
  method?: string;
  price?: string;
  network?: string;
  asset?: string;
  status?: string;
  payment_status?: string;
  payment_enabled?: boolean;
  payment_status_note?: string;
  verified_mode?: string | boolean;
  verified_note?: string;
  recommended?: boolean;
  docs_url?: string;
  payment_hints?: {
    pay_to?: string;
    amount_usdc?: string;
  };
  docs?: {
    homepage?: string;
  };
}

export interface CatalogServiceItem {
  id: string;
  name: string;
  provider: string;
  category: string;
  description: string;
  method: string;
  price: string;
  amountUsdc: number | null;
  asset: string;
  paymentStatus: "verified" | "available" | "unavailable";
  paymentEnabled: boolean;
  recommended: boolean;
  payTo: string | null;
  note: string | null;
  docsUrl: string | null;
}

export interface CatalogAnalytics {
  generatedAt: string;
  cached: boolean;
  summary: {
    total: number;
    payable: number;
    verified: number;
    availableUnverified: number;
    unavailable: number;
    directSettlement: number;
  };
  categories: { name: string; count: number; verifiedCount: number }[];
  services: CatalogServiceItem[];
}

const CATALOG_URL = "https://apiserver.mpprouter.dev/v1/services/catalog";
const CACHE_TTL_MS = 5 * 60 * 1000;

let cachedCatalog: { expiresAt: number; data: Omit<CatalogAnalytics, "cached"> } | null = null;

function extractProvider(id: string, name: string): string {
  const fromName = name.split(/[\u2013\u2014-]/)[0]?.trim();
  if (fromName && fromName.length <= 28) return fromName;
  return id.split("_")[0] || "Unknown";
}

function normalizeStatus(raw?: string): "verified" | "available" | "unavailable" {
  if (raw === "verified") return "verified";
  if (raw === "available") return "available";
  return "unavailable";
}

export async function fetchServiceCatalog(forceRefresh = false): Promise<CatalogAnalytics> {
  if (!forceRefresh && cachedCatalog && cachedCatalog.expiresAt > Date.now()) {
    return { ...cachedCatalog.data, cached: true };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);

  try {
    const res = await fetch(CATALOG_URL, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    if (!res.ok) {
      throw new Error(`Catalog API returned HTTP ${res.status}`);
    }

    const json = (await res.json()) as {
      generated_at?: string;
      summary?: Record<string, number>;
      services?: RawCatalogService[];
    };

    const rawServices = json.services ?? [];
    const catMap = new Map<string, { count: number; verifiedCount: number }>();

    const services: CatalogServiceItem[] = rawServices.map((s) => {
      const category = (s.category || s.categories?.[0] || "other").toLowerCase();
      const paymentStatus = normalizeStatus(s.payment_status);

      const cEntry = catMap.get(category) || { count: 0, verifiedCount: 0 };
      cEntry.count += 1;
      if (paymentStatus === "verified") cEntry.verifiedCount += 1;
      catMap.set(category, cEntry);

      const parsedPrice = s.payment_hints?.amount_usdc
        ? Number.parseFloat(s.payment_hints.amount_usdc)
        : null;

      return {
        id: s.id,
        name: s.name || s.id,
        provider: extractProvider(s.id, s.name || s.id),
        category,
        description: s.description || "",
        method: s.method || "POST",
        price: s.price || "dynamic",
        amountUsdc: parsedPrice !== null && Number.isFinite(parsedPrice) ? parsedPrice : null,
        asset: s.asset || "USDC",
        paymentStatus,
        paymentEnabled: Boolean(s.payment_enabled),
        recommended: Boolean(s.recommended),
        payTo: s.payment_hints?.pay_to || null,
        note: s.verified_note || s.payment_status_note || null,
        docsUrl: s.docs?.homepage || s.docs_url || null,
      };
    });

    const categories = Array.from(catMap.entries())
      .map(([name, stats]) => ({ name, ...stats }))
      .sort((a, b) => b.count - a.count);

    const summary = {
      total: json.summary?.total ?? services.length,
      payable: json.summary?.payable ?? services.filter((s) => s.paymentEnabled).length,
      verified:
        json.summary?.verified ?? services.filter((s) => s.paymentStatus === "verified").length,
      availableUnverified:
        json.summary?.available_unverified ??
        services.filter((s) => s.paymentStatus === "available").length,
      unavailable:
        json.summary?.unavailable ??
        services.filter((s) => s.paymentStatus === "unavailable").length,
      directSettlement: json.summary?.direct_settlement ?? 0,
    };

    const data: Omit<CatalogAnalytics, "cached"> = {
      generatedAt: json.generated_at || new Date().toISOString(),
      summary,
      categories,
      services,
    };

    cachedCatalog = {
      expiresAt: Date.now() + CACHE_TTL_MS,
      data,
    };

    return { ...data, cached: false };
  } finally {
    clearTimeout(timer);
  }
}