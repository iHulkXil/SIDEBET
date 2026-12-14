import { useState, useEffect, useMemo, useCallback, type ReactNode } from 'react';
import { Plus, Flame, Loader2, ShieldCheck, Gift } from 'lucide-react';
import { usePrivy } from '@privy-io/react-auth';
import { useWallets, useSignAndSendTransaction } from '@privy-io/react-auth/solana';
import { Connection, PublicKey, SystemProgram, Transaction, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { useToast } from '@/hooks/use-toast';
import { fetchMarkets, createMarket, placeStake, fetchMarketById, calcOdds, type Market } from '@/lib/markets-api';
import { SOLANA_TREASURY_PUBKEY, encodeBase58 } from '@/lib/mainnet-chains';
import { SOLANA_RPC_URL, SOLANA_CAIP_CHAIN } from '@/lib/solana-config';
import { pushNotification } from '@/lib/notifications';
import { SOL_USD_RATE, useUserWalletBalance } from '@/lib/balance';
import { useKyc } from '@/lib/kyc';
import { useSidebetAuth } from '@/lib/auth';
import { useDepositSheet } from '@/lib/deposit-sheet';
import { useSearch } from 'wouter';
import { AdminResolveModal } from '@/components/admin-resolve-modal';
import { WalletAuthButton } from '@/components/wallet-auth';
import { MARKET_CATEGORIES, MarketIcon } from '@/components/markets-helpers';
import { OrderTicket } from '@/components/order-ticket';

export { MARKET_CATEGORIES } from '@/components/markets-helpers';

export function MarketsHome({
  defaultCategory = 'All',
  variant = 'markets',
  sideRail,
  openAdminOnMount = false,
}: {
  defaultCategory?: string;
  variant?: 'markets' | 'discover';
  sideRail?: ReactNode;
  openAdminOnMount?: boolean;
}) {
  const { authenticated, user, getAccessToken } = usePrivy();
  const { openAuthModal } = useSidebetAuth();
  const { openDepositSheet } = useDepositSheet();
  const { recordGamePlay } = useKyc();
  const { wallets } = useWallets();
  const { signAndSendTransaction } = useSignAndSendTransaction();
  const { balance, bonusEligible, setBalance, refreshBalance } = useUserWalletBalance();
  const { toast } = useToast();
  const searchStr = useSearch();
  const [category, setCategory] = useState(defaultCategory);
  const [markets, setMarkets] = useState<Market[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [showAdmin, setShowAdmin] = useState(openAdminOnMount);
  const [pendingBet, setPendingBet] = useState<{ market: Market; side: 'YES' | 'NO' } | null>(null);
  const [betAmountInput, setBetAmountInput] = useState('0.02');
  const [placing, setPlacing] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('Politics');
  const [newDesc, setNewDesc] = useState('');

  const parsedBetAmount = useMemo(() => {
    const n = Number(betAmountInput);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [betAmountInput]);

  const loadMarkets = useCallback(async () => {
    try {
      setMarkets(await fetchMarkets(category));
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [category]);

  useEffect(() => {
    void loadMarkets();
  }, [loadMarkets]);

  useEffect(() => {
    const openId = new URLSearchParams(searchStr).get('open');
    if (!openId) return;
    void fetchMarketById(openId).then((res) => {
      if (res?.market) openBet(res.market, 'YES');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchStr]);

  const openBet = (market: Market, side: 'YES' | 'NO', e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (market.status === 'resolved') {
      toast({ title: 'Market Resolved', description: `Settled as ${market.resolution}.` });
      return;
    }
    if (!authenticated) {
      openAuthModal();
      return;
    }
    setPendingBet({ market, side });
    setBetAmountInput('0.02');
  };

  const confirmBet = async () => {
    if (!pendingBet || parsedBetAmount <= 0) return;
    const stakeUsdCheck = parsedBetAmount * SOL_USD_RATE;
    if (stakeUsdCheck > balance + 0.001) {
      openDepositSheet({
        initialTab: 'deposit',
        suggestedUsd: Math.max(1, Number((stakeUsdCheck - balance).toFixed(2))),
        reason: `Top up to place $${stakeUsdCheck.toFixed(2)} stake on ${pendingBet.side}`,
      });
      return;
    }
    setPlacing(true);
    const { market, side } = pendingBet;
    const amount = parsedBetAmount;
    let txSig: string | undefined;
    try {
      const solWallet = wallets.find((w) => w.address) || wallets[0];
      if (solWallet && signAndSendTransaction) {
        try {
          const connection = new Connection(SOLANA_RPC_URL, 'confirmed');
          const from = new PublicKey(solWallet.address);
          const treasury = new PublicKey(SOLANA_TREASURY_PUBKEY);
          const lamports = Math.max(1000, Math.floor(amount * LAMPORTS_PER_SOL));
          const tx = new Transaction().add(
            SystemProgram.transfer({ fromPubkey: from, toPubkey: treasury, lamports })
          );
          tx.feePayer = from;
          const { blockhash } = await connection.getLatestBlockhash();
          tx.recentBlockhash = blockhash;
          const serialized = tx.serialize({ requireAllSignatures: false });
          const result = await signAndSendTransaction({
            transaction: serialized,
            wallet: solWallet,
            chain: SOLANA_CAIP_CHAIN,
          });
          txSig = encodeBase58(result.signature);
        } catch (err) {
          console.warn('chain transfer skip', err);
        }
      }
      const oddsObj = calcOdds(market.yesShares, market.noShares);
      const decimalOdds = side === 'YES' ? parseFloat(oddsObj.yes) : parseFloat(oddsObj.no);
      const accessToken = await getAccessToken().catch(() => null);
      const res = await placeStake(
        {
          marketId: market.id,
          side,
          amount,
          odds: decimalOdds,
          userId: user?.id,
          walletAddress: user?.wallet?.address || solWallet?.address,
          txSig,
        },
        accessToken
      );
      const stakeUsd = amount * SOL_USD_RATE;
      if (typeof res.balanceUsd === 'number') setBalance(res.balanceUsd, true);
      else setBalance(Math.max(0, balance - stakeUsd));
      void refreshBalance();
      setMarkets((prev) => prev.map((m) => (m.id === market.id ? res.market : m)));
      setPendingBet(null);
      toast({ title: 'Stake Confirmed', description: `Staked ${amount} SOL on ${side}` });
      pushNotification({
        title: `Position: ${side}`,
        message: `Staked ${amount} SOL`,
        type: 'stake',
        href: '/my-bets',
        userId: user?.id,
      });
      void recordGamePlay('Prediction Market');
      await loadMarkets();
    } catch (err: any) {
      toast({ title: 'Order Failed', description: err.message || 'Failed', variant: 'destructive' });
    } finally {
      setPlacing(false);
    }
  };

  const handleCreate = async () => {
    if (!newTitle.trim()) return;
    try {
      const created = await createMarket({
        title: newTitle.trim(),
        category: newCategory,
        description: newDesc.trim() || undefined,
        creator: user?.google?.name || user?.email?.address?.split('@')[0] || 'Trader',
      });
      setMarkets((prev) => [created, ...prev]);
      setNewTitle('');
      setNewDesc('');
      setShowCreate(false);
      toast({ title: 'Market Deployed', description: 'Live now.' });
    } catch (err: any) {
      toast({ title: 'Creation Failed', description: err.message || 'Failed', variant: 'destructive' });
    }
  };

  const filtered = useMemo(
    () => (category === 'All' ? markets : markets.filter((m) => m.category === category)),
    [markets, category]
  );

  return (
    <div className="space-y-4 px-4 pt-2 pb-6 lg:px-8 mx-auto max-w-7xl">
      <div className="rounded-3xl border border-white/[0.08] bg-[#0E1318]/92 p-6 shadow-2xl">
        <p className="text-[11px] font-mono font-bold text-[#4ade80] mb-2">
          {variant === 'discover' ? 'SIDEBET · DISCOVER MARKETS & PVP' : 'SIDEBET · PREDICTION MARKETS'}
        </p>
        <h1 className="text-3xl font-extrabold text-white font-display">
          Predict. Trade. <span className="text-[#4ade80]">Settle Onchain.</span>
        </h1>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {!authenticated ? (
            <WalletAuthButton variant="inline" showEmailFallback />
          ) : (
            <>
              <button
                type="button"
                onClick={() => openDepositSheet({ initialTab: 'deposit' })}
                className="inline-flex items-center gap-2 rounded-full bg-[#22c55e] hover:bg-[#16a34a] px-5 py-2.5 text-xs font-extrabold text-black whitespace-nowrap shrink-0"
              >
                <Gift size={14} />
                <span>{bonusEligible ? 'Deposit & Get +50% Bonus' : 'Instant Deposit'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#121820] hover:bg-[#18222b] px-4 py-2.5 text-xs font-bold text-white whitespace-nowrap shrink-0"
              >
                <Plus size={14} /> Create Market
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setShowAdmin(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#121820] px-4 py-2.5 text-xs font-semibold text-slate-300 whitespace-nowrap shrink-0"
          >
            <ShieldCheck size={14} className="text-[#4ade80]" /> Admin Settle
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Flame size={18} className="text-[#f472b6]" />
        <h2 className="text-base font-bold text-white">Live Markets</h2>
        {loading && <Loader2 size={14} className="animate-spin text-[#4ADE80]" />}
      </div>
      <div className="flex flex-wrap gap-2">
        {MARKET_CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            className={`rounded-full px-3 py-1.5 text-[11px] font-semibold border ${
              category === c
                ? 'border-[#22c55e] bg-[#22c55e]/15 text-[#4ade80]'
                : 'border-white/10 bg-[#121820] text-slate-400'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {filtered.map((m) => {
          const odds = calcOdds(m.yesShares, m.noShares);
          return (
            <div key={m.id} className="rounded-3xl border border-white/[0.08] bg-[#0E1318] p-4">
              <div className="flex gap-3">
                <MarketIcon type={m.icon} />
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-mono text-slate-500 uppercase">{m.category}</p>
                  <h3 className="text-sm font-semibold text-white line-clamp-2">{m.title}</h3>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={(e) => openBet(m, 'YES', e)}
                      className="flex-1 rounded-xl border border-[#22c55e]/30 bg-[#22c55e]/10 py-2 text-xs font-bold text-[#4ade80]"
                    >
                      Yes {odds.yes}x
                    </button>
                    <button
                      type="button"
                      onClick={(e) => openBet(m, 'NO', e)}
                      className="flex-1 rounded-xl border border-rose-500/30 bg-rose-500/10 py-2 text-xs font-bold text-rose-300"
                    >
                      No {odds.no}x
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
        {!loading && filtered.length === 0 && (
          <p className="col-span-full text-sm text-slate-500">No markets in this category yet.</p>
        )}
      </div>

      {sideRail}

      {pendingBet && (
        <OrderTicket
          pendingBet={pendingBet}
          betAmountInput={betAmountInput}
          setBetAmountInput={setBetAmountInput}
          parsedBetAmount={parsedBetAmount}
          balance={balance}
          placing={placing}
          onCancel={() => setPendingBet(null)}
          onConfirm={confirmBet}
        />
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3">
          <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#0D1217] p-5 space-y-3">
            <h3 className="text-base font-bold text-white">Create Market</h3>
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Market question"
              className="w-full rounded-xl border border-white/10 bg-[#080C0F] px-3 py-2.5 text-sm text-white"
            />
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#080C0F] px-3 py-2.5 text-sm text-white"
            >
              {MARKET_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <textarea
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Description (optional)"
              className="w-full rounded-xl border border-white/10 bg-[#080C0F] px-3 py-2.5 text-sm text-white min-h-[80px]"
            />
            <div className="flex gap-2">
              <button type="button" onClick={() => setShowCreate(false)} className="flex-1 rounded-xl border border-white/10 py-2 text-xs text-slate-300">
                Cancel
              </button>
              <button type="button" onClick={handleCreate} className="flex-1 rounded-xl bg-[#22c55e] py-2 text-xs font-bold text-black">
                Deploy
              </button>
            </div>
          </div>
        </div>
      )}

      {showAdmin && (
        <AdminResolveModal isOpen={showAdmin} onClose={() => setShowAdmin(false)} onResolved={() => void loadMarkets()} />
      )}
    </div>
  );
}
