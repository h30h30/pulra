"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import {
  Activity,
  Info,
  Layers,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import type { CatalogAnalytics } from "@/lib/catalog";
import type { PaymentsAnalytics } from "@/lib/parser";
import type { StellarNetwork } from "@/lib/registry";
import PaymentsOverview from "./PaymentsOverview";
import ServiceDirectory from "./ServiceDirectory";
import AddressInspector from "./AddressInspector";
import AgentSandbox from "./AgentSandbox";

type TabId = "pulse" | "services" | "inspector" | "sandbox";

export default function DashboardShell() {
  const [activeTab, setActiveTab] = useState<TabId>("pulse");
  const [network, setNetwork] = useState<StellarNetwork>("mainnet");
  const [includeSpam, setIncludeSpam] = useState(false);
  const [showMethodModal, setShowMethodModal] = useState(false);

  const [payments, setPayments] = useState<PaymentsAnalytics | null>(null);
  const [paymentsLoading, setPaymentsLoading] = useState(true);
  const [paymentsError, setPaymentsError] = useState<string | null>(null);

  const [catalog, setCatalog] = useState<CatalogAnalytics | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [inspectTarget, setInspectTarget] = useState<{
    address: string;
    network: StellarNetwork;
  } | null>(null);

  const loadPayments = useCallback(
    async (forceRefresh = false) => {
      setPaymentsLoading(true);
      setPaymentsError(null);
      try {
        const params = new URLSearchParams({
          network,
          includeSpam: String(includeSpam),
        });
        if (forceRefresh) params.set("refresh", "true");

        const res = await fetch(`/api/payments?${params.toString()}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to fetch payments");
        setPayments(json as PaymentsAnalytics);
      } catch (err) {
        setPaymentsError(err instanceof Error ? err.message : "Unknown error");
      } finally {
        setPaymentsLoading(false);
      }
    },
    [network, includeSpam]
  );

  const loadCatalog = useCallback(async (forceRefresh = false) => {
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const url = forceRefresh ? "/api/catalog?refresh=true" : "/api/catalog";
      const res = await fetch(url);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to fetch catalog");
      setCatalog(json as CatalogAnalytics);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPayments(false);
  }, [loadPayments]);

  useEffect(() => {
    if (activeTab === "services" && !catalog && !catalogLoading) {
      loadCatalog(false);
    }
  }, [activeTab, catalog, catalogLoading, loadCatalog]);

  function handleInspectAddress(address: string, targetNet: StellarNetwork) {
    setInspectTarget({ address, network: targetNet });
    setActiveTab("inspector");
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Header */}
      <header className="sticky top-0 z-20 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Image
              src="/pulra-logo.jpg"
              alt="Pulra"
              width={38}
              height={38}
              priority
              className="h-9 w-9 shrink-0 rounded-xl object-cover ring-1 ring-white/15"
            />
            <div>
              <h1 className="text-base font-bold tracking-tight text-white">
                Pulra
              </h1>
              <p className="text-xs text-slate-400">
                Live x402 &amp; MPP Agent Payment Analytics on Stellar
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Network Toggle */}
            <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setNetwork("mainnet")}
                className={`rounded-md px-3 py-1.5 font-medium transition ${
                  network === "mainnet"
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Mainnet
              </button>
              <button
                type="button"
                onClick={() => setNetwork("testnet")}
                className={`rounded-md px-3 py-1.5 font-medium transition ${
                  network === "testnet"
                    ? "bg-sky-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Testnet
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                if (activeTab === "services") loadCatalog(true);
                else loadPayments(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  paymentsLoading || catalogLoading ? "animate-spin" : ""
                }`}
              />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => setShowMethodModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <Info className="h-3.5 w-3.5 text-sky-400" />
              <span>How it works</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab("pulse")}
            className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-medium transition ${
              activeTab === "pulse"
                ? "border-sky-400 text-white"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            <span>Live Payments</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("services")}
            className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-medium transition ${
              activeTab === "services"
                ? "border-sky-400 text-white"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Service Directory</span>
            {catalog && (
              <span className="rounded-full bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                {catalog.summary.total}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("inspector")}
            className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-medium transition ${
              activeTab === "inspector"
                ? "border-sky-400 text-white"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Search className="h-3.5 w-3.5" />
            <span>Address Inspector</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("sandbox")}
            className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-medium transition ${
              activeTab === "sandbox"
                ? "border-sky-400 text-white"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span>Agent Sandbox</span>
            <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
              Soroban
            </span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {activeTab === "pulse" && (
          <PaymentsOverview
            data={payments}
            loading={paymentsLoading}
            error={paymentsError}
            includeSpam={includeSpam}
            onToggleSpam={setIncludeSpam}
            onInspectAddress={handleInspectAddress}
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
            initialAddress={inspectTarget?.address}
            initialNetwork={inspectTarget?.network ?? network}
          />
        )}

        {activeTab === "sandbox" && (
          <AgentSandbox onInspectAddress={handleInspectAddress} />
        )}
      </main>

      {/* Methodology Modal */}
      {showMethodModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                How Pulra Tracks x402 &amp; MPP
              </h2>
              <button
                type="button"
                onClick={() => setShowMethodModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-300">
              <p>
                On Stellar, standard x402 and MPP payments settle as regular token transfers
                (such as USDC or native XLM), so generic block explorers cannot separate them
                from ordinary transfers.
              </p>
              <p>
                This dashboard tracks verified settlement rails directly from Horizon: known
                fee-sponsored facilitators (such as x402.org on Testnet) and live MPP Router
                direct and pooled settlement operators on Mainnet (MPP Router, Agent402,
                Creit Tech Indexer, and Mercury Data).
              </p>
              <p>
                For every transaction, the parser inspects Horizon effects to resolve both
                standard accounts (G...) and Soroban Smart Accounts (C...), deduplicates
                multi-signer facilitators, and filters out promotional XLM dust spam
                (&le; 0.0001 XLM).
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
