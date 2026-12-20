"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Image from "next/image";
import {
  Activity,
  Check,
  ExternalLink,
  Info,
  Layers,
  Moon,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Sun,
  X,
} from "lucide-react";
import type { CatalogAnalytics } from "@/lib/catalog";
import type { TimeRangePreset } from "@/lib/analytics";
import type { PaymentsAnalytics } from "@/lib/parser";
import { getSourcesByNetwork, type StellarNetwork } from "@/lib/registry";
import { setThemeMode, useThemeMode } from "@/lib/theme";
import PaymentsOverview from "./PaymentsOverview";
import ServiceDirectory from "./ServiceDirectory";
import AddressInspector from "./AddressInspector";
import AgentSandbox from "./AgentSandbox";

type TabId = "pulse" | "services" | "inspector" | "sandbox";

const VALID_TABS: readonly TabId[] = ["pulse", "services", "inspector", "sandbox"];
const VALID_RANGES: readonly TimeRangePreset[] = [
  "24h",
  "7d",
  "30d",
  "60d",
  "90d",
  "all",
  "custom",
];

// External URL store so Back/Forward and initial shareable links stay in sync
// without calling setState synchronously inside useEffect.
const urlListeners = new Set<() => void>();

function notifyUrlListeners() {
  for (const listener of urlListeners) {
    listener();
  }
}

function subscribeUrl(callback: () => void) {
  urlListeners.add(callback);
  window.addEventListener("popstate", callback);
  return () => {
    urlListeners.delete(callback);
    window.removeEventListener("popstate", callback);
  };
}

function getClientSearch(): string {
  return window.location.search;
}

function getServerSearch(): string {
  return "";
}

function updateUrlParams(
  patch: Record<string, string | null | undefined>,
  mode: "push" | "replace" = "push"
) {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) {
    if (!v) params.delete(k);
    else params.set(k, v);
  }
  const qs = params.toString();
  const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
  if (nextUrl === `${window.location.pathname}${window.location.search}${window.location.hash}`) {
    return;
  }
  if (mode === "push") {
    window.history.pushState(null, "", nextUrl);
  } else {
    window.history.replaceState(null, "", nextUrl);
  }
  notifyUrlListeners();
}

