import { useState, useEffect, useCallback } from 'react';
import { Link } from 'wouter';
import { usePrivy, useWallets as useEvmWallets } from '@privy-io/react-auth';
import { useWallets } from '@privy-io/react-auth/solana';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Gift,
  LayoutGrid,
  Lock,
  Plus,
  ShieldCheck,
  Star,
  Wallet,
} from 'lucide-react';
import { NotificationsMenu } from '@/components/notifications-menu';
import { MyBets } from '@/components/my-bets';
import { fetchPositions, type Position } from '@/lib/markets-api';
import { useUserAvatar } from '@/lib/avatar';
import { MIN_CRYPTO_DEPOSIT_USD, useUserWalletBalance } from '@/lib/balance';
import { useDepositSheet } from '@/lib/deposit-sheet';
import { useKyc } from '@/lib/kyc';
import {
  getTelegramWebApp,
  isTelegramWebApp,
  openStarsInvoice,
  triggerHaptic,
  triggerHapticNotification,
} from '@/lib/telegram';
import { useToast } from '@/hooks/use-toast';

const API_BASE = import.meta.env.VITE_API_BASE || '';

export function CryptoWalletDashboard() {
  const { authenticated, user, getAccessToken } = usePrivy();
  const { wallets } = useWallets();
  const { wallets: evmWallets } = useEvmWallets();
  const { avatarUrl } = useUserAvatar();
  const {
    balance,
    hasRealDeposit,
    depositedUsdTotal,
    bonusEligible,
    firstDepositBonusUsd,
    isKycComplete: summaryKycComplete,
    canWithdraw,
    deposits,
    withdrawals,
    setBalance,
    applySummary,
    refreshBalance,
  } = useUserWalletBalance();
  const { isKycComplete: kycCtxComplete, setOnboardingOpen } = useKyc();
  const { openDepositSheet } = useDepositSheet();
  const { toast } = useToast();

  const [copiedKey, setCopiedKey] = useState<'sol' | 'evm' | null>(null);
  const [positions, setPositions] = useState<Position[]>([]);
  const [starsLoading, setStarsLoading] = useState(false);

  const activeSolAddr = wallets?.[0]?.address || '';
  const activeEvmAddr = evmWallets?.[0]?.address || (user?.wallet?.address?.startsWith('0x') ? user.wallet.address : '');
  const inTelegram = isTelegramWebApp();
  const effectiveKycComplete = kycCtxComplete || summaryKycComplete;

  const claimPendingStars = useCallback(
    async (silent = false): Promise<number> => {
      const tg = getTelegramWebApp();
      if (!tg?.initData) return 0;

      const headers: Record<string, string> = {
        'x-telegram-init-data': tg.initData,
      };
      if (authenticated) {
        const token = await getAccessToken().catch(() => null);
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
      }

      const claim = await fetch(`${API_BASE}/api/telegram/stars/claim`, {
        method: 'POST',
        headers,
      });
      if (!claim.ok) return 0;

      const payload = await claim.json();
      const totalCredited = Number(payload?.totalCreditedUsd ?? payload?.creditUsd ?? 0);
      if (typeof payload?.balanceUsd === 'number') {
        applySummary(payload);
      } else if (totalCredited > 0) {
        setBalance(balance + totalCredited);
      }

      if (totalCredited > 0 && !silent) {
        const bonus = Number(payload?.bonusUsd ?? 0);
        toast({
          title: 'Stars Deposit Added',
          description:
            bonus > 0
              ? `+$${totalCredited.toFixed(2)} credited (includes +$${bonus.toFixed(2)} 50% match!)`
              : `+$${totalCredited.toFixed(2)} from Telegram Stars`,
        });
        triggerHapticNotification('success');
      }
      return totalCredited;
    },
    [authenticated, getAccessToken, balance, setBalance, applySummary, toast]
  );

  // Confirm Stripe USD card checkout return if ?card_session_id= is in URL
  useEffect(() => {
    if (!authenticated) return;
    const params = new URLSearchParams(window.location.search);
    const cardSessionId = params.get('card_session_id');
    const cardStatus = params.get('card_status');
    if (!cardSessionId || cardStatus !== 'success') return;

    let cancelled = false;
    void (async () => {
      try {
        const token = await getAccessToken().catch(() => null);
        if (!token || cancelled) return;
        const res = await fetch(`${API_BASE}/api/cashier/usd-confirm`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ sessionId: cardSessionId }),
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data && !cancelled) {
          applySummary(data);
          const credited = Number(data?.deposit?.totalCreditedUsd ?? data?.deposit?.amountUsd ?? 0);
          toast({
            title: 'Card Deposit Confirmed',
            description:
              credited > 0
                ? `+$${credited.toFixed(2)} credited to your SIDEBET wallet.`
                : 'Your card deposit has been credited.',
          });
        }
      } catch {
        // Ignore network errors; webhook handles confirmation as backup
      } finally {
        const url = new URL(window.location.href);
        url.searchParams.delete('card_session_id');
        url.searchParams.delete('card_status');
        window.history.replaceState({}, '', url.pathname + url.search);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authenticated, getAccessToken, applySummary, toast]);

  useEffect(() => {
    let mounted = true;
    const queryAddr = activeSolAddr || activeEvmAddr;
    if (!authenticated || (!queryAddr && !user?.id)) {
      setPositions([]);
      return;
    }
    void fetchPositions(queryAddr, user?.id).then((list) => {
      if (mounted) setPositions(list);
    });
    return () => {
      mounted = false;
    };
  }, [authenticated, activeSolAddr, activeEvmAddr, user?.id]);

  useEffect(() => {
    if (inTelegram && authenticated) {
      void claimPendingStars(true);
    }
  }, [inTelegram, authenticated, claimPendingStars]);

  const openCount = positions.filter((p) => p.status === 'open').length;
  const totalStakedSOL = positions.reduce((acc, p) => acc + (p.amount || 0), 0);

  const copyBoundAddress = (addr: string, key: 'sol' | 'evm') => {
    if (!addr) return;
    navigator.clipboard.writeText(addr);
    setCopiedKey(key);
    triggerHaptic('light');
    toast({
      title: `${key === 'sol' ? 'Solana' : 'EVM'} Deposit Address Copied`,
      description: `Minimum crypto deposit is $${MIN_CRYPTO_DEPOSIT_USD.toFixed(2)} USD.`,
    });
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const buyWithStars = async (amountStars: number) => {
    const tg = getTelegramWebApp();
    if (!tg?.initData) {
      openDepositSheet({ initialTab: 'deposit', preferredMethod: 'card' });
      return;
    }
    setStarsLoading(true);
    triggerHaptic('light');
    try {
      const res = await fetch(`${API_BASE}/api/telegram/stars/invoice`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-telegram-init-data': tg.initData,
        },
        body: JSON.stringify({ amountStars, description: `${amountStars} Stars → $${(amountStars / 100).toFixed(2)} credit` }),
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();

      const status = await openStarsInvoice(data.invoiceUrl);
      if (status === 'paid') {
        let credited = 0;
        for (let attempt = 0; attempt < 5; attempt++) {
          credited = await claimPendingStars(false);
          if (credited > 0) break;
          await new Promise((r) => setTimeout(r, 1200));
        }
        if (credited === 0) {
          await refreshBalance();
          toast({
            title: 'Payment received',
            description: 'Your Stars credit is syncing—check your balance in a moment.',
          });
        }
      } else if (status === 'cancelled') {
        toast({ title: 'Cancelled', description: 'Payment was cancelled.' });
      }
    } catch (err: any) {
      toast({ title: 'Stars payment failed', description: err.message || 'Try again', variant: 'destructive' });
    } finally {
      setStarsLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen text-[#F3F4F6] p-4 lg:p-6 overflow-hidden">
      <div
        className="pointer-events-none absolute -top-40 -left-40 h-[600px] w-[600px] rounded-full blur-[140px] opacity-20"
        style={{
          background: 'radial-gradient(circle, rgba(34,197,94,0.4) 0%, rgba(16,185,129,0.1) 60%, transparent 100%)',
        }}
      />

      <div className="relative mx-auto max-w-[900px] space-y-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl lg:text-3xl font-extrabold tracking-tight font-display text-white">Wallet</h1>
            <p className="text-xs text-slate-400 mt-0.5">Instant deposits, verified payouts &amp; open positions.</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => openDepositSheet({ initialTab: 'deposit' })}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#22c55e] hover:bg-[#16a34a] px-4 py-2 text-xs font-bold text-black shadow-[0_0_20px_rgba(34,197,94,0.3)] transition-all whitespace-nowrap shrink-0"
            >
              <Plus size={14} />
              <span>Deposit</span>
            </button>

            <button
              type="button"
              onClick={() => openDepositSheet({ initialTab: 'withdraw' })}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#121820] hover:bg-[#18212b] px-4 py-2 text-xs font-semibold text-slate-200 transition-all whitespace-nowrap shrink-0"
            >
              <ArrowUpRight size={14} />
              <span>Withdraw</span>
              {!canWithdraw && <Lock size={11} className="text-amber-400" />}
            </button>

            <NotificationsMenu size="md" />

            <Link
              href="/pvp"
              title="PvP Games"
              className="grid h-10 w-10 place-items-center rounded-full border border-white/10 bg-[#121820] text-slate-300 hover:text-white transition-colors"
            >
              <LayoutGrid size={16} />
            </Link>

            {authenticated && avatarUrl && (
              <Link href="/profile" className="relative group cursor-pointer">
                <div className="h-10 w-10 overflow-hidden rounded-full border-2 border-[#22c55e]/40 p-0.5 ring-2 ring-black/40">
                  <img src={avatarUrl} alt="Profile" className="h-full w-full rounded-full object-cover" />
                </div>
              </Link>
            )}
          </div>
        </header>

        {/* My Balance + Quick Deposit Rails */}
        <section className="relative overflow-hidden rounded-3xl border border-emerald-900/40 bg-gradient-to-br from-[#0B1A14] via-[#091510] to-[#060D0A] p-6 shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold tracking-wide text-white">My Balance</span>
            {bonusEligible ? (
              <button
                type="button"
                onClick={() => openDepositSheet({ initialTab: 'deposit' })}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#22c55e]/40 bg-[#22c55e]/15 px-3 py-1 text-[11px] font-bold text-[#4ade80]"
              >
                <Gift size={12} />
                <span>+50% First Deposit Match</span>
              </button>
            ) : (
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                Deposited: ${depositedUsdTotal.toFixed(2)}
                {firstDepositBonusUsd > 0 ? ` · +$${firstDepositBonusUsd.toFixed(2)} bonus` : ''}
              </span>
            )}
          </div>

          <div className="mt-4 text-4xl font-black font-mono text-white tabular-nums">
            ${balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>

          {totalStakedSOL > 0 && (
            <div className="mt-2 text-xs font-mono text-[#4ade80] tabular-nums">
              {totalStakedSOL.toFixed(3)} SOL staked in markets · {openCount} open positions
            </div>
          )}

          {/* 1-Tap Deposit Rail Shortcuts */}
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => openDepositSheet({ initialTab: 'deposit', preferredMethod: 'card' })}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-[#22c55e] hover:bg-[#16a34a] px-4 py-2.5 text-xs font-extrabold text-black transition-all whitespace-nowrap shrink-0"
            >
              <CreditCard size={14} />
              <span>Deposit with Card</span>
            </button>
            <button
              type="button"
              onClick={() => openDepositSheet({ initialTab: 'deposit', preferredMethod: 'crypto' })}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-[#22c55e]/35 bg-[#0F1E16] hover:bg-[#14281d] px-4 py-2.5 text-xs font-bold text-[#4ade80] transition-all whitespace-nowrap shrink-0"
            >
              <Wallet size={14} className="text-[#4ade80]" />
              <span>Deposit Crypto (Min ${MIN_CRYPTO_DEPOSIT_USD})</span>
            </button>
            {inTelegram && (
              <div className="flex flex-wrap gap-2">
                {[100, 500, 1000].map((stars) => (
                  <button
                    key={stars}
                    type="button"
                    disabled={starsLoading}
                    onClick={() => void buyWithStars(stars)}
                    className="inline-flex items-center gap-1.5 rounded-2xl border border-amber-400/40 bg-amber-500/10 hover:bg-amber-500/20 px-3 py-2 text-xs font-semibold text-amber-300 disabled:opacity-50"
                  >
                    <Star size={12} className="fill-amber-400 text-amber-400" />
                    <span>{stars} Stars</span>
                    <span className="text-[10px] text-amber-200/70">(${(stars / 100).toFixed(0)})</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {(activeSolAddr || activeEvmAddr) && (
            <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
              {activeSolAddr && (
                <div className="rounded-2xl border border-white/10 bg-black/35 p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#4ade80] font-bold">
                      Solana Deposit Address (Min ${MIN_CRYPTO_DEPOSIT_USD})
                    </span>
                    <button
                      type="button"
                      onClick={() => copyBoundAddress(activeSolAddr, 'sol')}
                      className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2 py-1 text-[10px] font-semibold text-white"
                    >
                      {copiedKey === 'sol' ? <Check size={11} className="text-[#4ade80]" /> : <Copy size={11} />}
                      <span>{copiedKey === 'sol' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <p className="font-mono text-[11px] text-slate-200 truncate">
                    {activeSolAddr}
                  </p>
                  <p className="text-[10px] text-slate-400">SOL · USDC · USDT on Solana</p>
                </div>
              )}

              {activeEvmAddr && (
                <div className="rounded-2xl border border-white/10 bg-black/35 p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-sky-400 font-bold">
                      EVM Deposit Address (Min ${MIN_CRYPTO_DEPOSIT_USD})
                    </span>
                    <button
                      type="button"
                      onClick={() => copyBoundAddress(activeEvmAddr, 'evm')}
                      className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2 py-1 text-[10px] font-semibold text-white"
                    >
                      {copiedKey === 'evm' ? <Check size={11} className="text-[#4ade80]" /> : <Copy size={11} />}
                      <span>{copiedKey === 'evm' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <p className="font-mono text-[11px] text-slate-200 truncate">
                    {activeEvmAddr}
                  </p>
                  <p className="text-[10px] text-slate-400">Base · Ethereum · Arbitrum · Polygon</p>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Payout Readiness Gate Summary */}
        <section className="rounded-3xl border border-white/[0.08] bg-[#0E1318] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <ShieldCheck size={16} className="text-[#4ade80]" />
              <span>Withdrawal Readiness</span>
            </div>
            <span className={`font-mono text-[11px] font-bold ${hasRealDeposit && effectiveKycComplete ? 'text-[#4ade80]' : 'text-amber-300'}`}>
              {hasRealDeposit && effectiveKycComplete ? 'PAYOUTS UNLOCKED' : '2 QUICK STEPS'}
            </span>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.06] bg-[#080C0F] px-3.5 py-2.5 text-xs">
              <span className="flex items-center gap-2 text-slate-200">
                {hasRealDeposit ? (
                  <CheckCircle2 size={15} className="text-[#4ade80] shrink-0" />
                ) : (
                  <Lock size={14} className="text-amber-400 shrink-0" />
                )}
                <span>Verified Deposit (Crypto min ${MIN_CRYPTO_DEPOSIT_USD})</span>
              </span>
              {!hasRealDeposit && (
                <button
                  type="button"
                  onClick={() => openDepositSheet({ initialTab: 'deposit' })}
                  className="rounded-lg bg-[#22c55e] px-2.5 py-1 text-[11px] font-bold text-black whitespace-nowrap shrink-0"
                >
                  Deposit
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.06] bg-[#080C0F] px-3.5 py-2.5 text-xs">
              <span className="flex items-center gap-2 text-slate-200">
                {effectiveKycComplete ? (
                  <CheckCircle2 size={15} className="text-[#4ade80] shrink-0" />
                ) : (
                  <Lock size={14} className="text-amber-400 shrink-0" />
                )}
                <span>Level 1 Profile KYC</span>
              </span>
              {!effectiveKycComplete && (
                <button
                  type="button"
                  onClick={() => setOnboardingOpen(true)}
                  className="rounded-lg border border-white/15 bg-[#121820] px-2.5 py-1 text-[11px] font-semibold text-white whitespace-nowrap shrink-0"
                >
                  Verify
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Recent Deposits & Withdrawals */}
        {(deposits.length > 0 || withdrawals.length > 0) && (
          <section className="rounded-3xl border border-white/[0.08] bg-[#0E1318] p-5 space-y-3">
            <h2 className="text-sm font-semibold tracking-wide text-white">Deposit &amp; Payout Activity</h2>
            <div className="space-y-2">
              {deposits.slice(0, 5).map((dep) => (
                <div
                  key={dep.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.05] bg-[#080C0F] px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ArrowDownLeft size={14} className="text-[#4ade80] shrink-0" />
                    <div className="min-w-0">
                      <span className="font-semibold text-white block capitalize">
                        {dep.rail.replace('_', ' ')} {dep.chain ? `· ${dep.chain}` : ''}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400 truncate block">
                        {new Date(dep.createdAt).toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <div className="text-right font-mono shrink-0 tabular-nums">
                    <span className="font-bold text-[#4ade80]">+${dep.totalCreditedUsd.toFixed(2)}</span>
                    {dep.bonusUsd > 0 && (
                      <span className="block text-[10px] text-emerald-300/80">
                        incl. +${dep.bonusUsd.toFixed(2)} bonus
                      </span>
                    )}
                  </div>
                </div>
              ))}
              {withdrawals.slice(0, 5).map((wd) => (
                <div
                  key={wd.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.05] bg-[#080C0F] px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ArrowUpRight size={14} className="text-slate-300 shrink-0" />
                    <div className="min-w-0">
                      <span className="font-semibold text-white block uppercase">
                        {wd.chain} Withdrawal ({wd.status})
                      </span>
                      <span className="font-mono text-[10px] text-slate-400 truncate block">
                        {wd.destinationAddress.slice(0, 6)}...{wd.destinationAddress.slice(-4)}
                      </span>
                    </div>
                  </div>
                  <span className="font-mono font-bold text-slate-200 tabular-nums shrink-0">
                    -${wd.amountUsd.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Open Positions */}
        <section className="rounded-3xl border border-white/[0.08] bg-[#0E1318] p-6 shadow-lg">
          <h2 className="text-sm font-semibold tracking-wide text-white mb-4">Open Positions</h2>
          <MyBets />
        </section>
      </div>
    </div>
  );
}
