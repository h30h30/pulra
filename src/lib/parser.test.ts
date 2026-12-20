import { describe, expect, it } from "vitest";
import {
  buildPaymentsAnalytics,
  extractPaymentFromEffects,
  type HorizonEffect,
} from "./parser";

const BASE_META = {
  txHash: "abc123def456",
  network: "testnet" as const,
  sourceId: "pulra-soroban-sandbox",
  sourceLabel: "Pulra Guard Sandbox",
  protocol: "x402" as const,
};

const FRIENDBOT = "GAIH3ULLFQ4DGSECF2AR555KZ4KNDGEKN4AFI4SU2M7B43MGK3QJZNSR";
const TREASURY = "GBP5MYUDCVQ67SQ3HHZ3ZSAYJPKCPXUN7RGQGCP5ELF3BIQEZ4Q7DWQT";

describe("extractPaymentFromEffects", () => {
  it("matches native XLM debit and credit effects", () => {
    const effects: HorizonEffect[] = [
      {
        id: "1",
        type: "account_debited",
        created_at: "2026-12-20T10:00:00Z",
        account: "GAGENT111",
        asset_type: "native",
        amount: "0.5000000",
      },
      {
        id: "2",
        type: "account_credited",
        created_at: "2026-12-20T10:00:00Z",
        account: TREASURY,
        asset_type: "native",
        amount: "0.5000000",
      },
    ];

    const parsed = extractPaymentFromEffects(effects, BASE_META);
    expect(parsed).not.toBeNull();
    expect(parsed?.amount).toBe(0.5);
    expect(parsed?.asset).toBe("XLM");
    expect(parsed?.fromType).toBe("account");
    expect(parsed?.toLabel).toBe("Pulra Guard Sandbox");
    expect(parsed?.isSpam).toBe(false);
    expect(parsed?.explorerUrl).toContain("stellar.expert/explorer/testnet/tx/abc123def456");
  });

  it("identifies Soroban Smart Account payers", () => {
    const effects: HorizonEffect[] = [
      {
        id: "1",
        type: "contract_debited",
        created_at: "2026-12-20T10:05:00Z",
        contract: "CSMART111",
        asset_type: "credit_alphanum4",
        asset_code: "USDC",
        amount: "0.0500000",
      },
      {
        id: "2",
        type: "account_credited",
        created_at: "2026-12-20T10:05:00Z",
        account: "GDK3AVW3YE6UL3J4WLNKBMP65KSY32YPUKIOC6PXW65XJ3LEG3YIDXXB",
        asset_type: "credit_alphanum4",
        asset_code: "USDC",
        amount: "0.0500000",
      },
    ];

    const parsed = extractPaymentFromEffects(effects, {
      ...BASE_META,
      network: "mainnet",
      sourceLabel: "MPP Router (Pooled)",
    });

    expect(parsed?.fromType).toBe("contract");
    expect(parsed?.from).toBe("CSMART111");
    expect(parsed?.asset).toBe("USDC");
    expect(parsed?.explorerUrl).toContain("stellarchain.io/transactions/abc123def456");
  });

  it("excludes Testnet Friendbot funding and self-transfers", () => {
    const friendbotEffects: HorizonEffect[] = [
      {
        id: "1",
        type: "account_debited",
        created_at: "2026-12-20T09:00:00Z",
        account: FRIENDBOT,
        asset_type: "native",
        amount: "10000.0000000",
      },
      {
        id: "2",
        type: "account_credited",
        created_at: "2026-12-20T09:00:00Z",
        account: "GAGENT111",
        asset_type: "native",
        amount: "10000.0000000",
      },
    ];
    expect(extractPaymentFromEffects(friendbotEffects, BASE_META)).toBeNull();

    const selfEffects: HorizonEffect[] = [
      {
        id: "1",
        type: "account_debited",
        created_at: "2026-12-20T09:01:00Z",
        account: "GAGENT111",
        asset_type: "native",
        amount: "1.0000000",
      },
      {
        id: "2",
        type: "account_credited",
        created_at: "2026-12-20T09:01:00Z",
        account: "GAGENT111",
        asset_type: "native",
        amount: "1.0000000",
      },
    ];
    expect(extractPaymentFromEffects(selfEffects, BASE_META)).toBeNull();
  });

  it("flags XLM dust spam (<= 0.0001) and filters it in analytics", () => {
    const dustEffects: HorizonEffect[] = [
      {
        id: "1",
        type: "account_debited",
        created_at: "2026-12-20T10:00:00Z",
        account: "GSPAM",
        asset_type: "native",
        amount: "0.0000001",
      },
      {
        id: "2",
        type: "account_credited",
        created_at: "2026-12-20T10:00:00Z",
        account: TREASURY,
        asset_type: "native",
        amount: "0.0000001",
      },
    ];

    const cleanEffects: HorizonEffect[] = [
      {
        id: "3",
        type: "account_debited",
        created_at: "2026-12-20T10:10:00Z",
        account: "GAGENT111",
        asset_type: "native",
        amount: "1.5000000",
      },
      {
        id: "4",
        type: "account_credited",
        created_at: "2026-12-20T10:10:00Z",
        account: TREASURY,
        asset_type: "native",
        amount: "1.5000000",
      },
    ];

    const dust = extractPaymentFromEffects(dustEffects, { ...BASE_META, txHash: "tx-dust" })!;
    const clean = extractPaymentFromEffects(cleanEffects, { ...BASE_META, txHash: "tx-clean" })!;
    expect(dust.isSpam).toBe(true);
    expect(clean.isSpam).toBe(false);

    const hidden = buildPaymentsAnalytics([dust, clean], 2, "testnet", false, false);
    expect(hidden.summary.cleanPaymentsCount).toBe(1);
    expect(hidden.summary.spamFilteredCount).toBe(1);
    expect(hidden.payments).toHaveLength(1);

    const shown = buildPaymentsAnalytics([dust, clean], 2, "testnet", false, true);
    expect(shown.payments).toHaveLength(2);
  });
});