export default function DashboardShell() {
  const theme = useThemeMode();
  const searchStr = useSyncExternalStore(
    subscribeUrl,
    getClientSearch,
    getServerSearch
  );

  const urlState = useMemo(() => {
    const params = new URLSearchParams(searchStr);
    const rawTab = params.get("tab") as TabId | null;
    const rawNet = params.get("network");
    const rawAddr = params.get("address")?.trim().toUpperCase() || null;
    const rawRange = params.get("range") as TimeRangePreset | null;

    const tab: TabId = rawTab && VALID_TABS.includes(rawTab) ? rawTab : "pulse";
    const network: StellarNetwork =
      rawNet === "testnet" || rawNet === "mainnet" ? rawNet : "mainnet";
    const range: TimeRangePreset | null =
      rawRange && VALID_RANGES.includes(rawRange) ? rawRange : null;

    return { tab, network, address: rawAddr, range };
  }, [searchStr]);

  const activeTab = urlState.tab;
  const network = urlState.network;

  const [includeSpam, setIncludeSpam] = useState(false);
  const [showMethodModal, setShowMethodModal] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const [paymentsRefreshTick, setPaymentsRefreshTick] = useState(0);
  const [paymentsState, setPaymentsState] = useState<{
    key: string;
    data: PaymentsAnalytics | null;
    error: string | null;
  }>({ key: "", data: null, error: null });

  const [catalogRefreshTick, setCatalogRefreshTick] = useState(0);
  const [catalogState, setCatalogState] = useState<{
    key: string;
    data: CatalogAnalytics | null;
    error: string | null;
  }>({ key: "", data: null, error: null });

  const paymentsReqKey = `${network}:${includeSpam}:${paymentsRefreshTick}`;
  const catalogReqKey = `catalog:${catalogRefreshTick}`;
  const lastPaymentsForceRef = useRef(0);
  const lastCatalogForceRef = useRef(0);

  // Fetch payments when network, spam filter, or manual refresh tick changes
  useEffect(() => {
    let cancelled = false;
    const forceRefresh = paymentsRefreshTick !== lastPaymentsForceRef.current;
    lastPaymentsForceRef.current = paymentsRefreshTick;

    const params = new URLSearchParams({
      network,
      includeSpam: String(includeSpam),
    });
    if (forceRefresh && paymentsRefreshTick > 0) {
      params.set("refresh", "true");
    }

    fetch(`/api/payments?${params.toString()}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to fetch payments");
        return json as PaymentsAnalytics;
      })
      .then((json) => {
        if (!cancelled) {
          setPaymentsState({ key: paymentsReqKey, data: json, error: null });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPaymentsState((prev) => ({
            key: paymentsReqKey,
            data: prev.data,
            error: err instanceof Error ? err.message : "Unknown error",
          }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [network, includeSpam, paymentsRefreshTick, paymentsReqKey]);

  // Lazily fetch catalog when opening Service Directory (or manually refreshing it)
  useEffect(() => {
    if (activeTab !== "services" && catalogRefreshTick === 0) return;
    if (catalogState.key === catalogReqKey) return;

    let cancelled = false;
    const forceRefresh = catalogRefreshTick !== lastCatalogForceRef.current;
    lastCatalogForceRef.current = catalogRefreshTick;

    const url =
      forceRefresh && catalogRefreshTick > 0
        ? "/api/catalog?refresh=true"
        : "/api/catalog";

    fetch(url)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to fetch catalog");
        return json as CatalogAnalytics;
      })
      .then((json) => {
        if (!cancelled) {
          setCatalogState({ key: catalogReqKey, data: json, error: null });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setCatalogState((prev) => ({
            key: catalogReqKey,
            data: prev.data,
            error: err instanceof Error ? err.message : "Unknown error",
          }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, catalogRefreshTick, catalogReqKey, catalogState.key]);

  // Close methodology modal on Escape
  useEffect(() => {
    if (!showMethodModal) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setShowMethodModal(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showMethodModal]);

  const handleSetTab = useCallback((tab: TabId) => {
    updateUrlParams(
      {
        tab,
        ...(tab !== "inspector" ? { address: null } : {}),
        ...(tab !== "pulse" ? { range: null } : {}),
      },
      "push"
    );
  }, []);

  const handleSetNetwork = useCallback((nextNet: StellarNetwork) => {
    updateUrlParams({ network: nextNet, range: null }, "push");
  }, []);

  const handleRangeChange = useCallback((nextRange: TimeRangePreset) => {
    updateUrlParams(
      { range: nextRange === "all" ? null : nextRange },
      "replace"
    );
  }, []);

  const handleInspectAddress = useCallback(
    (address: string, targetNet: StellarNetwork) => {
      updateUrlParams(
        {
          tab: "inspector",
          network: targetNet,
          address: address.trim().toUpperCase(),
          range: null,
        },
        "push"
      );
    },
    []
  );

  const handleInspectorLookupUrl = useCallback(
    (address: string, targetNet: StellarNetwork) => {
      updateUrlParams(
        {
          tab: "inspector",
          network: targetNet,
          address: address.trim().toUpperCase(),
        },
        "replace"
      );
    },
    []
  );

  async function handleCopyShareLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 1600);
    } catch {
      // Clipboard API may be unavailable
    }
  }

  const payments = paymentsState.data;
  const paymentsLoading = paymentsState.key !== paymentsReqKey;
  const paymentsError =
    paymentsState.key === paymentsReqKey ? paymentsState.error : null;

  const catalog = catalogState.data;
  const catalogLoading =
    activeTab === "services" && catalogState.key !== catalogReqKey;
  const catalogError =
    catalogState.key === catalogReqKey ? catalogState.error : null;

  const isSyncing = paymentsLoading || catalogLoading;
  const activeSources = getSourcesByNetwork(network);

  return (
    <div className="relative flex min-h-screen flex-col text-slate-900 dark:text-slate-100">
      {/* Subtle background grid overlay at top */}
      <div
        aria-hidden="true"
        className="bg-terminal-grid pointer-events-none absolute inset-x-0 top-0 h-[420px] [mask-image:linear-gradient(to_bottom,black,transparent)]"
      />

      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/80 backdrop-blur-xl transition-colors dark:border-slate-800/70 dark:bg-[#06090f]/80">
        {/* Thin syncing indicator bar */}
        {isSyncing && (
          <div className="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-slate-200 dark:bg-slate-900">
            <div className="h-full w-1/3 animate-pulse bg-gradient-to-r from-transparent via-sky-500 to-transparent dark:via-sky-400" />
          </div>
        )}

        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          {/* Brand */}
          <button
            type="button"
            onClick={() => handleSetTab("pulse")}
            className="flex items-center gap-3 text-left focus:outline-none"
          >
            <div className="relative">
              <Image
                src="/pulra-logo.jpg"
                alt="Pulra"
                width={38}
                height={38}
                priority
                className="h-9 w-9 shrink-0 rounded-xl object-cover shadow-md shadow-sky-500/10 ring-1 ring-slate-900/10 dark:ring-white/15"
              />
              <span
                className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-[#06090f] ${
                  network === "mainnet" ? "bg-emerald-500 dark:bg-emerald-400" : "bg-sky-500 dark:bg-sky-400"
                }`}
              />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
                  Pulra
                </h1>
                <span className="hidden rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-500 sm:inline-block dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-400">
                  Stellar Analytics
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                x402 &amp; MPP Agent Payment Intelligence
              </p>
            </div>
          </button>

          {/* Right Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Network Toggle */}
            <div
              role="group"
              aria-label="Stellar network selector"
              className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs shadow-inner dark:border-slate-800/90 dark:bg-slate-900/90"
            >
              <button
                type="button"
                onClick={() => handleSetNetwork("mainnet")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
                  network === "mainnet"
                    ? "bg-white text-emerald-700 shadow-sm ring-1 ring-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:shadow-none dark:ring-emerald-500/35"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    network === "mainnet"
                      ? "bg-emerald-500 dark:bg-emerald-400 dark:shadow-[0_0_8px_rgba(52,211,153,0.9)]"
                      : "bg-slate-400 dark:bg-slate-600"
                  }`}
                />
                Mainnet
              </button>
              <button
                type="button"
                onClick={() => handleSetNetwork("testnet")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
                  network === "testnet"
                    ? "bg-white text-sky-700 shadow-sm ring-1 ring-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300 dark:shadow-none dark:ring-sky-500/35"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    network === "testnet"
                      ? "bg-sky-500 dark:bg-sky-400 dark:shadow-[0_0_8px_rgba(56,189,248,0.9)]"
                      : "bg-slate-400 dark:bg-slate-600"
                  }`}
                />
                Testnet
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                if (activeTab === "services") {
                  setCatalogRefreshTick((n) => n + 1);
                } else {
                  setPaymentsRefreshTick((n) => n + 1);
                }
              }}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-800/90 dark:bg-slate-900/80 dark:text-slate-300 dark:shadow-none dark:hover:border-slate-700 dark:hover:bg-slate-800/90 dark:hover:text-white"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  isSyncing ? "animate-spin text-sky-500 dark:text-sky-400" : ""
                }`}
              />
              <span>{isSyncing ? "Syncing..." : "Refresh"}</span>
            </button>

            <button
              type="button"
              onClick={handleCopyShareLink}
              title="Copy shareable link to current view"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800/90 dark:bg-slate-900/80 dark:text-slate-300 dark:shadow-none dark:hover:border-slate-700 dark:hover:bg-slate-800/90 dark:hover:text-white"
            >
              {linkCopied ? (
                <Check className="h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400" />
              ) : (
                <Share2 className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              )}
              <span className="hidden md:inline">
                {linkCopied ? "Copied" : "Share"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowMethodModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800/90 dark:bg-slate-900/80 dark:text-slate-300 dark:shadow-none dark:hover:border-slate-700 dark:hover:bg-slate-800/90 dark:hover:text-white"
            >
              <Info className="h-3.5 w-3.5 text-sky-500 dark:text-sky-400" />
              <span className="hidden sm:inline">Methodology</span>
            </button>

            {/* Theme Toggle (Default: Dark) */}
            <button
              type="button"
              onClick={() => setThemeMode(theme === "dark" ? "light" : "dark")}
              title={
                theme === "dark"
                  ? "Switch to light mode"
                  : "Switch to dark mode"
              }
              aria-label={
                theme === "dark"
                  ? "Switch to light mode"
                  : "Switch to dark mode"
              }
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800/90 dark:bg-slate-900/80 dark:text-amber-300 dark:shadow-none dark:hover:border-slate-700 dark:hover:bg-slate-800/90"
            >
              {theme === "dark" ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-slate-700" />
              )}
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav
          aria-label="Primary sections"
          className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 sm:px-6"
        >
          {(
            [
              {
                id: "pulse" as const,
                label: "Live Payments",
                icon: Activity,
                badge: payments
                  ? `${payments.summary.cleanPaymentsCount.toLocaleString("en-US")}`
                  : null,
                badgeClass:
                  "bg-slate-200/80 text-slate-700 dark:bg-slate-800/90 dark:text-slate-300",
              },
              {
                id: "services" as const,
                label: "Service Directory",
                icon: Layers,
                badge: catalog ? `${catalog.summary.total}` : null,
                badgeClass:
                  "bg-slate-200/80 text-slate-700 dark:bg-slate-800/90 dark:text-slate-300",
              },
              {
                id: "inspector" as const,
                label: "Address Inspector",
                icon: Search,
                badge: null,
                badgeClass: "",
              },
              {
                id: "sandbox" as const,
                label: "Agent Sandbox",
                icon: ShieldCheck,
                badge: "Soroban",
                badgeClass:
                  "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/25 dark:text-emerald-300",
              },
            ]
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSetTab(tab.id)}
                className={`relative inline-flex shrink-0 items-center gap-2 px-4 py-2.5 text-xs font-medium transition ${
                  isActive
                    ? "text-slate-950 dark:text-white"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 ${
                    isActive
                      ? tab.id === "sandbox"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-sky-600 dark:text-sky-400"
                      : tab.id === "sandbox"
                        ? "text-emerald-600/70 dark:text-emerald-400/70"
                        : "text-slate-400 dark:text-slate-500"
                  }`}
                />
                <span>{tab.label}</span>
                {tab.badge && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium tabular-nums ${tab.badgeClass}`}
                  >
                    {tab.badge}
                  </span>
                )}
                {isActive && (
                  <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-t-full bg-gradient-to-r from-sky-500 via-cyan-500 to-emerald-500 dark:from-sky-400 dark:via-cyan-300 dark:to-emerald-400" />
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="relative z-10 mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        <div key={activeTab} className="animate-panel-in">
          {activeTab === "pulse" && (
            <PaymentsOverview
              data={payments}
              loading={paymentsLoading}
              error={paymentsError}
              includeSpam={includeSpam}
              onToggleSpam={setIncludeSpam}
              onInspectAddress={handleInspectAddress}
              urlRange={urlState.range}
              onRangeChange={handleRangeChange}
              theme={theme}
            />
          )}

          {activeTab === "services" && (
            <ServiceDirectory
              data={catalog}
              loading={catalogLoading}
              error={catalogError}
            />
          )}

          {activeTab === "inspector" && (
            <AddressInspector
              initialAddress={urlState.address ?? undefined}
              initialNetwork={network}
              onLookupChange={handleInspectorLookupUrl}
            />
          )}

          {activeTab === "sandbox" && (
            <AgentSandbox onInspectAddress={handleInspectAddress} />
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 mt-10 border-t border-slate-200/80 bg-white/50 dark:border-slate-800/70 dark:bg-[#06090f]/60">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 text-[11px] text-slate-500 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium text-slate-700 dark:text-slate-400">
              Pulra
            </span>
            <span>·</span>
            <span>
              Live data via Horizon{" "}
              <span className="capitalize text-slate-800 dark:text-slate-300">
                {network}
              </span>
            </span>
            {payments?.generatedAt && (
              <>
                <span>·</span>
                <span className="tabular-nums">
                  Updated{" "}
                  {new Date(payments.generatedAt).toLocaleTimeString("en-US", {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                    hour12: false,
                  })}
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setShowMethodModal(true)}
              className="transition hover:text-slate-900 dark:hover:text-slate-200"
            >
              Tracked Rails ({activeSources.length})
            </button>
            <a
              href={
                network === "mainnet"
                  ? "https://stellarchain.io"
                  : "https://stellar.expert/explorer/testnet"
              }
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 transition hover:text-slate-900 dark:hover:text-slate-200"
            >
              <span>Explorer</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </footer>

      {/* Methodology Modal */}
      {showMethodModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="methodology-title"
          onClick={() => setShowMethodModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm dark:bg-black/75"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-panel-in max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700/80 dark:bg-[#0b1120]"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800/80">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/10 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-sky-700 ring-1 ring-sky-500/20 dark:text-sky-300">
                  Methodology
                </span>
                <h2
                  id="methodology-title"
                  className="mt-2 text-base font-semibold text-slate-900 dark:text-white"
                >
                  How Pulra Tracks x402 &amp; MPP on Stellar
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowMethodModal(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800/80 dark:bg-slate-950/60">
                <p className="font-medium text-slate-900 dark:text-white">
                  Why generic explorers miss x402
                </p>
                <p className="mt-1 text-slate-600 dark:text-slate-400">
                  On Stellar, x402 and MPP payments settle as standard token
                  transfers (USDC or native XLM), so generic block explorers
                  cannot separate agent micropayments from ordinary transfers.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800/80 dark:bg-slate-950/60">
                <p className="font-medium text-slate-900 dark:text-white">
                  Effect-level parsing &amp; spam filtering
                </p>
                <p className="mt-1 text-slate-600 dark:text-slate-400">
                  For every transaction, the parser inspects Horizon effects to
                  resolve both standard accounts (
                  <code className="text-sky-600 dark:text-sky-300">G...</code>)
                  and Soroban Smart Accounts (
                  <code className="text-violet-600 dark:text-violet-300">
                    C...
                  </code>
                  ), deduplicates multi-signer facilitators, and filters
                  promotional XLM dust spam (&le; 0.0001 XLM).
                </p>
              </div>

              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Tracked Settlement Rails ({network})
                </p>
                <div className="space-y-2">
                  {activeSources.map((src) => (
                    <div
                      key={src.id}
                      className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800/80 dark:bg-slate-900/50"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-slate-900 dark:text-white">
                            {src.label}
                          </span>
                          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                            {src.role}
                          </span>
                          <span className="rounded bg-sky-500/10 px-1.5 py-0.5 text-[10px] uppercase text-sky-700 dark:text-sky-300">
                            {src.protocol}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                          {src.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setShowMethodModal(false);
                          handleInspectAddress(src.address, src.network);
                        }}
                        className="shrink-0 rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-[10px] text-sky-700 transition hover:border-sky-500/60 dark:border-slate-700/80 dark:bg-slate-950 dark:text-sky-300 dark:hover:text-sky-200"
                      >
                        {src.address.slice(0, 5)}...{src.address.slice(-4)}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
