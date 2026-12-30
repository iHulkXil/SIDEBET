import { useCallback, useEffect, useState } from 'react';
import { usePrivy } from '@privy-io/react-auth';

export const WALLET_BALANCE_EVENT = 'sidebet:balance-updated';
export const SOL_USD_RATE = 148.5;
export const FIRST_DEPOSIT_BONUS_RATE = 0.5;
export const FIRST_DEPOSIT_BONUS_MAX_USD = 25;
export const MIN_CRYPTO_DEPOSIT_USD = 5;

const API_BASE = import.meta.env.VITE_API_BASE || '';

export interface BoundDepositAddresses {
  userId: string;
  solanaAddress?: string;
  solanaBoundAt?: string;
  evmAddress?: string;
  evmBoundAt?: string;
  lastScannedAt?: string;
  updatedAt: string;
}

export interface VerifiedDepositItem {
  id: string;
  rail: 'telegram_stars' | 'solana' | 'evm' | 'card';
  reference: string;
  amountUsd: number;
  bonusUsd: number;
  totalCreditedUsd: number;
  assetSymbol?: string;
  assetAmount?: number;
  chain?: string;
  createdAt: string;
}

export interface WithdrawalItem {
  id: string;
  chain: 'solana' | 'evm';
  assetSymbol: string;
  destinationAddress: string;
  amountUsd: number;
  cryptoAmount: number;
  status: 'queued' | 'completed';
  txRef: string;
  createdAt: string;
}

export interface BalanceSummary {
  balanceUsd: number;
  depositedUsdTotal: number;
  depositCount: number;
  hasRealDeposit: boolean;
  firstDepositBonusGranted: boolean;
  firstDepositBonusUsd: number;
  bonusEligible: boolean;
  welcomeBonusGranted: boolean;
  isKycComplete: boolean;
  canWithdraw: boolean;
  firstDepositBonusRate: number;
  firstDepositBonusMaxUsd: number;
  minCryptoDepositUsd: number;
  depositAddresses: BoundDepositAddresses | null;
  deposits: VerifiedDepositItem[];
  withdrawals: WithdrawalItem[];
}

const DEFAULT_SUMMARY: BalanceSummary = {
  balanceUsd: 0,
  depositedUsdTotal: 0,
  depositCount: 0,
  hasRealDeposit: false,
  firstDepositBonusGranted: false,
  firstDepositBonusUsd: 0,
  bonusEligible: true,
  welcomeBonusGranted: false,
  isKycComplete: false,
  canWithdraw: false,
  firstDepositBonusRate: FIRST_DEPOSIT_BONUS_RATE,
  firstDepositBonusMaxUsd: FIRST_DEPOSIT_BONUS_MAX_USD,
  minCryptoDepositUsd: MIN_CRYPTO_DEPOSIT_USD,
  depositAddresses: null,
  deposits: [],
  withdrawals: [],
};

const summaryCache = new Map<string, BalanceSummary>();

function balanceStorageKey(userId: string) {
  return `sidebet_balance:${userId}`;
}

function serverSyncedKey(userId: string) {
  return `sidebet_balance_synced:${userId}`;
}

function summaryStorageKey(userId: string) {
  return `sidebet_ledger_summary:${userId}`;
}

/** PvP free-to-play pages: unlock legacy USD stake gates. Real balance still used on /wallet. */
function isPvpGamePath(): boolean {
  if (typeof window === 'undefined') return false;
  return /\/games\/(pool|wheel|penalty)/.test(window.location.pathname || '');
}

export function getWalletBalance(userId?: string | null): number {
  if (!userId) return 0;
  try {
    const raw = localStorage.getItem(balanceStorageKey(userId));
    if (raw === null) {
      return isPvpGamePath() ? 100_000 : 0;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) return isPvpGamePath() ? 100_000 : 0;
    if (isPvpGamePath()) return Math.max(parsed, 100_000);
    return parsed;
  } catch {
    return isPvpGamePath() ? 100_000 : 0;
  }
}

export function getCachedBalanceSummary(userId?: string | null): BalanceSummary {
  if (!userId) return DEFAULT_SUMMARY;
  const inMem = summaryCache.get(userId);
  if (inMem) return inMem;
  try {
    const raw = localStorage.getItem(summaryStorageKey(userId));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BalanceSummary>;
      const merged: BalanceSummary = {
        ...DEFAULT_SUMMARY,
        ...parsed,
        balanceUsd: getWalletBalance(userId),
        deposits: Array.isArray(parsed.deposits) ? parsed.deposits : [],
        withdrawals: Array.isArray(parsed.withdrawals) ? parsed.withdrawals : [],
      };
      summaryCache.set(userId, merged);
      return merged;
    }
  } catch {}
  return { ...DEFAULT_SUMMARY, balanceUsd: getWalletBalance(userId) };
}

export function setWalletBalance(
  userId: string | undefined | null,
  amount: number,
  markServerSynced = false
): number {
  const safe = Number.isFinite(amount) ? Math.max(0, Number(amount.toFixed(2))) : 0;
  if (!userId) return 0;
  try {
    localStorage.setItem(balanceStorageKey(userId), safe.toFixed(2));
    if (markServerSynced) {
      localStorage.setItem(serverSyncedKey(userId), '1');
    }
    const prev = summaryCache.get(userId) ?? getCachedBalanceSummary(userId);
    const updatedSummary: BalanceSummary = { ...prev, balanceUsd: safe };
    summaryCache.set(userId, updatedSummary);
    localStorage.setItem(summaryStorageKey(userId), JSON.stringify(updatedSummary));
    window.dispatchEvent(new Event(WALLET_BALANCE_EVENT));
    window.dispatchEvent(new Event('storage'));
  } catch (err) {
    console.error('Failed to persist wallet balance:', err);
  }
  return safe;
}

