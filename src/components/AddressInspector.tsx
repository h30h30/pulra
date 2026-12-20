"use client";

import { useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bot,
  ExternalLink,
  Search,
  Wallet,
  X,
} from "lucide-react";
import type { ParsedAgentPayment } from "@/lib/parser";
import type { StellarNetwork } from "@/lib/registry";
import CopyButton from "./CopyButton";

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
  onLookupChange?: (address: string, network: StellarNetwork) => void;
}

const SAMPLE_ADDRESSES: {
  label: string;
  address: string;
  network: StellarNetwork;
}[] = [
  {
    label: "Active Mainnet Agent",
    address: "GCEOU7BSH7RIVZXYQJUYBS76YCTNVB63XWZGT5ZNPWMJW6MUQKN2KX7C",
    network: "mainnet",
  },
  {
    label: "Agent402 Recipient",
    address: "GDNJXCKW7ZM7GEEVP674TWPU26YJNBQ2FI4ZIPRKTPTNUEJMDHFJWWRL",
    network: "mainnet",
  },
  {
    label: "MPP Router Pooled",
    address: "GDK3AVW3YE6UL3J4WLNKBMP65KSY32YPUKIOC6PXW65XJ3LEG3YIDXXB",
    network: "mainnet",
  },
  {
    label: "Smart Account Agent",
    address: "CAOW3BBP33DICDW4W5JI7C3JXO5K4P5SOKQMJURSHKDF6SCQ3PQB4UWK",
    network: "testnet",
  },
];

