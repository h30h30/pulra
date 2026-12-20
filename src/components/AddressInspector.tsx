"use client";

import { useEffect, useState } from "react";
import { Bot, ExternalLink, Search, Wallet } from "lucide-react";
import type { ParsedAgentPayment } from "@/lib/parser";
import type { StellarNetwork } from "@/lib/registry";

interface InspectResult {
  address: string;
  addressType: "account" | "contract";
  label: string | null;
  network: StellarNetwork;
  explorerUrl: string;
  balances: { asset: string; balance: number }[];
  stats: {
    totalMatchedPayments: number;
    sentCount: number;
    receivedCount: number;
    sentByAsset: Record<string, number>;
    receivedByAsset: Record<string, number>;
  };
  payments: ParsedAgentPayment[];
}

interface Props {
  initialAddress?: string;
  initialNetwork: StellarNetwork;
}

const SAMPLE_ADDRESSES: { label: string; address: string; network: StellarNetwork }[] = [
  {
    label: "Active Mainnet Agent",
    address: "GCEOU7BSH7RIVZXYQJUYBS76YCTNVB63XWZGT5ZNPWMJW6MUQKN2KX7C",
    network: "mainnet",
  },
  {
    label: "Agent402 Recipient (Mainnet)",
    address: "GDNJXCKW7ZM7GEEVP674TWPU26YJNBQ2FI4ZIPRKTPTNUEJMDHFJWWRL",
    network: "mainnet",
  },
  {
    label: "MPP Router Pooled (Mainnet)",
    address: "GDK3AVW3YE6UL3J4WLNKBMP65KSY32YPUKIOC6PXW65XJ3LEG3YIDXXB",
    network: "mainnet",
  },
  {
    label: "Smart Account Agent (Testnet)",
    address: "CAOW3BBP33DICDW4W5JI7C3JXO5K4P5SOKQMJURSHKDF6SCQ3PQB4UWK",
    network: "testnet",
  },
];

export default function AddressInspector({ initialAddress, initialNetwork }: Props) {
  const [address, setAddress] = useState(initialAddress || "");
  const [network, setNetwork] = useState<StellarNetwork>(initialNetwork);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<InspectResult | null>(null);

  async function runLookup(targetAddr: string, targetNet: StellarNetwork) {
    const clean = targetAddr.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/inspect?network=${targetNet}&address=${encodeURIComponent(clean)}`
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Lookup failed");
        setResult(null);
      } else {
        setResult(json as InspectResult);
      }
    } catch {
      setError("Network error while inspecting address");
      setResult(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (initialAddress) {
      setAddress(initialAddress);
      setNetwork(initialNetwork);
      runLookup(initialAddress, initialNetwork);
    }
  }, [initialAddress, initialNetwork]);

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-white">
            Inspect Any Stellar Agent Wallet or Smart Account
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Paste a standard account (G...) or Soroban smart account (C...) to see balances and matched x402 / MPP activity.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runLookup(address, network);
          }}
          className="flex flex-wrap gap-2"
        >
          <select
            value={network}
            onChange={(e) => setNetwork(e.target.value as StellarNetwork)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
          >
            <option value="mainnet">Mainnet</option>
            <option value="testnet">Testnet</option>
          </select>

          <div className="relative flex-1 min-w-[240px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="G... or C... (56 characters)"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 font-mono text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-60"
          >
            {loading ? "Inspecting..." : "Inspect"}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-slate-500">Quick examples:</span>
          {SAMPLE_ADDRESSES.map((sample) => (
            <button
              key={sample.address}
              type="button"
              onClick={() => {
                setAddress(sample.address);
                setNetwork(sample.network);
                runLookup(sample.address, sample.network);
              }}
              className="rounded-full border border-slate-700 bg-slate-800/70 px-2.5 py-1 text-[11px] text-slate-300 hover:border-sky-500/50 hover:text-white"
            >
              {sample.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-200">
                    {result.addressType === "contract" ? (
                      <Bot className="h-3 w-3 text-violet-400" />
                    ) : (
                      <Wallet className="h-3 w-3 text-sky-400" />
                    )}
                    {result.addressType === "contract"
                      ? "Smart Account / Contract"
                      : "Standard Stellar Account"}
                  </span>
                  {result.label && (
                    <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                      {result.label}
                    </span>
                  )}
                </div>
                <p className="mt-2 break-all font-mono text-xs text-slate-300">
                  {result.address}
                </p>
              </div>

              <a
                href={result.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
              >
                <span>Open in Explorer</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
                <p className="text-[11px] text-slate-400">Live Balances</p>
                {result.balances.length === 0 ? (
                  <p className="mt-1 text-xs text-slate-500">
                    {result.addressType === "contract"
                      ? "Contract balances are stored in Soroban state"
                      : "No balances found"}
                  </p>
                ) : (
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {result.balances.map((b) => (
                      <span
                        key={b.asset}
                        className="rounded bg-slate-800 px-2 py-0.5 text-xs font-semibold text-white"
                      >
                        {b.balance.toLocaleString("en-US", { maximumFractionDigits: 4 })}{" "}
                        <span className="font-normal text-slate-400">{b.asset}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
                <p className="text-[11px] text-slate-400">
                  Sent ({result.stats.sentCount} payments)
                </p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {Object.keys(result.stats.sentByAsset).length === 0 ? (
                    <span className="text-xs text-slate-500">0</span>
                  ) : (
                    Object.entries(result.stats.sentByAsset).map(([asset, val]) => (
                      <span
                        key={asset}
                        className="rounded bg-rose-500/10 px-2 py-0.5 text-xs font-semibold text-rose-300"
                      >
                        -{val} {asset}
                      </span>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
                <p className="text-[11px] text-slate-400">
                  Received ({result.stats.receivedCount} payments)
                </p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {Object.keys(result.stats.receivedByAsset).length === 0 ? (
                    <span className="text-xs text-slate-500">0</span>
                  ) : (
                    Object.entries(result.stats.receivedByAsset).map(([asset, val]) => (
                      <span
                        key={asset}
                        className="rounded bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-300"
                      >
                        +{val} {asset}
                      </span>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Matched Payments */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/70">
            <div className="border-b border-slate-800 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-white">
                Matched Payments ({result.payments.length})
              </h3>
            </div>
            {result.payments.length === 0 ? (
              <p className="p-5 text-xs text-slate-400">
                No clean payments matched in the recent scan window.
              </p>
            ) : (
              <div className="divide-y divide-slate-800/70">
                {result.payments.map((p) => {
                  const isOut = p.from === result.address;
                  return (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            isOut
                              ? "bg-rose-500/15 text-rose-300"
                              : "bg-emerald-500/15 text-emerald-300"
                          }`}
                        >
                          {isOut ? "Sent" : "Received"}
                        </span>
                        <span className="font-semibold text-white">
                          {p.amount} {p.asset}
                        </span>
                        <span className="text-slate-400">
                          {isOut ? "to" : "from"}{" "}
                          <span className="font-mono text-slate-200">
                            {isOut
                              ? p.toLabel || `${p.to.slice(0, 6)}...${p.to.slice(-5)}`
                              : `${p.from.slice(0, 6)}...${p.from.slice(-5)}`}
                          </span>
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-slate-400">
                        <span>{new Date(p.timestamp).toLocaleString()}</span>
                        <a
                          href={p.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-sky-400 hover:underline"
                        >
                          <span>Tx</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}