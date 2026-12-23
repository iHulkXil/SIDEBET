import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { usePrivy } from '@privy-io/react-auth';
import { useToast } from '@/hooks/use-toast';
import { applyServerLedgerUpdate, useUserWalletBalance } from '@/lib/balance';
import { useDepositSheet } from '@/lib/deposit-sheet';
import { pushNotification } from '@/lib/notifications';
import { useSidebetAuth } from '@/lib/auth';

export type SportCategory =
  | 'football'
  | 'eafc27'
  | 'basketball'
  | 'nba2k'
  | 'tennis'
  | 'mma'
  | 'nfl'
  | 'cfb'
  | 'baseball'
  | 'hockey'
  | 'rugby';
export type MarketKey =
  | 'h2h'
  | 'totals'
  | 'spreads'
  | 'double_chance'
  | 'btts'
  | 'draw_no_bet'
  | 'odd_even';
export type EventStatus = 'live' | 'upcoming' | 'finished' | 'postponed';
export type LegStatus = 'open' | 'won' | 'lost' | 'void';
export type TicketStatus = 'open' | 'won' | 'lost' | 'void';

export interface SportsOutcome {
  id: string;
  name: string;
  label: string;
  price: number;
  point?: number;
}

export interface SportsMarket {
  key: MarketKey;
  label: string;
  outcomes: SportsOutcome[];
}

export interface SportsEvent {
  id: string;
  provider: 'the_odds_api' | 'espn_public_live' | 'virtual_esports';
  sport: SportCategory;
  sportKey: string;
  leagueId: string;
  leagueTitle: string;
  homeTeam: string;
  awayTeam: string;
  homeShort: string;
  awayShort: string;
  commenceTime: string;
  status: EventStatus;
  statusDetail: string;
  score?: {
    home: number;
    away: number;
  };
  markets: SportsMarket[];
  updatedAt: string;
}

export interface BetslipSelection {
  legId: string;
  eventId: string;
  sport: SportCategory;
  leagueTitle: string;
  homeTeam: string;
  awayTeam: string;
  commenceTime: string;
  marketKey: MarketKey;
  marketLabel: string;
  outcomeId: string;
  selectionName: string;
  selectionLabel: string;
  point?: number;
  odds: number;
}

export interface SportsTicketLeg {
  legId: string;
  eventId: string;
  sport: SportCategory;
  leagueTitle: string;
  homeTeam: string;
  awayTeam: string;
  commenceTime: string;
  marketKey: MarketKey;
  marketLabel: string;
  outcomeId: string;
  selectionName: string;
  selectionLabel: string;
  point?: number;
  odds: number;
  status: LegStatus;
  scoreSnapshot?: {
    home: number;
    away: number;
  };
  eventStatusDetail?: string;
}

export interface SportsTicket {
  id: string;
  userId: string;
  mode: 'single' | 'multi';
  stakeUsd: number;
  totalOdds: number;
  potentialPayoutUsd: number;
  payoutUsd: number;
  status: TicketStatus;
  legs: SportsTicketLeg[];
  createdAt: string;
  settledAt?: string;
  settledBy?: 'auto_scores_engine';
}

const SLIP_STORAGE_KEY = 'sidebet_sportsbook_slip_v1';
const API_BASE = import.meta.env.VITE_API_BASE || '';

interface StoredSlip {
  mode: 'single' | 'multi';
  selections: BetslipSelection[];
  singleStakes: Record<string, string>;
  multiStake: string;
}

function loadStoredSlip(): StoredSlip {
  try {
    const raw = localStorage.getItem(SLIP_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredSlip>;
      return {
        mode: parsed.mode === 'multi' ? 'multi' : 'single',
        selections: Array.isArray(parsed.selections) ? parsed.selections : [],
        singleStakes:
          parsed.singleStakes && typeof parsed.singleStakes === 'object'
            ? parsed.singleStakes
            : {},
        multiStake: typeof parsed.multiStake === 'string' ? parsed.multiStake : '5',
      };
    }
  } catch {}
  return { mode: 'single', selections: [], singleStakes: {}, multiStake: '5' };
}