export default function AddressInspector({
  initialAddress,
  initialNetwork,
  onLookupChange,
}: Props) {
  const propKey = initialAddress
    ? `${initialNetwork}:${initialAddress.trim().toUpperCase()}`
    : "";

  const [draft, setDraft] = useState<{
    propKey: string;
    address: string;
    network: StellarNetwork;
  }>({
    propKey,
    address: initialAddress || "",
    network: initialNetwork,
  });

  const [activeQuery, setActiveQuery] = useState<{
    propKey: string;
    address: string;
    network: StellarNetwork;
    nonce: number;
  } | null>(
    initialAddress
      ? {
          propKey,
          address: initialAddress.trim().toUpperCase(),
          network: initialNetwork,
          nonce: 0,
        }
      : null
  );

  // Sync draft display when URL/prop target changes (derived during render, no effect setState)
  const address =
    draft.propKey === propKey ? draft.address : initialAddress || "";
  const network =
    draft.propKey === propKey ? draft.network : initialNetwork;

  const queryTarget =
    activeQuery && activeQuery.propKey === propKey
      ? activeQuery
      : initialAddress
        ? {
            propKey,
            address: initialAddress.trim().toUpperCase(),
            network: initialNetwork,
            nonce: 0,
          }
        : null;

  const queryAddress = queryTarget?.address ?? "";
  const queryNetwork = queryTarget?.network ?? initialNetwork;
  const queryNonce = queryTarget?.nonce ?? 0;
  const lookupKey = queryAddress
    ? `${queryNetwork}:${queryAddress}:${queryNonce}`
    : "";

  const [fetchState, setFetchState] = useState<{
    key: string;
    result: InspectResult | null;
    error: string | null;
  }>({ key: "", result: null, error: null });

  const trimmed = address.trim().toUpperCase();
  const looksInvalid =
    trimmed.length > 0 &&
    (trimmed.length !== 56 ||
      (!trimmed.startsWith("G") && !trimmed.startsWith("C")));

  // Fetch when URL/submitted target changes (no synchronous setState in effect)
  useEffect(() => {
    if (!queryAddress) return;
    let cancelled = false;

    fetch(
      `/api/inspect?network=${queryNetwork}&address=${encodeURIComponent(
        queryAddress
      )}`
    )
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || "Lookup failed");
        }
        return json as InspectResult;
      })
      .then((json) => {
        if (!cancelled) {
          setFetchState({ key: lookupKey, result: json, error: null });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setFetchState({
            key: lookupKey,
            result: null,
            error:
              err instanceof Error
                ? err.message
                : "Network error while inspecting address",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [lookupKey, queryNetwork, queryAddress]);

  const loading = Boolean(lookupKey) && fetchState.key !== lookupKey;
  const error =
    fetchState.key === lookupKey ? fetchState.error : null;
  const result =
    fetchState.key === lookupKey ? fetchState.result : null;

  function triggerLookup(targetAddr: string, targetNet: StellarNetwork) {
    const clean = targetAddr.trim().toUpperCase();
    if (!clean) return;
    const nextPropKey = `${targetNet}:${clean}`;
    setDraft({ propKey: nextPropKey, address: clean, network: targetNet });
    setActiveQuery((prev) => ({
      propKey: nextPropKey,
      address: clean,
      network: targetNet,
      nonce: (prev?.nonce ?? 0) + 1,
    }));
    onLookupChange?.(clean, targetNet);
  }

  return (
    <div className="space-y-6">
      <div className="panel-card rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Inspect Any Stellar Agent Wallet or Smart Account
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Paste a standard account (
            <code className="text-sky-600 dark:text-sky-300">G...</code>) or
            Soroban smart account (
            <code className="text-violet-600 dark:text-violet-300">C...</code>)
            to inspect live balances and matched x402 / MPP activity.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            triggerLookup(address, network);
          }}
          className="flex flex-wrap gap-2"
        >
          <select
            value={network}
            onChange={(e) =>
              setDraft({
                propKey,
                address,
                network: e.target.value as StellarNetwork,
              })
            }
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-sky-500/70 focus:outline-none dark:border-slate-800 dark:bg-slate-950/90 dark:text-white"
          >
            <option value="mainnet">Mainnet</option>
            <option value="testnet">Testnet</option>
          </select>

          <div className="relative flex-1 min-w-[240px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              value={address}
              onChange={(e) =>
                setDraft({
                  propKey,
                  address: e.target.value,
                  network,
                })
              }
              placeholder="G... or C... (56 characters)"
              className={`w-full rounded-xl border bg-white py-2 pl-9 pr-8 font-mono text-xs text-slate-900 placeholder-slate-400 transition focus:outline-none dark:bg-slate-950/90 dark:text-white dark:placeholder-slate-500 ${
                looksInvalid
                  ? "border-amber-500/60 focus:border-amber-500"
                  : "border-slate-200 focus:border-sky-500/70 dark:border-slate-800"
              }`}
            />
            {address && (
              <button
                type="button"
                onClick={() =>
                  setDraft({ propKey, address: "", network })
                }
                aria-label="Clear address"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-800 dark:text-slate-500 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={loading || !trimmed}
            className="rounded-xl bg-sky-600 px-5 py-2 text-xs font-semibold text-white transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            {loading ? "Inspecting..." : "Inspect"}
          </button>
        </form>

        {looksInvalid && (
          <p className="text-[11px] text-amber-700 dark:text-amber-300/90">
            Stellar addresses are 56 characters starting with{" "}
            <code className="font-mono">G</code> (account) or{" "}
            <code className="font-mono">C</code> (Soroban contract). Currently{" "}
            <span className="tabular-nums">{trimmed.length}</span> characters.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-3 dark:border-slate-800/60">
          <span className="text-[11px] text-slate-500">Quick examples:</span>
          {SAMPLE_ADDRESSES.map((sample) => (
            <button
              key={sample.address}
              type="button"
              onClick={() => triggerLookup(sample.address, sample.network)}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700 transition hover:border-sky-500/40 hover:text-slate-950 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-300 dark:hover:text-white"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  sample.network === "mainnet"
                    ? "bg-emerald-500 dark:bg-emerald-400"
                    : "bg-sky-500 dark:bg-sky-400"
                }`}
              />
              <span>{sample.label}</span>
              <span className="text-[10px] capitalize text-slate-400 dark:text-slate-500">
                ({sample.network})
              </span>
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {loading && (
        <div className="space-y-4">
          <div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white/70 dark:border-slate-800/80 dark:bg-slate-900/50" />
          <div className="h-60 animate-pulse rounded-2xl border border-slate-200 bg-white/70 dark:border-slate-800/80 dark:bg-slate-900/50" />
        </div>
      )}

      {!loading && result && (
        <div className="animate-panel-in space-y-4">
          <div className="panel-card rounded-2xl p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200">
                    {result.addressType === "contract" ? (
                      <Bot className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                    ) : (
                      <Wallet className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                    )}
                    {result.addressType === "contract"
                      ? "Smart Account / Contract"
                      : "Standard Stellar Account"}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider ${
                      result.network === "mainnet"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                    }`}
                  >
                    {result.network}
                  </span>
                  {result.label && (
                    <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-500/25 dark:text-emerald-300">
                      {result.label}
                    </span>
                  )}
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <p className="break-all font-mono text-xs text-slate-800 dark:text-slate-200">
                    {result.address}
                  </p>
                  <CopyButton
                    value={result.address}
                    label="Copy"
                    className="border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/70 dark:hover:border-slate-700"
                  />
                </div>
              </div>

              <a
                href={result.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-sky-500/40 hover:bg-slate-50 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <span>Open in Explorer</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-4 dark:border-slate-800/80 dark:bg-slate-950/60">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Live Balances
                </p>
                {result.balances.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    {result.addressType === "contract"
                      ? "Contract balances are stored in Soroban state"
                      : "No balances found"}
                  </p>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {result.balances.map((b) => (
                      <span
                        key={b.asset}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold tabular-nums text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                      >
                        {b.balance.toLocaleString("en-US", {
                          maximumFractionDigits: 4,
                        })}{" "}
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          {b.asset}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-4 dark:border-slate-800/80 dark:bg-slate-950/60">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Sent ({result.stats.sentCount} payments)
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {Object.keys(result.stats.sentByAsset).length === 0 ? (
                    <span className="font-mono text-xs text-slate-500">0</span>
                  ) : (
                    Object.entries(result.stats.sentByAsset).map(
                      ([asset, val]) => (
                        <span
                          key={asset}
                          className="rounded-lg bg-rose-500/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-rose-700 ring-1 ring-rose-500/20 dark:text-rose-300"
                        >
                          -{val} {asset}
                        </span>
                      )
                    )
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-4 dark:border-slate-800/80 dark:bg-slate-950/60">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Received ({result.stats.receivedCount} payments)
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {Object.keys(result.stats.receivedByAsset).length === 0 ? (
                    <span className="font-mono text-xs text-slate-500">0</span>
                  ) : (
                    Object.entries(result.stats.receivedByAsset).map(
                      ([asset, val]) => (
                        <span
                          key={asset}
                          className="rounded-lg bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-emerald-700 ring-1 ring-emerald-500/20 dark:text-emerald-300"
                        >
                          +{val} {asset}
                        </span>
                      )
                    )
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Matched Payments */}
          <div className="panel-card overflow-hidden rounded-2xl">
            <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800/80">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Matched Payments{" "}
                <span className="ml-1 rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {result.payments.length}
                </span>
              </h3>
            </div>
            {result.payments.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">
                No clean payments matched in the recent scan window.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800/60">
                {result.payments.map((p) => {
                  const isOut = p.from === result.address;
                  const counterparty = isOut ? p.to : p.from;
                  return (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs transition hover:bg-slate-100/70 dark:hover:bg-slate-800/30"
                    >
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ring-1 ${
                            isOut
                              ? "bg-rose-500/10 text-rose-700 ring-rose-500/20 dark:text-rose-300"
                              : "bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:text-emerald-300"
                          }`}
                        >
                          {isOut ? (
                            <ArrowUpRight className="h-3 w-3" />
                          ) : (
                            <ArrowDownLeft className="h-3 w-3" />
                          )}
                          {isOut ? "Sent" : "Received"}
                        </span>
                        <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
                          {p.amount} {p.asset}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {isOut ? "to" : "from"}{" "}
                          <button
                            type="button"
                            onClick={() =>
                              triggerLookup(counterparty, result.network)
                            }
                            className="font-mono text-sky-600 hover:underline dark:text-sky-300"
                            title={counterparty}
                          >
                            {isOut
                              ? p.toLabel ||
                                `${p.to.slice(0, 6)}...${p.to.slice(-5)}`
                              : `${p.from.slice(0, 6)}...${p.from.slice(-5)}`}
                          </button>
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-slate-500 dark:text-slate-400">
                        <span className="tabular-nums text-[11px]">
                          {new Date(p.timestamp).toLocaleString()}
                        </span>
                        <a
                          href={p.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-sky-600 hover:text-sky-700 hover:underline dark:text-sky-400 dark:hover:text-sky-300"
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

      {!loading && !result && !error && (
        <div className="panel-card rounded-2xl p-10 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950/80">
            <Search className="h-5 w-5 text-sky-600 dark:text-sky-400" />
          </div>
          <p className="mt-3 text-sm font-medium text-slate-900 dark:text-white">
            Ready to inspect an address
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Enter a Stellar wallet above or click one of the quick examples to
            load live on-chain data.
          </p>
        </div>
      )}
    </div>
  );
}
