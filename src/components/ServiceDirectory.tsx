"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Search,
  Sparkles,
} from "lucide-react";
import type { CatalogAnalytics } from "@/lib/catalog";

interface Props {
  data: CatalogAnalytics | null;
  loading: boolean;
  error: string | null;
}

export default function ServiceDirectory({ data, loading, error }: Props) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "verified" | "available" | "unavailable">("verified");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [visibleCount, setVisibleCount] = useState(40);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.services.filter((s) => {
      if (statusFilter !== "all" && s.paymentStatus !== statusFilter) return false;
      if (categoryFilter !== "all" && s.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.provider.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
      );
    });
  }, [data, search, statusFilter, categoryFilter]);

  if (error) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-200">
        Failed to load service catalog: {error}
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="h-72 animate-pulse rounded-xl border border-slate-800 bg-slate-900/60" />
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* Health Summary Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <p className="text-xs text-slate-400">Total Listed Routes</p>
          <p className="mt-1 text-2xl font-bold text-white">{data.summary.total}</p>
          <p className="mt-1 text-[11px] text-slate-500">
            Live from MPP Router Mainnet
          </p>
        </div>
        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
          <p className="text-xs text-emerald-300">End-to-End Verified</p>
          <p className="mt-1 text-2xl font-bold text-emerald-400">
            {data.summary.verified}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Tested with real Stellar USDC calls
          </p>
        </div>
        <div className="rounded-xl border border-sky-500/20 bg-sky-500/5 p-4">
          <p className="text-xs text-sky-300">Payable (Unprobed)</p>
          <p className="mt-1 text-2xl font-bold text-sky-400">
            {data.summary.availableUnverified}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Accepts x402 / MPP payments
          </p>
        </div>
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
          <p className="text-xs text-amber-300">Unavailable / Degraded</p>
          <p className="mt-1 text-2xl font-bold text-amber-400">
            {data.summary.unavailable}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Delisted or awaiting upstream fix
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleCount(40);
              }}
              placeholder="Search providers (OpenAI, Anthropic, fal.ai, Firecrawl, CoinGecko...)"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(["verified", "available", "unavailable", "all"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => {
                  setStatusFilter(st);
                  setVisibleCount(40);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                  statusFilter === st
                    ? "bg-sky-500 text-slate-950"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
              categoryFilter === "all"
                ? "bg-slate-200 text-slate-950"
                : "bg-slate-800/80 text-slate-400 hover:text-white"
            }`}
          >
            All categories
          </button>
          {data.categories.map((cat) => (
            <button
              key={cat.name}
              type="button"
              onClick={() => setCategoryFilter(cat.name)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium capitalize transition ${
                categoryFilter === cat.name
                  ? "bg-slate-200 text-slate-950"
                  : "bg-slate-800/80 text-slate-400 hover:text-white"
              }`}
            >
              {cat.name} ({cat.count})
            </button>
          ))}
        </div>
      </div>

      {/* Results List */}
      <div className="space-y-3">
        <p className="text-xs text-slate-400">
          Showing {Math.min(visibleCount, filtered.length)} of {filtered.length} matching routes
        </p>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filtered.slice(0, visibleCount).map((service) => (
            <div
              key={service.id}
              className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-white">
                        {service.name}
                      </h3>
                      {service.recommended && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                          <Sparkles className="h-2.5 w-2.5" />
                          Top Pick
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      {service.description}
                    </p>
                  </div>

                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      service.paymentStatus === "verified"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : service.paymentStatus === "available"
                        ? "bg-sky-500/15 text-sky-300"
                        : "bg-amber-500/15 text-amber-300"
                    }`}
                  >
                    {service.paymentStatus === "verified" && (
                      <CheckCircle2 className="h-3 w-3" />
                    )}
                    {service.paymentStatus === "available" && (
                      <Clock className="h-3 w-3" />
                    )}
                    {service.paymentStatus === "unavailable" && (
                      <AlertTriangle className="h-3 w-3" />
                    )}
                    {service.paymentStatus}
                  </span>
                </div>

                {service.note && service.paymentStatus !== "available" && (
                  <p className="mt-2.5 rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-[11px] leading-relaxed text-slate-300">
                    {service.note}
                  </p>
                )}
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-200">
                    {service.price}
                  </span>
                  <span className="rounded bg-slate-800/70 px-2 py-0.5 text-[11px] uppercase text-slate-400">
                    {service.category}
                  </span>
                </div>

                {service.docsUrl && (
                  <a
                    href={service.docsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300"
                  >
                    <span>Docs</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>

        {visibleCount < filtered.length && (
          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + 40)}
              className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-white hover:bg-slate-700"
            >
              Load more ({filtered.length - visibleCount} remaining)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}