export function applyServerLedgerUpdate(
  userId: string | undefined | null,
  payload: Partial<BalanceSummary> | null | undefined
): BalanceSummary | null {
  if (!userId || !payload) return null;
  const prev = getCachedBalanceSummary(userId);
  const nextBalance =
    typeof payload.balanceUsd === 'number' && Number.isFinite(payload.balanceUsd)
      ? Math.max(0, Number(payload.balanceUsd.toFixed(2)))
      : prev.balanceUsd;

  const merged: BalanceSummary = {
    ...prev,
    ...payload,
    balanceUsd: nextBalance,
    deposits: Array.isArray(payload.deposits) ? payload.deposits : prev.deposits,
    withdrawals: Array.isArray(payload.withdrawals) ? payload.withdrawals : prev.withdrawals,
  };
  summaryCache.set(userId, merged);
  try {
    localStorage.setItem(balanceStorageKey(userId), nextBalance.toFixed(2));
    localStorage.setItem(serverSyncedKey(userId), '1');
    localStorage.setItem(summaryStorageKey(userId), JSON.stringify(merged));
    window.dispatchEvent(new Event(WALLET_BALANCE_EVENT));
    window.dispatchEvent(new Event('storage'));
  } catch (err) {
    console.error('Failed to persist server ledger summary:', err);
  }
  return merged;
}

export async function syncServerBalance(
  userId: string | undefined | null,
  getAccessToken: () => Promise<string | null>
): Promise<number | null> {
  if (!userId) return null;
  try {
    const token = await getAccessToken();
    if (!token) return null;
    const res = await fetch(`${API_BASE}/api/balance`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<BalanceSummary>;
    if (typeof data?.balanceUsd !== 'number' || !Number.isFinite(data.balanceUsd)) {
      return null;
    }

    const serverBal = Math.max(0, Number(data.balanceUsd.toFixed(2)));
    const localBal = getWalletBalance(userId);
    const alreadySynced = localStorage.getItem(serverSyncedKey(userId)) === '1';

    if (serverBal > 0 || alreadySynced || localBal === 0) {
      applyServerLedgerUpdate(userId, { ...data, balanceUsd: serverBal });
      return serverBal;
    }

    applyServerLedgerUpdate(userId, { ...data, balanceUsd: localBal });
    return localBal;
  } catch {
    return null;
  }
}

export function useUserWalletBalance() {
  const { ready, authenticated, user, getAccessToken } = usePrivy();
  const userId = authenticated ? user?.id : undefined;

  const [balance, setLocalBalance] = useState<number>(() => getWalletBalance(userId));
  const [summary, setSummary] = useState<BalanceSummary>(() => getCachedBalanceSummary(userId));

  const refreshBalance = useCallback(async () => {
    if (!authenticated || !userId) return 0;
    const synced = await syncServerBalance(userId, getAccessToken);
    setSummary(getCachedBalanceSummary(userId));
    if (synced !== null) {
      setLocalBalance(synced);
      return synced;
    }
    const local = getWalletBalance(userId);
    setLocalBalance(local);
    return local;
  }, [authenticated, userId, getAccessToken]);

  useEffect(() => {
    const syncLocal = () => {
      setLocalBalance(getWalletBalance(userId));
      setSummary(getCachedBalanceSummary(userId));
    };
    syncLocal();
    window.addEventListener(WALLET_BALANCE_EVENT, syncLocal);
    window.addEventListener('storage', syncLocal);
    return () => {
      window.removeEventListener(WALLET_BALANCE_EVENT, syncLocal);
      window.removeEventListener('storage', syncLocal);
    };
  }, [userId]);

  useEffect(() => {
    if (ready && authenticated && userId) {
      void refreshBalance();
    }
  }, [ready, authenticated, userId, refreshBalance]);

  const updateBalance = useCallback(
    (nextAmount: number, markServerSynced = false) => {
      const saved = setWalletBalance(userId, nextAmount, markServerSynced);
      setLocalBalance(saved);
      setSummary(getCachedBalanceSummary(userId));
      return saved;
    },
    [userId]
  );

  const applySummary = useCallback(
    (payload: Partial<BalanceSummary> | null | undefined) => {
      const updated = applyServerLedgerUpdate(userId, payload);
      if (updated) {
        setLocalBalance(updated.balanceUsd);
        setSummary(updated);
      }
      return updated;
    },
    [userId]
  );

  const activeSummary = authenticated && userId ? summary : DEFAULT_SUMMARY;

  return {
    balance: authenticated && userId ? balance : 0,
    summary: activeSummary,
    depositedUsdTotal: activeSummary.depositedUsdTotal,
    depositCount: activeSummary.depositCount,
    hasRealDeposit: activeSummary.hasRealDeposit,
    firstDepositBonusGranted: activeSummary.firstDepositBonusGranted,
    firstDepositBonusUsd: activeSummary.firstDepositBonusUsd,
    bonusEligible: activeSummary.bonusEligible,
    isKycComplete: activeSummary.isKycComplete,
    canWithdraw: activeSummary.canWithdraw,
    minCryptoDepositUsd: activeSummary.minCryptoDepositUsd ?? MIN_CRYPTO_DEPOSIT_USD,
    depositAddresses: activeSummary.depositAddresses,
    deposits: activeSummary.deposits,
    withdrawals: activeSummary.withdrawals,
    setBalance: updateBalance,
    applySummary,
    refreshBalance,
    ready,
    authenticated,
    userId,
  };
}