interface SportsbookContextValue {
  mode: 'single' | 'multi';
  setMode: (mode: 'single' | 'multi') => void;
  selections: BetslipSelection[];
  singleStakes: Record<string, string>;
  setSingleStake: (legId: string, val: string) => void;
  applyStakeToAllSingles: (val: string) => void;
  multiStake: string;
  setMultiStake: (val: string) => void;
  isSelected: (eventId: string, marketKey: MarketKey, outcomeId: string) => boolean;
  toggleSelection: (
    event: SportsEvent,
    market: SportsMarket,
    outcome: SportsOutcome,
  ) => void;
  removeLeg: (legId: string) => void;
  clearSlip: () => void;
  totalOdds: number;
  totalStakeUsd: number;
  potentialPayoutUsd: number;
  placing: boolean;
  placeBets: () => Promise<boolean>;
  tickets: SportsTicket[];
  ticketsLoading: boolean;
  refreshTickets: (forceSettle?: boolean) => Promise<void>;
  activeSlipTab: 'slip' | 'tickets';
  setActiveSlipTab: (tab: 'slip' | 'tickets') => void;
  mobileDrawerOpen: boolean;
  setMobileDrawerOpen: (open: boolean) => void;
}

const SportsbookContext = createContext<SportsbookContextValue | null>(null);

