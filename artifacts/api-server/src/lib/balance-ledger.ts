import fs from "fs";
import path from "path";

export const SOL_USD_RATE = 148.5;
export const ETH_USD_RATE = 3233.0;
export const POL_USD_RATE = 0.45;

/** One-time soft-launch welcome credit after Level-1 KYC (USD). */
export const WELCOME_BONUS_USD = 2;

/** First real deposit incentive: +50% bonus match capped at $25 USD. */
export const FIRST_DEPOSIT_BONUS_RATE = 0.5;
export const FIRST_DEPOSIT_BONUS_MAX_USD = 25;

const DATA_DIR = path.resolve(process.cwd(), ".data");
const BALANCES_FILE = path.join(DATA_DIR, "sidebet_balances.json");
const DEPOSITS_FILE = path.join(DATA_DIR, "sidebet_deposits.json");
const WITHDRAWALS_FILE = path.join(DATA_DIR, "sidebet_withdrawals.json");

export interface BalanceEntry {
  balanceUsd: number;
  updatedAt: string;
  welcomeBonusGranted?: boolean;
  depositedUsdTotal?: number;
  depositCount?: number;
  firstDepositBonusGranted?: boolean;
  firstDepositBonusUsd?: number;
}

type BalanceStore = Record<string, BalanceEntry>;

export type DepositRail = "telegram_stars" | "solana" | "evm" | "card";

export interface VerifiedDepositRecord {
  id: string;
  userId: string;
  rail: DepositRail;
  reference: string;
  amountUsd: number;
  bonusUsd: number;
  totalCreditedUsd: number;
  assetSymbol?: string;
  assetAmount?: number;
  chain?: string;
  createdAt: string;
}

export interface WithdrawalRecord {
  id: string;
  userId: string;
  chain: "solana" | "evm";
  assetSymbol: string;
  destinationAddress: string;
  amountUsd: number;
  cryptoAmount: number;
  status: "queued" | "completed";
  txRef: string;
  createdAt: string;
}

