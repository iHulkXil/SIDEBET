import fs from "fs";
import path from "path";

export const SOL_USD_RATE = 148.5;
export const ETH_USD_RATE = 3233.0;
export const POL_USD_RATE = 0.45;

/** Minimum deposit amount for crypto rails (USD equivalent). */
export const MIN_CRYPTO_DEPOSIT_USD = 5;

/** One-time soft-launch welcome credit after Level-1 KYC (USD). */
export const WELCOME_BONUS_USD = 2;

/** First real deposit incentive: +50% bonus match capped at $25 USD. */
export const FIRST_DEPOSIT_BONUS_RATE = 0.5;
export const FIRST_DEPOSIT_BONUS_MAX_USD = 25;

const DATA_DIR = path.resolve(process.cwd(), ".data");
const BALANCES_FILE = path.join(DATA_DIR, "sidebet_balances.json");
const DEPOSITS_FILE = path.join(DATA_DIR, "sidebet_deposits.json");
const WITHDRAWALS_FILE = path.join(DATA_DIR, "sidebet_withdrawals.json");
const DEPOSIT_ADDRESSES_FILE = path.join(DATA_DIR, "sidebet_deposit_addresses.json");

export interface CryptoUsdRates {
  SOL: number;
  ETH: number;
  POL: number;
  USDC: number;
  USDT: number;
  updatedAt: string;
  source: "live" | "fallback";
}

export interface BoundDepositAddresses {
  userId: string;
  solanaAddress?: string;
  solanaBoundAt?: string;
  evmAddress?: string;
  evmBoundAt?: string;
  lastScannedAt?: string;
  updatedAt: string;
}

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

type DepositAddressStore = Record<string, BoundDepositAddresses>;

function loadDepositAddresses(): DepositAddressStore {
  try {
    if (fs.existsSync(DEPOSIT_ADDRESSES_FILE)) {
      const raw = fs.readFileSync(DEPOSIT_ADDRESSES_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return parsed as DepositAddressStore;
      }
    }
  } catch (err) {
    console.warn("Failed to read sidebet_deposit_addresses.json:", err);
  }
  return {};
}

function saveDepositAddresses(store: DepositAddressStore): void {
  try {
    ensureDataDir();
    fs.writeFileSync(DEPOSIT_ADDRESSES_FILE, JSON.stringify(store, null, 2), "utf-8");
  } catch (err) {
    console.error("Failed to persist sidebet_deposit_addresses.json:", err);
  }
}

export function getUserDepositAddresses(userId: string): BoundDepositAddresses | null {
  if (!userId) return null;
  const store = loadDepositAddresses();
  return store[userId] ?? null;
}

export function bindUserDepositAddresses(input: {
  userId: string;
  solanaAddress?: string;
  evmAddress?: string;
}): { ok: boolean; record?: BoundDepositAddresses; error?: string; conflict?: boolean } {
  const store = loadDepositAddresses();
  const nowIso = new Date().toISOString();
  const cleanSol = input.solanaAddress?.trim() || undefined;
  const cleanEvm = input.evmAddress?.trim().toLowerCase() || undefined;

  // Prevent another account from claiming an already-bound deposit address
  for (const [otherUserId, rec] of Object.entries(store)) {
    if (otherUserId === input.userId) continue;
    if (cleanSol && rec.solanaAddress === cleanSol) {
      return {
        ok: false,
        conflict: true,
        error: "This Solana deposit address is already bound to another account.",
      };
    }
    if (cleanEvm && rec.evmAddress?.toLowerCase() === cleanEvm) {
      return {
        ok: false,
        conflict: true,
        error: "This EVM deposit address is already bound to another account.",
      };
    }
  }

  const prev = store[input.userId];
  const next: BoundDepositAddresses = {
    userId: input.userId,
    solanaAddress: prev?.solanaAddress ?? cleanSol,
    solanaBoundAt: prev?.solanaBoundAt ?? (cleanSol ? nowIso : undefined),
    evmAddress: prev?.evmAddress ?? cleanEvm,
    evmBoundAt: prev?.evmBoundAt ?? (cleanEvm ? nowIso : undefined),
    lastScannedAt: prev?.lastScannedAt,
    updatedAt: nowIso,
  };

  // Preserve original boundAt when unchanged; allow updating only if previously unset
  if (!prev?.solanaAddress && cleanSol) {
    next.solanaAddress = cleanSol;
    next.solanaBoundAt = nowIso;
  }
  if (!prev?.evmAddress && cleanEvm) {
    next.evmAddress = cleanEvm;
    next.evmBoundAt = nowIso;
  }

  store[input.userId] = next;
  saveDepositAddresses(store);
  return { ok: true, record: next };
}

export function markDepositAddressesScanned(userId: string): void {
  if (!userId) return;
  const store = loadDepositAddresses();
  if (!store[userId]) return;
  store[userId].lastScannedAt = new Date().toISOString();
  store[userId].updatedAt = store[userId].lastScannedAt;
  saveDepositAddresses(store);
}

let cachedRates: { data: CryptoUsdRates; expiresAt: number } | null = null;

export async function getCryptoUsdRates(): Promise<CryptoUsdRates> {
  const now = Date.now();
  if (cachedRates && cachedRates.expiresAt > now) {
    return cachedRates.data;
  }

  const fallback: CryptoUsdRates = {
    SOL: SOL_USD_RATE,
    ETH: ETH_USD_RATE,
    POL: POL_USD_RATE,
    USDC: 1,
    USDT: 1,
    updatedAt: new Date().toISOString(),
    source: "fallback",
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=solana,ethereum,matic-network&vs_currencies=usd",
      { signal: controller.signal },
    );
    clearTimeout(timer);
    if (!res.ok) throw new Error(`Price HTTP ${res.status}`);
    const json = (await res.json()) as {
      solana?: { usd?: number };
      ethereum?: { usd?: number };
      "matic-network"?: { usd?: number };
    };
    const sol = Number(json?.solana?.usd);
    const eth = Number(json?.ethereum?.usd);
    const pol = Number(json?.["matic-network"]?.usd);

    const live: CryptoUsdRates = {
      SOL: Number.isFinite(sol) && sol > 1 ? Number(sol.toFixed(2)) : SOL_USD_RATE,
      ETH: Number.isFinite(eth) && eth > 100 ? Number(eth.toFixed(2)) : ETH_USD_RATE,
      POL: Number.isFinite(pol) && pol > 0.05 ? Number(pol.toFixed(4)) : POL_USD_RATE,
      USDC: 1,
      USDT: 1,
      updatedAt: new Date().toISOString(),
      source: "live",
    };
    cachedRates = { data: live, expiresAt: now + 60_000 };
    return live;
  } catch {
    cachedRates = { data: fallback, expiresAt: now + 30_000 };
    return fallback;
  }
}
