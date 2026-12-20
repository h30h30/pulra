export type StellarNetwork = "mainnet" | "testnet";

export interface TrackedSource {
  id: string;
  label: string;
  role: "facilitator" | "operator" | "router";
  network: StellarNetwork;
  address: string;
  protocol: "x402" | "mpp" | "both";
  description: string;
}

export const PULRA_SANDBOX_CONTRACT_ID =
  "CCML3DSGHDUN72V3LTFX57B4KNYZKQQZQNSWFPO6BRL62RSKYW4O3DH2";

export const PULRA_SANDBOX_TREASURY =
  "GBP5MYUDCVQ67SQ3HHZ3ZSAYJPKCPXUN7RGQGCP5ELF3BIQEZ4Q7DWQT";

export const HORIZON_URLS: Record<StellarNetwork, string> = {
  mainnet: "https://horizon.stellar.org",
  testnet: "https://horizon-testnet.stellar.org",
};

export const EXPLORER_TX_URLS: Record<StellarNetwork, string> = {
  mainnet: "https://stellarchain.io/transactions/",
  testnet: "https://stellar.expert/explorer/testnet/tx/",
};

export const EXPLORER_ACCOUNT_URLS: Record<StellarNetwork, string> = {
  mainnet: "https://stellarchain.io/accounts/",
  testnet: "https://stellar.expert/explorer/testnet/account/",
};

export const TRACKED_SOURCES: TrackedSource[] = [
  {
    id: "mpp-router-pooled",
    label: "MPP Router (Pooled)",
    role: "router",
    network: "mainnet",
    address: "GDK3AVW3YE6UL3J4WLNKBMP65KSY32YPUKIOC6PXW65XJ3LEG3YIDXXB",
    protocol: "both",
    description: "Primary pooled settlement wallet for 450+ MPP & x402 API routes",
  },
  {
    id: "agent402-tools",
    label: "Agent402",
    role: "operator",
    network: "mainnet",
    address: "GDNJXCKW7ZM7GEEVP674TWPU26YJNBQ2FI4ZIPRKTPTNUEJMDHFJWWRL",
    protocol: "both",
    description: "Direct-settlement operator for Agent402 endpoints",
  },
  {
    id: "creit-tech-indexer",
    label: "Stellar Indexer (Creit Tech)",
    role: "operator",
    network: "mainnet",
    address: "GDMBDCDO4E77BUX3U6MKUQLPCDOWRKREUDWB54WIATV3LFFQMI2AZ6BT",
    protocol: "both",
    description: "Direct-settlement Stellar indexer API operator",
  },
  {
    id: "x402-org-signer-1",
    label: "x402.org Facilitator",
    role: "facilitator",
    network: "testnet",
    address: "GC6CSXBV4C6RL3HEDTW57KXYXSSXKAWKGYDEOSATXM3XNKXSR2VRYN3K",
    protocol: "x402",
    description: "Coinbase / x402.org fee-sponsored facilitator signer #1",
  },
  {
    id: "x402-org-signer-2",
    label: "x402.org Facilitator",
    role: "facilitator",
    network: "testnet",
    address: "GC5OLUZ4WANPN6VT7YGTK2SRMZG762KOVKJXHWIO4K57UBASO2FMNRET",
    protocol: "x402",
    description: "Coinbase / x402.org fee-sponsored facilitator signer #2",
  },
  {
    id: "pulra-soroban-sandbox",
    label: "Pulra Guard Sandbox",
    role: "operator",
    network: "testnet",
    address: PULRA_SANDBOX_TREASURY,
    protocol: "x402",
    description: "Pulra on-chain Soroban spending-guard x402 sandbox treasury",
  },
  {
    id: "mercury-data",
    label: "Mercury Data",
    role: "operator",
    network: "mainnet",
    address: "GC5KJLF3UOKRWWWQCRGNXP4A3CFBNUD6ZQFVSJNBA4UVNICZXPBLMHC3",
    protocol: "both",
    description: "Direct-settlement Soroban events & historical tx indexer",
  },
];

export function getSourcesByNetwork(network: StellarNetwork): TrackedSource[] {
  return TRACKED_SOURCES.filter((s) => s.network === network);
}

export function resolveAddressLabel(address: string): string | null {
  if (address === PULRA_SANDBOX_CONTRACT_ID) return "Pulra Guard Contract";
  const found = TRACKED_SOURCES.find((s) => s.address === address);
  return found ? found.label : null;
}