export function SportsbookProvider({ children }: { children: ReactNode }) {
  const { authenticated, user, getAccessToken } = usePrivy();
  const { openAuthModal } = useSidebetAuth();
  const { openDepositSheet } = useDepositSheet();
  const { applySummary, refreshBalance } = useUserWalletBalance();
  const { toast } = useToast();

  const initial = useMemo(() => loadStoredSlip(), []);
  const [mode, setModeState] = useState<'single' | 'multi'>(initial.mode);
  const [selections, setSelections] = useState<BetslipSelection[]>(initial.selections);
  const [singleStakes, setSingleStakes] = useState<Record<string, string>>(initial.singleStakes);
  const [multiStake, setMultiStake] = useState<string>(initial.multiStake);
  const [placing, setPlacing] = useState(false);
  const [tickets, setTickets] = useState<SportsTicket[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [activeSlipTab, setActiveSlipTab] = useState<'slip' | 'tickets'>('slip');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  useEffect(() => {
    try {
      const payload: StoredSlip = {
        mode,
        selections,
        singleStakes,
        multiStake,
      };
      localStorage.setItem(SLIP_STORAGE_KEY, JSON.stringify(payload));
    } catch {}
  }, [mode, selections, singleStakes, multiStake]);

  // If switching to multi, deduplicate any same-event legs cleanly
  const setMode = useCallback((nextMode: 'single' | 'multi') => {
    setModeState(nextMode);
    if (nextMode === 'multi') {
      setSelections((prev) => {
        const seenEvents = new Set<string>();
        const deduped: BetslipSelection[] = [];
        for (const leg of prev) {
          if (!seenEvents.has(leg.eventId)) {
            seenEvents.add(leg.eventId);
            deduped.push(leg);
          }
        }
        return deduped;
      });
    }
  }, []);

  const isSelected = useCallback(
    (eventId: string, marketKey: MarketKey, outcomeId: string) =>
      selections.some(
        (s) => s.eventId === eventId && s.marketKey === marketKey && s.outcomeId === outcomeId,
      ),
    [selections],
  );

  const toggleSelection = useCallback(
    (event: SportsEvent, market: SportsMarket, outcome: SportsOutcome) => {
      const legId = `${event.id}:${market.key}:${outcome.id}`;
      setActiveSlipTab('slip');

      setSelections((prev) => {
        const exists = prev.some((s) => s.legId === legId);
        if (exists) {
          return prev.filter((s) => s.legId !== legId);
        }

        const newLeg: BetslipSelection = {
          legId,
          eventId: event.id,
          sport: event.sport,
          leagueTitle: event.leagueTitle,
          homeTeam: event.homeTeam,
          awayTeam: event.awayTeam,
          commenceTime: event.commenceTime,
          marketKey: market.key,
          marketLabel: market.label,
          outcomeId: outcome.id,
          selectionName: outcome.name,
          selectionLabel: outcome.label,
          point: outcome.point,
          odds: outcome.price,
        };

        // In Multi mode, keep at most one pick per match (SportyBet rule)
        if (mode === 'multi') {
          const sameMatchIdx = prev.findIndex((s) => s.eventId === event.id);
          if (sameMatchIdx >= 0) {
            const copy = [...prev];
            copy[sameMatchIdx] = newLeg;
            toast({
              title: 'Match pick updated',
              description: `Switched ${event.homeShort} vs ${event.awayShort} pick to ${outcome.label} (${outcome.price.toFixed(2)}).`,
            });
            return copy;
          }
        }

        if (prev.length >= 15) {
          toast({
            title: 'Betslip limit reached',
            description: 'Maximum 15 selections allowed per betslip.',
            variant: 'destructive',
          });
          return prev;
        }

        // Default single stake to $5 when newly added
        setSingleStakes((st) => (st[legId] ? st : { ...st, [legId]: '5' }));
        return [...prev, newLeg];
      });
    },
    [mode, toast],
  );

  const removeLeg = useCallback((legId: string) => {
    setSelections((prev) => prev.filter((s) => s.legId !== legId));
  }, []);

  const clearSlip = useCallback(() => {
    setSelections([]);
  }, []);

  const setSingleStake = useCallback((legId: string, val: string) => {
    setSingleStakes((prev) => ({ ...prev, [legId]: val }));
  }, []);

  const applyStakeToAllSingles = useCallback(
    (val: string) => {
      setSingleStakes((prev) => {
        const next = { ...prev };
        for (const leg of selections) {
          next[leg.legId] = val;
        }
        return next;
      });
    },
    [selections],
  );

  const totalOdds = useMemo(() => {
    if (selections.length === 0) return 0;
    if (mode === 'multi') {
      const prod = selections.reduce((acc, s) => acc * s.odds, 1);
      return Number(Math.min(5000, prod).toFixed(2));
    }
    return Number(selections.reduce((acc, s) => acc + s.odds, 0).toFixed(2));
  }, [selections, mode]);

  const totalStakeUsd = useMemo(() => {
    if (selections.length === 0) return 0;
    if (mode === 'multi') {
      const parsed = Number(multiStake);
      return Number.isFinite(parsed) && parsed > 0 ? Number(parsed.toFixed(2)) : 0;
    }
    let sum = 0;
    for (const leg of selections) {
      const val = Number(singleStakes[leg.legId] ?? 0);
      if (Number.isFinite(val) && val > 0) sum += val;
    }
    return Number(sum.toFixed(2));
  }, [selections, mode, multiStake, singleStakes]);

  const potentialPayoutUsd = useMemo(() => {
    if (selections.length === 0) return 0;
    if (mode === 'multi') {
      return Number((totalStakeUsd * totalOdds).toFixed(2));
    }
    let sum = 0;
    for (const leg of selections) {
      const val = Number(singleStakes[leg.legId] ?? 0);
      if (Number.isFinite(val) && val > 0) sum += val * leg.odds;
    }
    return Number(sum.toFixed(2));
  }, [selections, mode, totalStakeUsd, totalOdds, singleStakes]);

  const refreshTickets = useCallback(
    async (forceSettle = false) => {
      if (!authenticated) {
        setTickets([]);
        return;
      }
      setTicketsLoading(true);
      try {
        const token = await getAccessToken();
        if (!token) return;
        const endpoint = forceSettle
          ? `${API_BASE}/api/sportsbook/settle-due`
          : `${API_BASE}/api/sportsbook/tickets`;
        const res = await fetch(endpoint, {
          method: forceSettle ? 'POST' : 'GET',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data?.tickets)) {
          setTickets(data.tickets);
        }
        if (data?.summary) {
          applySummary(data.summary);
        }
        if (typeof data?.newlySettled === 'number' && data.newlySettled > 0) {
          void refreshBalance();
          toast({
            title: 'Tickets Auto-Settled',
            description: `${data.newlySettled} ticket${data.newlySettled > 1 ? 's' : ''} graded against official live scores.`,
          });
        }
      } catch (err) {
        console.warn('Failed to refresh sportsbook tickets:', err);
      } finally {
        setTicketsLoading(false);
      }
    },
    [authenticated, getAccessToken, applySummary, refreshBalance, toast],
  );

  useEffect(() => {
    if (authenticated) {
      void refreshTickets(false);
    } else {
      setTickets([]);
    }
  }, [authenticated, refreshTickets]);

  const placeBets = useCallback(async (): Promise<boolean> => {
    if (!authenticated) {
      openAuthModal();
      return false;
    }
    if (selections.length === 0) {
      toast({
        title: 'Empty betslip',
        description: 'Tap any match odds to add a selection.',
        variant: 'destructive',
      });
      return false;
    }
    if (mode === 'multi' && selections.length < 2) {
      toast({
        title: 'Add 1 more pick',
        description: 'Multi accumulator requires at least 2 different matches.',
        variant: 'destructive',
      });
      return false;
    }

    setPlacing(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        openAuthModal();
        return false;
      }

      const stakesPayload: Record<string, number> = {};
      if (mode === 'single') {
        for (const leg of selections) {
          stakesPayload[leg.legId] = Number(singleStakes[leg.legId] ?? 0);
        }
      }

      const res = await fetch(`${API_BASE}/api/sportsbook/bets`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          mode,
          selections: selections.map((s) => ({
            eventId: s.eventId,
            marketKey: s.marketKey,
            outcomeId: s.outcomeId,
          })),
          stakes: stakesPayload,
          multiStakeUsd: Number(multiStake),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.status === 402 || data?.code === 'INSUFFICIENT_BALANCE') {
        const shortfall = Number(data?.shortfallUsd ?? 5);
        openDepositSheet({
          initialTab: 'deposit',
          suggestedUsd: Math.max(5, Math.ceil(shortfall)),
          reason: data?.error || 'Top up your balance to place this betslip.',
        });
        return false;
      }

      if (!res.ok) {
        toast({
          title: 'Bet could not be placed',
          description: data?.error || 'Please verify your stakes and selections.',
          variant: 'destructive',
        });
        return false;
      }

      if (data?.summary) {
        applySummary(data.summary);
      } else {
        void refreshBalance();
      }

      const createdCount = Array.isArray(data?.tickets) ? data.tickets.length : 1;
      toast({
        title: mode === 'multi' ? 'Accumulator Placed!' : `${createdCount} Single Bet${createdCount > 1 ? 's' : ''} Placed!`,
        description: `Staked $${totalStakeUsd.toFixed(2)} · Auto-settles at full time.`,
      });

      pushNotification({
        title: mode === 'multi' ? 'Multi Accumulator Active' : 'Sportsbook Bet Placed',
        message: `$${totalStakeUsd.toFixed(2)} placed for $${potentialPayoutUsd.toFixed(2)} potential payout.`,
        type: 'stake',
        href: '/sportsbook',
        userId: user?.id,
      });

      setSelections([]);
      setActiveSlipTab('tickets');
      void refreshTickets(false);
      return true;
    } catch (err: any) {
      toast({
        title: 'Network error',
        description: err?.message || 'Could not reach sportsbook server.',
        variant: 'destructive',
      });
      return false;
    } finally {
      setPlacing(false);
    }
  }, [
    authenticated,
    openAuthModal,
    selections,
    mode,
    getAccessToken,
    singleStakes,
    multiStake,
    openDepositSheet,
    applySummary,
    refreshBalance,
    toast,
    totalStakeUsd,
    potentialPayoutUsd,
    user?.id,
    refreshTickets,
  ]);

  const value: SportsbookContextValue = {
    mode,
    setMode,
    selections,
    singleStakes,
    setSingleStake,
    applyStakeToAllSingles,
    multiStake,
    setMultiStake,
    isSelected,
    toggleSelection,
    removeLeg,
    clearSlip,
    totalOdds,
    totalStakeUsd,
    potentialPayoutUsd,
    placing,
    placeBets,
    tickets,
    ticketsLoading,
    refreshTickets,
    activeSlipTab,
    setActiveSlipTab,
    mobileDrawerOpen,
    setMobileDrawerOpen,
  };

  return <SportsbookContext.Provider value={value}>{children}</SportsbookContext.Provider>;
}

export function useSportsbook(): SportsbookContextValue {
  const ctx = useContext(SportsbookContext);
  if (!ctx) {
    throw new Error('useSportsbook must be used within SportsbookProvider');
  }
  return ctx;
}
