import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePrivy } from '@privy-io/react-auth';
import {
  ArrowDownRight,
  ArrowUpRight,
  Edit3,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  fantasyApi,
  formatDeadlineCountdown,
  formatKickoffShort,
  formatM,
  type EuropeanLeagueId,
  type FantasyOverview,
  type FormationKey,
  type PlayerPosition,
  type PlayerPublicView,
} from '@/lib/fantasy-api';
import { useSidebetAuth } from '@/lib/auth';
import { toast } from '@/hooks/use-toast';
import {
  ClubJersey,
  DemandSupplyBar,
  FdrText,
  PriceSparkline,
} from './fantasy-shared';
import { PitchView } from './pitch-view';
import { PlayerDrawer } from './player-drawer';

type FantasyTab = 'team' | 'market' | 'fixtures' | 'leaderboard' | 'rules';
type SortKey = 'price' | 'changePct' | 'form' | 'totalPoints' | 'ownershipPct' | 'demand';

const TAB_ITEMS: Array<{ id: FantasyTab; label: string }> = [
  { id: 'team', label: 'My Team' },
  { id: 'market', label: 'Marketplace' },
  { id: 'fixtures', label: 'Fixtures' },
  { id: 'leaderboard', label: 'Leaderboard' },
  { id: 'rules', label: 'Scoring Rules' },
];