export interface LedgerSummary {
  balanceUsd: number;
  depositedUsdTotal: number;
  depositCount: number;
  hasRealDeposit: boolean;
  firstDepositBonusGranted: boolean;
  firstDepositBonusUsd: number;
  bonusEligible: boolean;
  welcomeBonusGranted: boolean;
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadStore(): BalanceStore {
  try {
    if (fs.existsSync(BALANCES_FILE)) {
      const raw = fs.readFileSync(BALANCES_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return parsed as BalanceStore;
      }
    }
  } catch (err) {
    console.warn("Failed to read sidebet_balances.json:", err);
  }
  return {};
}

function saveStore(store: BalanceStore): void {
  try {
    ensureDataDir();
    fs.writeFileSync(BALANCES_FILE, JSON.stringify(store, null, 2), "utf-8");
  } catch (err) {
    console.error("Failed to persist sidebet_balances.json:", err);
  }
}

function loadDeposits(): VerifiedDepositRecord[] {
  try {
    if (fs.existsSync(DEPOSITS_FILE)) {
      const raw = fs.readFileSync(DEPOSITS_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch (err) {
    console.warn("Failed to read sidebet_deposits.json:", err);
  }
  return [];
}

function saveDeposits(items: VerifiedDepositRecord[]): void {
  try {
    ensureDataDir();
    fs.writeFileSync(DEPOSITS_FILE, JSON.stringify(items.slice(0, 2000), null, 2), "utf-8");
  } catch (err) {
    console.error("Failed to persist sidebet_deposits.json:", err);
  }
}

function loadWithdrawals(): WithdrawalRecord[] {
  try {
    if (fs.existsSync(WITHDRAWALS_FILE)) {
      const raw = fs.readFileSync(WITHDRAWALS_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch (err) {
    console.warn("Failed to read sidebet_withdrawals.json:", err);
  }
  return [];
}

function saveWithdrawals(items: WithdrawalRecord[]): void {
  try {
    ensureDataDir();
    fs.writeFileSync(WITHDRAWALS_FILE, JSON.stringify(items.slice(0, 1000), null, 2), "utf-8");
  } catch (err) {
    console.error("Failed to persist sidebet_withdrawals.json:", err);
  }
}

export function roundUsd(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Number(val.toFixed(2)));
}

function entryToSummary(entry?: BalanceEntry): LedgerSummary {
  const balanceUsd = roundUsd(entry?.balanceUsd ?? 0);
  const depositedUsdTotal = roundUsd(entry?.depositedUsdTotal ?? 0);
  const depositCount = Math.max(0, Number(entry?.depositCount ?? 0));
  const firstDepositBonusGranted = Boolean(entry?.firstDepositBonusGranted);
  const firstDepositBonusUsd = roundUsd(entry?.firstDepositBonusUsd ?? 0);
  const hasRealDeposit = depositedUsdTotal > 0 && depositCount > 0;
  return {
    balanceUsd,
    depositedUsdTotal,
    depositCount,
    hasRealDeposit,
    firstDepositBonusGranted,
    firstDepositBonusUsd,
    bonusEligible: !firstDepositBonusGranted && !hasRealDeposit,
    welcomeBonusGranted: Boolean(entry?.welcomeBonusGranted),
  };
}

export function getUserLedgerSummary(userId: string): LedgerSummary {
  if (!userId) return entryToSummary(undefined);
  const store = loadStore();
  return entryToSummary(store[userId]);
}

export function getUserBalanceUsd(userId: string): number {
  if (!userId) return 0;
  const store = loadStore();
  return roundUsd(store[userId]?.balanceUsd ?? 0);
}

export function creditUserBalanceUsd(userId: string, deltaUsd: number): number {
  if (!userId || !Number.isFinite(deltaUsd) || deltaUsd <= 0) {
    return getUserBalanceUsd(userId);
  }
  const store = loadStore();
  const existing = store[userId];
  const prev = existing?.balanceUsd ?? 0;
  const next = roundUsd(prev + deltaUsd);
  store[userId] = {
    ...existing,
    balanceUsd: next,
    updatedAt: new Date().toISOString(),
  };
  saveStore(store);
  return next;
}

export function debitUserBalanceUsd(
  userId: string,
  deltaUsd: number,
): { ok: boolean; balanceUsd: number } {
  if (!userId || !Number.isFinite(deltaUsd) || deltaUsd <= 0) {
    return { ok: false, balanceUsd: getUserBalanceUsd(userId) };
  }
  const store = loadStore();
  const existing = store[userId];
  const prev = roundUsd(existing?.balanceUsd ?? 0);
  if (prev + 0.001 < deltaUsd) {
    return { ok: false, balanceUsd: prev };
  }
  const next = roundUsd(Math.max(0, prev - deltaUsd));
  store[userId] = {
    ...existing,
    balanceUsd: next,
    updatedAt: new Date().toISOString(),
  };
  saveStore(store);
  return { ok: true, balanceUsd: next };
}

export function recordVerifiedDeposit(input: {
  userId: string;
  rail: DepositRail;
  reference: string;
  amountUsd: number;
  assetSymbol?: string;
  assetAmount?: number;
  chain?: string;
}): {
  alreadyProcessed: boolean;
  deposit: VerifiedDepositRecord;
  summary: LedgerSummary;
} {
  const cleanRef = input.reference.trim();
  const deposits = loadDeposits();
  const existingDeposit = deposits.find((d) => d.reference === cleanRef);
  if (existingDeposit) {
    return {
      alreadyProcessed: true,
      deposit: existingDeposit,
      summary: getUserLedgerSummary(input.userId),
    };
  }

  const amountUsd = roundUsd(input.amountUsd);
  const store = loadStore();
  const prev = store[input.userId];
  const prevDepositCount = Math.max(0, Number(prev?.depositCount ?? 0));
  const eligibleForFirstBonus =
    !prev?.firstDepositBonusGranted && prevDepositCount === 0 && amountUsd >= 1;

  const bonusUsd = eligibleForFirstBonus
    ? Math.min(FIRST_DEPOSIT_BONUS_MAX_USD, roundUsd(amountUsd * FIRST_DEPOSIT_BONUS_RATE))
    : 0;
  const totalCreditedUsd = roundUsd(amountUsd + bonusUsd);

  const nextEntry: BalanceEntry = {
    ...prev,
    balanceUsd: roundUsd((prev?.balanceUsd ?? 0) + totalCreditedUsd),
    depositedUsdTotal: roundUsd((prev?.depositedUsdTotal ?? 0) + amountUsd),
    depositCount: prevDepositCount + 1,
    firstDepositBonusGranted: prev?.firstDepositBonusGranted || bonusUsd > 0,
    firstDepositBonusUsd: roundUsd((prev?.firstDepositBonusUsd ?? 0) + bonusUsd),
    updatedAt: new Date().toISOString(),
  };

  store[input.userId] = nextEntry;
  saveStore(store);

  const deposit: VerifiedDepositRecord = {
    id: `dep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    userId: input.userId,
    rail: input.rail,
    reference: cleanRef,
    amountUsd,
    bonusUsd,
    totalCreditedUsd,
    assetSymbol: input.assetSymbol,
    assetAmount: input.assetAmount,
    chain: input.chain,
    createdAt: new Date().toISOString(),
  };

  deposits.unshift(deposit);
  saveDeposits(deposits);

  return {
    alreadyProcessed: false,
    deposit,
    summary: entryToSummary(nextEntry),
  };
}

export function getUserDeposits(userId: string): VerifiedDepositRecord[] {
  if (!userId) return [];
  return loadDeposits().filter((d) => d.userId === userId).slice(0, 25);
}

export function getUserWithdrawals(userId: string): WithdrawalRecord[] {
  if (!userId) return [];
  return loadWithdrawals().filter((w) => w.userId === userId).slice(0, 25);
}

export function createWithdrawalRecord(input: {
  userId: string;
  chain: "solana" | "evm";
  assetSymbol: string;
  destinationAddress: string;
  amountUsd: number;
  cryptoAmount: number;
}): { ok: boolean; withdrawal?: WithdrawalRecord; summary: LedgerSummary; error?: string } {
  const amountUsd = roundUsd(input.amountUsd);
  if (amountUsd < 1) {
    return {
      ok: false,
      summary: getUserLedgerSummary(input.userId),
      error: "Minimum withdrawal is $1.00.",
    };
  }

  const debit = debitUserBalanceUsd(input.userId, amountUsd);
  if (!debit.ok) {
    return {
      ok: false,
      summary: getUserLedgerSummary(input.userId),
      error: `Insufficient balance ($${debit.balanceUsd.toFixed(2)} available).`,
    };
  }

  const txRef =
    input.chain === "solana"
      ? `wd_sol_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
      : `wd_evm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

  const withdrawal: WithdrawalRecord = {
    id: `wd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    userId: input.userId,
    chain: input.chain,
    assetSymbol: input.assetSymbol,
    destinationAddress: input.destinationAddress,
    amountUsd,
    cryptoAmount: Number(input.cryptoAmount.toFixed(6)),
    status: "queued",
    txRef,
    createdAt: new Date().toISOString(),
  };

  const list = loadWithdrawals();
  list.unshift(withdrawal);
  saveWithdrawals(list);

  return {
    ok: true,
    withdrawal,
    summary: getUserLedgerSummary(input.userId),
  };
}

/**
 * Idempotent welcome bonus. Returns credited amount (0 if already granted).
 */
export function grantWelcomeBonusIfNeeded(userId: string): {
  creditedUsd: number;
  balanceUsd: number;
  alreadyGranted: boolean;
} {
  if (!userId) {
    return { creditedUsd: 0, balanceUsd: 0, alreadyGranted: false };
  }
  const store = loadStore();
  const prev = store[userId];
  if (prev?.welcomeBonusGranted) {
    return {
      creditedUsd: 0,
      balanceUsd: roundUsd(prev.balanceUsd ?? 0),
      alreadyGranted: true,
    };
  }
  const priorBal = roundUsd(prev?.balanceUsd ?? 0);
  const next = roundUsd(priorBal + WELCOME_BONUS_USD);
  store[userId] = {
    ...prev,
    balanceUsd: next,
    updatedAt: new Date().toISOString(),
    welcomeBonusGranted: true,
  };
  saveStore(store);
  return { creditedUsd: WELCOME_BONUS_USD, balanceUsd: next, alreadyGranted: false };
}
