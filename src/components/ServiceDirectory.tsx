"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type { CatalogAnalytics } from "@/lib/catalog";

interface Props {
  data: CatalogAnalytics | null;
  loading: boolean;
  error: string | null;
}

type StatusFilter = "all" | "verified" | "available" | "unavailable";

export default function ServiceDirectory({ data, loading, error }: Props) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("verified");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [visibleCount, setVisibleCount] = useState(40);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.services.filter((s) => {
      if (statusFilter !== "all" && s.paymentStatus !== statusFilter)
        return false;
      if (categoryFilter !== "all" && s.category !== categoryFilter)
        return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.provider.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
      );
    });
  }, [data, search, statusFilter, categoryFilter]);

  function resetFilters() {
    setSearch("");
    setStatusFilter("all");
    setCategoryFilter("all");
    setVisibleCount(40);
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-700 dark:text-rose-200">
        Failed to load service catalog: {error}
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white/70 dark:border-slate-800/80 dark:bg-slate-900/50"
            />
          ))}
        </div>
        <div className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white/70 dark:border-slate-800/80 dark:bg-slate-900/50" />
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white/70 dark:border-slate-800/80 dark:bg-slate-900/50"
            />
          ))}
        </div>
      </div>
    );
  }

  if (!data) return null;

  const statusMeta: {
    id: StatusFilter;
    label: string;
    count: number;
  }[] = [
    { id: "verified", label: "Verified", count: data.summary.verified },
    {
      id: "available",
      label: "Available",
      count: data.summary.availableUnverified,
    },
    { id: "unavailable", label: "Unavailable", count: data.summary.unavailable },
    { id: "all", label: "All", count: data.summary.total },
  ];

  return (
    <div
      className={`space-y-6 transition-opacity duration-200 ${
        loading ? "opacity-75" : "opacity-100"
      }`}
    >
      {/* Clickable Health Summary Cards */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setStatusFilter("all");
            setVisibleCount(40);
          }}
          className={`panel-card panel-card-interactive rounded-2xl p-4 text-left ${
            statusFilter === "all"
              ? "ring-1 ring-slate-400/60 dark:ring-slate-400/50"
              : ""
          }`}
        >
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Total Listed Routes
          </p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
            {data.summary.total.toLocaleString("en-US")}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Live from MPP Router Mainnet
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter("verified");
            setVisibleCount(40);
          }}
          className={`rounded-2xl border bg-emerald-500/[0.05] p-4 text-left transition hover:border-emerald-500/45 ${
            statusFilter === "verified"
              ? "border-emerald-500/50 ring-1 ring-emerald-500/30"
              : "border-emerald-500/25 dark:border-emerald-500/20"
          }`}
        >
          <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
            End-to-End Verified
          </p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400">
            {data.summary.verified.toLocaleString("en-US")}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Tested with real Stellar USDC calls
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter("available");
            setVisibleCount(40);
          }}
          className={`rounded-2xl border bg-sky-500/[0.05] p-4 text-left transition hover:border-sky-500/45 ${
            statusFilter === "available"
              ? "border-sky-500/50 ring-1 ring-sky-500/30"
              : "border-sky-500/25 dark:border-sky-500/20"
          }`}
        >
          <p className="text-[11px] font-medium text-sky-700 dark:text-sky-300">
            Payable (Unprobed)
          </p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-sky-600 dark:text-sky-400">
            {data.summary.availableUnverified.toLocaleString("en-US")}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Accepts x402 / MPP payments
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter("unavailable");
            setVisibleCount(40);
          }}
          className={`rounded-2xl border bg-amber-500/[0.06] p-4 text-left transition hover:border-amber-500/45 ${
            statusFilter === "unavailable"
              ? "border-amber-500/50 ring-1 ring-amber-500/30"
              : "border-amber-500/25 dark:border-amber-500/20"
          }`}
        >
          <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
            Unavailable / Degraded
          </p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-amber-600 dark:text-amber-400">
            {data.summary.unavailable.toLocaleString("en-US")}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Delisted or awaiting upstream fix
          </p>
        </button>
      </div>

      {/* Filters */}
      <div className="panel-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleCount(40);
              }}
              placeholder="Search providers (OpenAI, Anthropic, fal.ai, Firecrawl, CoinGecko...)"
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-8 text-xs text-slate-900 placeholder-slate-400 transition focus:border-sky-500/70 focus:outline-none dark:border-slate-800 dark:bg-slate-950/90 dark:text-white dark:placeholder-slate-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setVisibleCount(40);
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-800 dark:text-slate-500 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="inline-flex flex-wrap items-center gap-0.5 rounded-xl border border-slate-200 bg-slate-100/90 p-0.5 dark:border-slate-800/90 dark:bg-slate-950/80">
            {statusMeta.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  setStatusFilter(st.id);
                  setVisibleCount(40);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  statusFilter === st.id
                    ? "bg-white text-sky-700 shadow-sm ring-1 ring-sky-500/30 dark:bg-sky-500/20 dark:text-sky-200 dark:shadow-none dark:ring-sky-500/35"
                    : "text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-200"
                }`}
              >
                <span>{st.label}</span>
                <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] tabular-nums text-slate-600 dark:bg-slate-900/90 dark:text-slate-400">
                  {st.count}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-3 dark:border-slate-800/60">
          <button
            type="button"
            onClick={() => {
              setCategoryFilter("all");
              setVisibleCount(40);
            }}
            className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
              categoryFilter === "all"
                ? "bg-slate-900 text-white dark:bg-slate-200 dark:text-slate-950"
                : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-white"
            }`}
          >
            All categories
          </button>
          {data.categories.map((cat) => (
            <button
              key={cat.name}
              type="button"
              onClick={() => {
                setCategoryFilter(cat.name);
                setVisibleCount(40);
              }}
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium capitalize transition ${
                categoryFilter === cat.name
                  ? "bg-slate-900 text-white dark:bg-slate-200 dark:text-slate-950"
                  : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-white"
              }`}
            >
              {cat.name}{" "}
              <span className="opacity-70 tabular-nums">({cat.count})</span>
            </button>
          ))}
        </div>
      </div>

      {/* Results List */}
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="tabular-nums">
            Showing{" "}
            <span className="font-medium text-slate-800 dark:text-slate-200">
              {Math.min(visibleCount, filtered.length)}
            </span>{" "}
            of{" "}
            <span className="font-medium text-slate-800 dark:text-slate-200">
              {filtered.length}
            </span>{" "}
            matching routes
          </span>
          {(search ||
            categoryFilter !== "all" ||
            statusFilter !== "verified") && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-sky-600 hover:text-sky-700 hover:underline dark:text-sky-400 dark:hover:text-sky-300"
            >
              Reset filters
            </button>
          )}
        </div>

        {filtered.length === 0 ? (
          <div className="panel-card rounded-2xl p-10 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-200">
              No matching service routes found
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Try adjusting your search term, status, or category filter.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
            >
              Show all routes
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {filtered.slice(0, visibleCount).map((service) => (
              <div
                key={service.id}
                className="panel-card panel-card-interactive flex flex-col justify-between rounded-2xl p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                          {service.name}
                        </h3>
                        {service.recommended && (
                          <span className="inline-flex items-center gap-0.5 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 ring-1 ring-emerald-500/25 dark:text-emerald-300">
                            <Sparkles className="h-2.5 w-2.5" />
                            Top Pick
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {service.description}
                      </p>
                    </div>

                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ring-1 ${
                        service.paymentStatus === "verified"
                          ? "bg-emerald-500/10 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300"
                          : service.paymentStatus === "available"
                            ? "bg-sky-500/10 text-sky-700 ring-sky-500/25 dark:text-sky-300"
                            : "bg-amber-500/10 text-amber-800 ring-amber-500/25 dark:text-amber-300"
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
                    <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[11px] leading-relaxed text-slate-600 dark:border-slate-800/80 dark:bg-slate-950/70 dark:text-slate-300">
                      {service.note}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-200/80 pt-3 text-xs dark:border-slate-800/70">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-slate-800 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-100">
                      {service.price}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                      {service.category}
                    </span>
                  </div>

                  {service.docsUrl && (
                    <a
                      href={service.docsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-sky-600 transition hover:text-sky-700 dark:text-sky-400 dark:hover:text-sky-300"
                    >
                      <span>Docs</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {visibleCount < filtered.length && (
          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + 40)}
              className="rounded-xl border border-slate-300 bg-white px-5 py-2 text-xs font-medium text-slate-800 transition hover:border-sky-500/50 hover:bg-slate-50 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              Load more ({filtered.length - visibleCount} remaining)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