export function FantasyFootballPage() {
  const { authenticated, getAccessToken } = usePrivy();
  const { openAuthModal } = useSidebetAuth();

  const [tab, setTab] = useState<FantasyTab>('team');
  const [overview, setOverview] = useState<FantasyOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Marketplace filters
  const [search, setSearch] = useState('');
  const [leagueFilter, setLeagueFilter] = useState<EuropeanLeagueId | 'all'>('all');
  const [posFilter, setPosFilter] = useState<PlayerPosition | 'ALL'>('ALL');
  const [clubFilter, setClubFilter] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortKey>('price');
  const [ordersOnly, setOrdersOnly] = useState(false);

  // Drawers & inline rename
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [editingClub, setEditingClub] = useState(false);
  const [clubDraft, setClubDraft] = useState('');
  const [showAdminSim, setShowAdminSim] = useState(false);
  const [adminPasscode, setAdminPasscode] = useState('');
  const [adminSimError, setAdminSimError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setError(null);
    try {
      const token = authenticated ? await getAccessToken().catch(() => null) : null;
      const data = await fantasyApi.getOverview(token);
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load fantasy football.');
    } finally {
      setLoading(false);
    }
  }, [authenticated, getAccessToken]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const playersById = useMemo(() => {
    const map = new Map<string, PlayerPublicView>();
    for (const p of overview?.players ?? []) map.set(p.id, p);
    return map;
  }, [overview]);

  const clubsById = useMemo(() => {
    const map = new Map<string, { name: string; shortName: string; primaryColor: string; secondaryColor: string; accentColor: string }>();
    for (const c of overview?.clubs ?? []) map.set(c.id, c);
    return map;
  }, [overview]);

  const selectedPlayer = selectedPlayerId ? playersById.get(selectedPlayerId) ?? null : null;
  const squad = overview?.squad ?? null;

  const squadValue = useMemo(() => {
    if (!squad) return 0;
    return Number(
      squad.squadIds.reduce((sum, id) => sum + (playersById.get(id)?.currentPrice ?? 0), 0).toFixed(1),
    );
  }, [squad, playersById]);

  const filteredPlayers = useMemo(() => {
    const list = overview?.players ?? [];
    const q = search.trim().toLowerCase();
    return list
      .filter((p) => {
        if (leagueFilter !== 'all' && p.leagueId !== leagueFilter) return false;
        if (posFilter !== 'ALL' && p.position !== posFilter) return false;
        if (clubFilter && p.clubId !== clubFilter) return false;
        if (ordersOnly && p.openAskCount + p.openBidCount === 0) return false;
        if (
          q &&
          !p.name.toLowerCase().includes(q) &&
          !p.displayName.toLowerCase().includes(q) &&
          !p.clubName.toLowerCase().includes(q) &&
          !p.leagueName.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        switch (sortBy) {
          case 'changePct':
            return b.changePct - a.changePct;
          case 'form':
            return b.form - a.form;
          case 'totalPoints':
            return b.totalPoints - a.totalPoints;
          case 'ownershipPct':
            return b.ownershipPct - a.ownershipPct;
          case 'demand':
            return b.netDemand - a.netDemand;
          case 'price':
          default:
            return b.currentPrice - a.currentPrice;
        }
      });
  }, [overview, search, leagueFilter, posFilter, clubFilter, ordersOnly, sortBy]);

  const requireToken = async (): Promise<string | null> => {
    if (!authenticated) {
      openAuthModal();
      return null;
    }
    const token = await getAccessToken().catch(() => null);
    if (!token) {
      toast({ title: 'Session expired', description: 'Please sign in again.', variant: 'destructive' });
      return null;
    }
    return token;
  };

  const handleAutoFill = async () => {
    const token = await requireToken();
    if (!token) return;
    setBusy(true);
    try {
      const res = await fantasyApi.autoFillSquad(token);
      setOverview(res.overview);
      toast({
        title: res.addedCount > 0 ? 'Squad Auto-Filled' : 'Squad Already Full',
        description:
          res.addedCount > 0
            ? `Signed ${res.addedCount} players across Europe under your budget.`
            : 'Lineup balanced automatically.',
      });
    } catch (err) {
      toast({
        title: 'Auto-Fill Failed',
        description: err instanceof Error ? err.message : 'Could not draft players.',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleBuyMarket = async (playerId: string) => {
    const token = await requireToken();
    if (!token) return;
    try {
      const res = await fantasyApi.buyPlayer(playerId, token);
      setOverview(res.overview);
      toast({
        title: `Signed ${res.player.displayName}`,
        description: `Paid ${formatM(res.pricePaid)} · Market price moved to ${formatM(res.priceAfter)} on higher demand.`,
      });
    } catch (err) {
      toast({
        title: 'Transfer Failed',
        description: err instanceof Error ? err.message : 'Could not complete purchase.',
        variant: 'destructive',
      });
    }
  };

  const handleSellMarket = async (playerId: string) => {
    const token = await requireToken();
    if (!token) return;
    try {
      const res = await fantasyApi.sellPlayer(playerId, token);
      setOverview(res.overview);
      toast({
        title: `Sold ${res.player.displayName}`,
        description: `Received ${formatM(res.priceReceived)} · Market price adjusted to ${formatM(res.priceAfter)}.`,
      });
    } catch (err) {
      toast({
        title: 'Sale Failed',
        description: err instanceof Error ? err.message : 'Could not sell player.',
        variant: 'destructive',
      });
    }
  };

  const handleSaveLineup = async (payload: {
    formation: FormationKey;
    startingIds: string[];
    benchIds: string[];
    captainId: string;
    viceCaptainId: string;
  }) => {
    const token = await requireToken();
    if (!token) return;
    try {
      const res = await fantasyApi.saveLineup(payload, token);
      setOverview((prev) => (prev ? { ...prev, squad: res.squad } : prev));
      toast({ title: 'Lineup Saved', description: `Locked ${payload.formation} for Gameweek ${overview?.currentGameweek ?? 1}.` });
    } catch (err) {
      toast({
        title: 'Could Not Save Lineup',
        description: err instanceof Error ? err.message : 'Invalid formation or player selection.',
        variant: 'destructive',
      });
    }
  };

  const handlePostOrder = async (playerId: string, side: 'bid' | 'ask', price: number) => {
    const token = await requireToken();
    if (!token) return;
    try {
      const res = await fantasyApi.postOrder(playerId, side, price, token);
      setOverview(res.overview);
      toast({
        title: side === 'bid' ? 'Bid Order Posted' : 'Ask Listing Posted',
        description: `Live on the marketplace at ${formatM(res.order.price)}.`,
      });
    } catch (err) {
      toast({
        title: 'Order Rejected',
        description: err instanceof Error ? err.message : 'Invalid order price or budget.',
        variant: 'destructive',
      });
    }
  };

  const handleFillOrder = async (orderId: string) => {
    const token = await requireToken();
    if (!token) return;
    try {
      const res = await fantasyApi.fillOrder(orderId, token);
      setOverview(res.overview);
      toast({
        title: 'Order Executed',
        description: `Trade completed at ${formatM(res.order.price)}.`,
      });
    } catch (err) {
      toast({
        title: 'Could Not Fill Order',
        description: err instanceof Error ? err.message : 'Order is no longer available.',
        variant: 'destructive',
      });
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    const token = await requireToken();
    if (!token) return;
    try {
      const res = await fantasyApi.cancelOrder(orderId, token);
      setOverview(res.overview);
      toast({ title: 'Order Cancelled', description: 'Any escrowed budget has been refunded.' });
    } catch (err) {
      toast({
        title: 'Could Not Cancel',
        description: err instanceof Error ? err.message : 'Order could not be cancelled.',
        variant: 'destructive',
      });
    }
  };

  const handleRenameClub = async () => {
    const token = await requireToken();
    if (!token) return;
    try {
      const res = await fantasyApi.renameClub(clubDraft, token);
      setOverview((prev) => (prev ? { ...prev, squad: res.squad } : prev));
      setEditingClub(false);
      toast({ title: 'Club Renamed', description: res.squad.clubName });
    } catch (err) {
      toast({
        title: 'Invalid Name',
        description: err instanceof Error ? err.message : 'Could not update club name.',
        variant: 'destructive',
      });
    }
  };

  const handleSimulateGw = async () => {
    const passcode = adminPasscode.trim();
    if (!passcode) {
      setAdminSimError('Enter the admin passcode to simulate the gameweek.');
      return;
    }
    setAdminSimError(null);
    setSimulating(true);
    try {
      const token = authenticated ? await getAccessToken().catch(() => null) : null;
      const res = await fantasyApi.simulateGameweek({ token, adminPasscode: passcode });
      setOverview(res.overview);
      setShowAdminSim(false);
      setAdminPasscode('');
      const myPts = res.overview.squad?.lastGwPoints ?? 0;
      toast({
        title: `Gameweek ${res.result.gameweek} Complete`,
        description: `Your squad scored ${myPts} pts · GW ${res.nextGameweek} fixtures and updated prices are live.`,
      });
      setTab('fixtures');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Admin authorization failed.';
      setAdminSimError(msg);
    } finally {
      setSimulating(false);
    }
  };

  const browseByPosition = (pos: PlayerPosition) => {
    setPosFilter(pos);
    setClubFilter(null);
    setTab('market');
  };

  const filterByClub = (clubId: string) => {
    setClubFilter(clubId);
    setLeagueFilter('all');
    setPosFilter('ALL');
    setTab('market');
  };

  if (loading && !overview) {
    return (
      <div className="mx-auto max-w-6xl p-4 lg:p-8">
        <div className="h-56 animate-pulse rounded-2xl bg-[#0E1318]" />
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-20 animate-pulse rounded-xl bg-[#0E1318]" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !overview) {
    return (
      <div className="mx-auto max-w-xl p-8 text-center">
        <p className="text-sm text-rose-400">{error}</p>
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#22C55E] px-4 py-2 text-xs font-bold text-black"
        >
          <RefreshCw size={14} />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  if (!overview) return null;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 lg:p-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0B1117]">
        <img
          src="/assets/fantasy_stadium_banner.jpg"
          alt="Floodlit European football stadium pitch at night"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#070B0E] via-[#070B0E]/75 to-[#070B0E]/35" />

        <div className="relative z-10 flex flex-col justify-between gap-5 p-6 lg:flex-row lg:items-end lg:p-8">
          <div className="max-w-2xl">
            <p className="font-mono text-xs text-emerald-400">
              Gameweek {overview.currentGameweek} · Deadline in {formatDeadlineCountdown(overview.nextDeadlineIso)} · 6 European Leagues
            </p>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl [text-wrap:balance]">
              European Fantasy Football
            </h1>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              Build your 15-player squad for the week ahead, trade players freely on the supply-and-demand market, and score on traditional fantasy football metrics.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <span className="inline-flex items-center rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-300 whitespace-nowrap">
              {overview.entry?.label ?? 'Free Entry'} ($0)
            </span>
            <button
              type="button"
              onClick={() => setTab('market')}
              className="inline-flex items-center gap-2 rounded-xl bg-[#22C55E] px-4 py-2.5 text-xs font-bold text-black hover:bg-[#16A34A] transition-colors whitespace-nowrap"
            >
              <span>Transfer Market</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAdminSimError(null);
                setShowAdminSim(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-[#0D141B]/85 px-3.5 py-2.5 text-xs font-semibold text-slate-200 hover:bg-[#15202B] hover:text-white transition-colors whitespace-nowrap"
            >
              <Lock size={13} />
              <span>Admin Sim</span>
            </button>
          </div>
        </div>
      </section>

      {/* Clean Full-Width 4-Metric KPI Strip */}
      <div className="grid grid-cols-2 divide-x divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0D1318] sm:grid-cols-4 sm:divide-y-0">
        <div className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Manager Club</span>
            {squad && !editingClub && (
              <button
                type="button"
                aria-label="Rename club"
                onClick={() => {
                  setClubDraft(squad.clubName);
                  setEditingClub(true);
                }}
                className="text-slate-500 hover:text-white"
              >
                <Edit3 size={12} />
              </button>
            )}
          </div>
          {editingClub ? (
            <div className="mt-1 flex items-center gap-1.5">
              <input
                type="text"
                maxLength={32}
                value={clubDraft}
                onChange={(e) => setClubDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void handleRenameClub()}
                className="w-full rounded-md border border-white/20 bg-[#070B0E] px-2 py-1 text-xs text-white focus:border-[#22C55E] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handleRenameClub()}
                className="rounded-md bg-[#22C55E] px-2 py-1 text-[11px] font-bold text-black"
              >
                Save
              </button>
            </div>
          ) : (
            <p className="mt-1 truncate text-base font-bold text-white">
              {squad ? squad.clubName : 'Sign in to play'}
            </p>
          )}
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
            {squad ? `${squad.squadIds.length}/${overview.maxSquadSize} players` : 'Free $100.0M budget'}
          </p>
        </div>

        <div className="p-4">
          <span className="text-xs text-slate-400">Bank Budget</span>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-white">
            {squad ? formatM(squad.budget) : '$100.0M'}
          </p>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
            {squad && squad.escrowBudget > 0
              ? `${formatM(squad.escrowBudget)} in open bids`
              : `Squad value ${formatM(squadValue)}`}
          </p>
        </div>

        <div className="p-4">
          <span className="text-xs text-slate-400">Last GW Points</span>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-400">
            {squad ? squad.lastGwPoints : 0}
          </p>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
            GW {overview.currentGameweek} active
          </p>
        </div>

        <div className="p-4">
          <span className="text-xs text-slate-400">Season Total</span>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-white">
            {squad ? squad.totalPoints : 0}
          </p>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
            {overview.openOrders.length} open market orders
          </p>
        </div>
      </div>

      {/* Primary Segmented Navigation */}
      <div className="flex flex-wrap items-center gap-1 overflow-x-auto rounded-xl border border-white/[0.08] bg-[#0D1318] p-1">
        {TAB_ITEMS.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#22C55E] text-black'
                  : 'text-slate-400 hover:bg-white/5 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: MY TEAM (Interactive Pitch View) */}
      {tab === 'team' && (
        <div>
          {squad ? (
            <PitchView
              squad={squad}
              playersById={playersById}
              formations={overview.formations}
              busy={busy}
              onAutoFill={handleAutoFill}
              onSaveLineup={handleSaveLineup}
              onSelectPlayer={(p) => setSelectedPlayerId(p.id)}
              onBrowsePosition={browseByPosition}
            />
          ) : (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0D1318] p-10 text-center">
              <h2 className="text-lg font-bold text-white">Sign in to manage your squad</h2>
              <p className="mx-auto mt-2 max-w-md text-xs text-slate-400 leading-relaxed">
                Claim your free $100.0M virtual manager budget, draft stars across Europe, and trade freely on the live marketplace.
              </p>
              <button
                type="button"
                onClick={() => openAuthModal()}
                className="mt-5 rounded-xl bg-[#22C55E] px-5 py-2.5 text-xs font-bold text-black hover:bg-[#16A34A]"
              >
                Sign In to Start Managing
              </button>
            </div>
          )}

          {/* Recent Transfers */}
          {squad && squad.trades.length > 0 && (
            <div className="mt-6 rounded-2xl border border-white/[0.08] bg-[#0D1318] p-4 sm:p-5">
              <h3 className="text-xs font-semibold text-white">Recent Transfer Activity</h3>
              <div className="mt-3 divide-y divide-white/[0.06]">
                {squad.trades.slice(0, 6).map((tr) => (
                  <div key={tr.id} className="flex items-center justify-between py-2 text-xs">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`font-mono text-[11px] font-bold uppercase ${
                          tr.side === 'buy' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {tr.side}
                      </span>
                      <span className="font-medium text-white">{tr.playerName}</span>
                      <span className="text-slate-500">
                        {tr.channel === 'p2p' ? 'Order Book' : 'Market Pool'} · GW {tr.gameweek}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-slate-200">
                      {formatM(tr.price)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: TRANSFER MARKETPLACE (Supply & Demand) */}
      {tab === 'market' && (
        <div className="space-y-4">
          {/* Filters Toolbar */}
          <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#0D1318] p-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="relative flex-1 max-w-md">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search player, club, or league..."
                  className="w-full rounded-xl border border-white/10 bg-[#070B0E] py-2 pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-[#22C55E] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-xl bg-[#070B0E] p-1">
                  {(['ALL', 'GK', 'DEF', 'MID', 'FWD'] as const).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => setPosFilter(pos)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        posFilter === pos
                          ? 'bg-[#22C55E] text-black'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {pos}
                    </button>
                  ))}
                </div>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                  aria-label="Sort players"
                  className="rounded-xl border border-white/10 bg-[#070B0E] px-3 py-2 text-xs text-white focus:border-[#22C55E] focus:outline-none"
                >
                  <option value="price">Sort: Market Price</option>
                  <option value="changePct">Sort: Price Change %</option>
                  <option value="demand">Sort: Net Demand</option>
                  <option value="form">Sort: Form</option>
                  <option value="totalPoints">Sort: Total Points</option>
                  <option value="ownershipPct">Sort: Ownership %</option>
                </select>

                <button
                  type="button"
                  onClick={() => setOrdersOnly((v) => !v)}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    ordersOnly
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400'
                      : 'border-white/10 bg-[#070B0E] text-slate-400 hover:text-white'
                  }`}
                >
                  Open Orders Only
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLeagueFilter('all')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  leagueFilter === 'all'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                All Europe
              </button>
              {overview.leagues.map((lg) => (
                <button
                  key={lg.id}
                  type="button"
                  onClick={() => setLeagueFilter(lg.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    leagueFilter === lg.id
                      ? 'bg-white/15 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {lg.name}
                </button>
              ))}

              {clubFilter && (
                <button
                  type="button"
                  onClick={() => setClubFilter(null)}
                  className="ml-auto inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-400"
                >
                  <span>Club: {clubsById.get(clubFilter)?.name ?? clubFilter}</span>
                  <X size={12} />
                </button>
              )}
            </div>
          </div>

          {/* Data Table */}
          <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0D1318]">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="border-b border-white/[0.08] text-[11px] font-medium text-slate-400">
                  <tr>
                    <th className="py-3 pl-4 pr-3">Player</th>
                    <th className="px-3 py-3">Next Fixture</th>
                    <th className="px-3 py-3 text-right">Price</th>
                    <th className="px-3 py-3">Trend</th>
                    <th className="px-3 py-3">Demand</th>
                    <th className="px-3 py-3 text-right">Form / Pts</th>
                    <th className="px-3 py-3 text-right">Own</th>
                    <th className="py-3 pl-3 pr-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {filteredPlayers.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-xs text-slate-500">
                        No players match your current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredPlayers.map((p) => {
                      const owned = Boolean(squad?.squadIds.includes(p.id));
                      const isUp = p.changePct >= 0;
                      const ordersCount = p.openAskCount + p.openBidCount;
                      return (
                        <tr
                          key={p.id}
                          onClick={() => setSelectedPlayerId(p.id)}
                          className="cursor-pointer transition-colors hover:bg-white/[0.03]"
                        >
                          <td className="py-2.5 pl-4 pr-3">
                            <div className="flex items-center gap-3">
                              <ClubJersey
                                primary={p.primaryColor}
                                secondary={p.secondaryColor}
                                accent={p.accentColor}
                                isGoalkeeper={p.position === 'GK'}
                                size={30}
                                className="shrink-0"
                              />
                              <div className="min-w-0">
                                <span className="block truncate font-semibold text-white">
                                  {p.name}
                                  {owned && (
                                    <span className="ml-2 font-mono text-[10px] font-medium text-emerald-400">
                                      Owned
                                    </span>
                                  )}
                                </span>
                                <span className="block truncate text-[11px] text-slate-400">
                                  {p.clubShort} · {p.position} · {p.leagueName}
                                  {ordersCount > 0 ? ` · ${ordersCount} orders` : ''}
                                </span>
                              </div>
                            </div>
                          </td>

                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {p.nextFixture ? (
                              <div>
                                <span className="block font-medium text-slate-200">
                                  {p.nextFixture.isHome ? 'vs' : '@'} {p.nextFixture.opponentShort}
                                </span>
                                <FdrText fdr={p.nextFixture.fdr} />
                              </div>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>

                          <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                            <span className="block font-bold text-white">{formatM(p.currentPrice)}</span>
                            <span
                              className={`inline-flex items-center gap-0.5 text-[11px] ${
                                isUp ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {isUp ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
                              {isUp ? '+' : ''}
                              {p.changePct.toFixed(1)}%
                            </span>
                          </td>

                          <td className="px-3 py-2.5">
                            <PriceSparkline points={p.priceHistory} width={76} height={24} />
                          </td>

                          <td className="px-3 py-2.5">
                            <DemandSupplyBar buyVolume={p.buyVolume} sellVolume={p.sellVolume} compact />
                            <span className="mt-0.5 block font-mono text-[10px] tabular-nums text-slate-500">
                              {p.buyVolume}B / {p.sellVolume}S
                            </span>
                          </td>

                          <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                            <span className="block text-white">{p.totalPoints} pts</span>
                            <span className="text-[11px] text-slate-400">Form {p.form.toFixed(1)}</span>
                          </td>

                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-300">
                            {p.ownershipPct}%
                          </td>

                          <td
                            className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {owned ? (
                              <button
                                type="button"
                                onClick={() => void handleSellMarket(p.id)}
                                className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-[11px] font-semibold text-rose-300 hover:bg-rose-500 hover:text-white transition-colors"
                              >
                                Sell
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleBuyMarket(p.id)}
                                className="rounded-lg bg-[#22C55E] px-3 py-1.5 text-[11px] font-bold text-black hover:bg-[#16A34A] transition-colors"
                              >
                                Buy
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <p className="text-xs text-slate-400">
            Click any player row to inspect their supply-and-demand price curve, post custom Bid or Ask limit orders, and review gameweek scoring breakdowns.
          </p>
        </div>
      )}

      {/* TAB 3: FIXTURES & LATEST RESULTS */}
      {tab === 'fixtures' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0D1318] p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">
                  Upcoming Fixtures · Gameweek {overview.currentGameweek}
                </h2>
                <p className="text-xs text-slate-400">
                  Select a club below to browse its players on the transfer marketplace.
                </p>
              </div>
              <button
                type="button"
                disabled={simulating}
                onClick={handleSimulateGw}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#22C55E] px-4 py-2 text-xs font-bold text-black hover:bg-[#16A34A] disabled:opacity-60 whitespace-nowrap"
              >
                {simulating ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                <span>Simulate GW {overview.currentGameweek}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {overview.fixtures.map((fx) => {
                const home = clubsById.get(fx.homeClubId);
                const away = clubsById.get(fx.awayClubId);
                if (!home || !away) return null;
                return (
                  <div
                    key={fx.id}
                    className="flex flex-col gap-2 rounded-xl border border-white/[0.06] bg-[#10171E] p-3.5"
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>{fx.leagueName}</span>
                      <span className="font-mono tabular-nums">{formatKickoffShort(fx.kickoffIso)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => filterByClub(fx.homeClubId)}
                        className="flex items-center gap-2 text-left hover:text-emerald-400 transition-colors"
                      >
                        <ClubJersey primary={home.primaryColor} secondary={home.secondaryColor} size={24} />
                        <div>
                          <span className="block text-xs font-semibold text-white">{home.name}</span>
                          <FdrText fdr={fx.homeFdr} />
                        </div>
                      </button>
                      <span className="font-mono text-xs text-slate-500">vs</span>
                      <button
                        type="button"
                        onClick={() => filterByClub(fx.awayClubId)}
                        className="flex items-center gap-2 text-right hover:text-emerald-400 transition-colors"
                      >
                        <div>
                          <span className="block text-xs font-semibold text-white">{away.name}</span>
                          <FdrText fdr={fx.awayFdr} />
                        </div>
                        <ClubJersey primary={away.primaryColor} secondary={away.secondaryColor} size={24} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {overview.lastGwResult && (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0D1318] p-5 space-y-5">
              <div>
                <h2 className="text-base font-bold text-white">
                  Gameweek {overview.lastGwResult.gameweek} Results
                </h2>
                <p className="text-xs text-slate-400">
                  Final scores and top fantasy point scorers computed using traditional rules.
                </p>
              </div>

              {/* Top Performers */}
              <div>
                <h3 className="mb-2.5 text-xs font-semibold text-slate-300">Top Performers</h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {overview.lastGwResult.topPerformers.map((tp) => {
                    const pv = playersById.get(tp.playerId);
                    return (
                      <button
                        key={tp.playerId}
                        type="button"
                        onClick={() => pv && setSelectedPlayerId(pv.id)}
                        className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#10171E] p-3 text-left hover:border-emerald-500/40 transition-colors"
                      >
                        <div className="min-w-0">
                          <span className="block truncate text-xs font-semibold text-white">
                            {tp.name}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {tp.clubShort} · {tp.position} · {tp.summary}
                          </span>
                        </div>
                        <span className="ml-2 font-mono text-sm font-bold tabular-nums text-emerald-400 shrink-0">
                          {tp.points} pts
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Scoreboard Grid */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {overview.lastGwResult.fixtures.map((fx) => {
                  const home = clubsById.get(fx.homeClubId);
                  const away = clubsById.get(fx.awayClubId);
                  if (!home || !away) return null;
                  return (
                    <div
                      key={fx.id}
                      className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#10171E] px-3.5 py-2.5 text-xs"
                    >
                      <span className="truncate font-medium text-white">{home.shortName}</span>
                      <span className="font-mono font-bold tabular-nums text-emerald-400">
                        {fx.homeGoals} – {fx.awayGoals}
                      </span>
                      <span className="truncate font-medium text-white">{away.shortName}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: LEADERBOARD */}
      {tab === 'leaderboard' && (
        <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0D1318]">
          <div className="border-b border-white/[0.08] p-5">
            <h2 className="text-base font-bold text-white">Manager Leaderboard</h2>
            <p className="text-xs text-slate-400">
              Ranked by total traditional fantasy points across all European gameweeks.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead className="border-b border-white/[0.08] text-[11px] font-medium text-slate-400">
                <tr>
                  <th className="py-3 pl-5 pr-3">Rank</th>
                  <th className="px-3 py-3">Club</th>
                  <th className="px-3 py-3 text-right">Squad</th>
                  <th className="px-3 py-3 text-right">Squad Value</th>
                  <th className="px-3 py-3 text-right">Bank</th>
                  <th className="px-3 py-3 text-right">Last GW</th>
                  <th className="py-3 pl-3 pr-5 text-right">Total Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {overview.leaderboard.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-xs text-slate-500">
                      No managers have joined yet. Auto-fill your squad to claim #1.
                    </td>
                  </tr>
                ) : (
                  overview.leaderboard.map((row) => (
                    <tr
                      key={row.userId}
                      className={row.isCurrentUser ? 'bg-emerald-500/[0.08]' : 'hover:bg-white/[0.03]'}
                    >
                      <td className="py-3 pl-5 pr-3 font-mono font-bold tabular-nums text-slate-300">
                        {row.rank}
                      </td>
                      <td className="px-3 py-3 font-semibold text-white">
                        {row.clubName}
                        {row.isCurrentUser && (
                          <span className="ml-2 font-mono text-[10px] font-medium text-emerald-400">
                            You
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-400">
                        {row.squadCount}/15
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-300">
                        {formatM(row.squadValue)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-400">
                        {formatM(row.bank)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-400">
                        {row.lastGwPoints}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right font-mono font-bold tabular-nums text-white">
                        {row.totalPoints}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: SCORING RULES & MARKET MECHANICS */}
      {tab === 'rules' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0D1318] lg:col-span-2">
            <div className="border-b border-white/[0.08] p-5">
              <h2 className="text-base font-bold text-white">Traditional Fantasy Scoring Matrix</h2>
              <p className="text-xs text-slate-400">
                Points awarded automatically across every eligible European matchweek fixture.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/[0.08] text-[11px] font-medium text-slate-400">
                  <tr>
                    <th className="py-3 pl-5 pr-3">Action</th>
                    <th className="px-3 py-3 text-right">GK</th>
                    <th className="px-3 py-3 text-right">DEF</th>
                    <th className="px-3 py-3 text-right">MID</th>
                    <th className="py-3 pl-3 pr-5 text-right">FWD</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                  {overview.scoringRules.map((rule) => (
                    <tr key={rule.action}>
                      <td className="py-2.5 pl-5 pr-3 font-sans text-slate-200">{rule.action}</td>
                      <td className="px-3 py-2.5 text-right text-white">{rule.gk}</td>
                      <td className="px-3 py-2.5 text-right text-white">{rule.def}</td>
                      <td className="px-3 py-2.5 text-right text-white">{rule.mid}</td>
                      <td className="py-2.5 pl-3 pr-5 text-right text-white">{rule.fwd}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0D1318] p-5 space-y-2.5">
              <h3 className="text-sm font-bold text-white">Squad Selection Rules</h3>
              <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
                <li>15-player squad: 2 GK, 5 DEF, 5 MID, 3 FWD</li>
                <li>Starting budget: $100.0M virtual manager balance</li>
                <li>Maximum 3 players from any single European club</li>
                <li>Captain scores double points; Vice-Captain covers 0-min absences</li>
                <li>Auto-subs promote eligible bench players when starters miss out</li>
              </ul>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#0D1318] p-5 space-y-2.5">
              <h3 className="text-sm font-bold text-white">Supply & Demand Pricing</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Player prices are not frozen. Every purchase increases demand pressure and raises the live market price for all managers, while every sale increases supply and lowers it. Standout gameweek performances also shift post-round demand.
              </p>
              <p className="text-xs text-slate-400 leading-relaxed">
                Managers can trade instantly against the market pool or post custom Limit Bids and Asks directly on each player&apos;s order book.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Player Trade & Stats Drawer */}
      {selectedPlayer && (
        <PlayerDrawer
          player={selectedPlayer}
          squad={squad}
          authenticated={authenticated}
          onClose={() => setSelectedPlayerId(null)}
          onRequireAuth={() => openAuthModal()}
          onBuyMarket={handleBuyMarket}
          onSellMarket={handleSellMarket}
          onPostOrder={handlePostOrder}
          onFillOrder={handleFillOrder}
          onCancelOrder={handleCancelOrder}
        />
      )}

      {/* Admin Gameweek Simulation Modal */}
      {showAdminSim && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-sim-title"
          onClick={() => {
            if (!simulating) setShowAdminSim(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/[0.12] bg-[#0D1318] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="admin-sim-title" className="text-base font-bold text-white flex items-center gap-2">
                  <Lock size={16} className="text-emerald-400" />
                  Admin Gameweek Simulation
                </h2>
                <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                  Gameweek simulation is restricted to admins. Enter the admin passcode to settle GW {overview.currentGameweek} fixtures and advance prices.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                disabled={simulating}
                onClick={() => setShowAdminSim(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/[0.06] hover:text-white disabled:opacity-50"
              >
                <X size={16} />
              </button>
            </div>

            <form
              className="mt-5 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void handleSimulateGw();
              }}
            >
              <div>
                <label htmlFor="admin-sim-passcode" className="block text-xs font-medium text-slate-300">
                  Admin Passcode
                </label>
                <input
                  id="admin-sim-passcode"
                  type="password"
                  autoComplete="off"
                  value={adminPasscode}
                  onChange={(e) => {
                    setAdminPasscode(e.target.value);
                    if (adminSimError) setAdminSimError(null);
                  }}
                  placeholder="Enter admin passcode"
                  disabled={simulating}
                  className="mt-1.5 w-full rounded-xl border border-white/[0.12] bg-[#070B0E] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400/60 focus:outline-none disabled:opacity-60"
                />
              </div>

              {adminSimError && (
                <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {adminSimError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={simulating}
                  onClick={() => setShowAdminSim(false)}
                  className="rounded-xl border border-white/[0.12] px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/[0.06] hover:text-white disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={simulating}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#22C55E] px-4 py-2 text-xs font-bold text-black hover:bg-[#16A34A] transition-colors disabled:opacity-60"
                >
                  {simulating && <Loader2 size={14} className="animate-spin" />}
                  <span>Simulate GW {overview.currentGameweek}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
