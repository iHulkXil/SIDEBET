import { useCallback, useEffect, useRef, useState } from 'react';
import { usePrivy } from '@privy-io/react-auth';
import { triggerHaptic, triggerHapticNotification } from '@/lib/telegram';

export const MAX_DAILY_BALLS = 1;
export const BALL_UPDATED_EVENT = 'sidebet:ball-updated';
export const NEED_BALL_EVENT = 'sidebet:need-ball';

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api').replace(/\/$/, '');

export type BallGameKey = 'pool' | 'wheel' | 'penalty';

export interface BallStatusPayload {
  authenticated: boolean;
  balls: number;
  ballsRemaining: number;
  maxDaily: number;
  claimed: boolean;
  canClaim: boolean;
  canPlayRanked: boolean;
  utcDate: string;
  startsAt: string;
  expiresAt: string;
  secondsUntilBurst: number;
  grantedAt: string | null;
  consumedAt: string | null;
  consumedGame: string | null;
  cycleLabel: string;
}

export interface ConsumeBallResult {
  ok: boolean;
  depleted?: boolean;
  needsAuth?: boolean;
  error?: string;
  ballsRemaining?: number;
  matchKey?: string;
}

function getFallbackUtcBounds() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const utcDate = `${y}-${m}-${d}`;
  const startsAt = `${utcDate}T00:00:00.000Z`;
  const expiresAt = `${utcDate}T23:59:59.999Z`;
  const secondsUntilBurst = Math.max(0, Math.floor((new Date(expiresAt).getTime() - now.getTime()) / 1000));
  return { utcDate, startsAt, expiresAt, secondsUntilBurst };
}

function buildInitialStatus(authenticated: boolean): BallStatusPayload {
  const bounds = getFallbackUtcBounds();
  return {
    authenticated,
    balls: 0,
    ballsRemaining: 0,
    maxDaily: MAX_DAILY_BALLS,
    claimed: false,
    canClaim: false,
    canPlayRanked: false,
    ...bounds,
    grantedAt: null,
    consumedAt: null,
    consumedGame: null,
    cycleLabel: '00:00–23:59:59 UTC',
  };
}

export function formatUtcCountdown(expiresAtIso: string, nowMs = Date.now()): string {
  const expMs = new Date(expiresAtIso).getTime();
  const diffSec = Number.isFinite(expMs) ? Math.max(0, Math.floor((expMs - nowMs) / 1000)) : 0;
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function broadcastBallUpdate(payload: BallStatusPayload) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<BallStatusPayload>(BALL_UPDATED_EVENT, { detail: payload }));
  }
}

export function dispatchNeedBallModal(game?: string) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NEED_BALL_EVENT, { detail: { game } }));
  }
}

export function useBallEconomy() {
  const { ready, authenticated, getAccessToken } = usePrivy();
  const [status, setStatus] = useState<BallStatusPayload>(() => buildInitialStatus(Boolean(authenticated)));
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [consuming, setConsuming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const lastUtcDateRef = useRef<string>(status.utcDate);

  const refresh = useCallback(async (): Promise<BallStatusPayload | null> => {
    try {
      setError(null);
      const token = authenticated ? await getAccessToken().catch(() => null) : null;
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(`${API_BASE}/ball/status`, { headers });
      const data = (await res.json().catch(() => null)) as BallStatusPayload | null;
      if (!res.ok || !data || typeof data.ballsRemaining !== 'number') {
        throw new Error('Could not load daily ball status.');
      }
      lastUtcDateRef.current = data.utcDate;
      setStatus(data);
      broadcastBallUpdate(data);
      return data;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach ball server.');
      return null;
    } finally {
      setLoading(false);
    }
  }, [authenticated, getAccessToken]);

  // Fetch on mount and when auth changes
  useEffect(() => {
    if (!ready) return;
    void refresh();
  }, [ready, authenticated, refresh]);

  // Sync updates across header, lobby, and game views
  useEffect(() => {
    const handleSync = (evt: Event) => {
      const detail = (evt as CustomEvent<BallStatusPayload>).detail;
      if (detail && typeof detail.ballsRemaining === 'number') {
        setStatus(detail);
      }
    };
    window.addEventListener(BALL_UPDATED_EVENT, handleSync);
    return () => window.removeEventListener(BALL_UPDATED_EVENT, handleSync);
  }, []);

  // Live 1-second UTC countdown timer; refresh automatically when day rolls over
  useEffect(() => {
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      const todayUtc = new Date(current).toISOString().slice(0, 10);
      if (todayUtc !== lastUtcDateRef.current) {
        lastUtcDateRef.current = todayUtc;
        void refresh();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const claimBall = useCallback(async () => {
    if (!authenticated) {
      return { ok: false, needsAuth: true, error: 'Sign in to claim your daily ball.' };
    }
    setClaiming(true);
    setError(null);
    try {
      const token = await getAccessToken().catch(() => null);
      if (!token) {
        return { ok: false, needsAuth: true, error: 'Session expired. Please sign in again.' };
      }
      const res = await fetch(`${API_BASE}/ball/claim`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Could not claim daily ball.');
      }
      if (typeof data?.ballsRemaining === 'number') {
        setStatus(data as BallStatusPayload);
        broadcastBallUpdate(data as BallStatusPayload);
      }
      triggerHapticNotification('success');
      return { ok: true, status: data as BallStatusPayload };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not claim daily ball.';
      setError(msg);
      return { ok: false, error: msg };
    } finally {
      setClaiming(false);
    }
  }, [authenticated, getAccessToken]);

  const consumeBall = useCallback(
    async (game: BallGameKey, matchKey?: string): Promise<ConsumeBallResult> => {
      if (!authenticated) {
        return { ok: false, needsAuth: true, error: 'Sign in first to enter ranked PvP.' };
      }
      setConsuming(true);
      setError(null);
      try {
        const token = await getAccessToken().catch(() => null);
        if (!token) {
          return { ok: false, needsAuth: true, error: 'Session expired. Please sign in again.' };
        }
        const res = await fetch(`${API_BASE}/ball/consume`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ game, matchKey }),
        });
        const data = await res.json().catch(() => ({}));
        if (typeof data?.ballsRemaining === 'number') {
          setStatus(data as BallStatusPayload);
          broadcastBallUpdate(data as BallStatusPayload);
        }
        if (res.status === 402) {
          triggerHapticNotification('warning');
          return {
            ok: false,
            depleted: true,
            ballsRemaining: 0,
            error:
              typeof data?.error === 'string'
                ? data.error
                : 'Your daily ball has been used. Next ball unlocks at 00:00 UTC.',
          };
        }
        if (!res.ok) {
          return {
            ok: false,
            error: typeof data?.error === 'string' ? data.error : 'Could not enter ranked match.',
          };
        }
        triggerHaptic('light');
        return {
          ok: true,
          ballsRemaining: data.ballsRemaining ?? 0,
          matchKey: typeof data?.matchKey === 'string' ? data.matchKey : matchKey,
        };
      } catch {
        return {
          ok: false,
          error: 'Could not reach the ball server. Please try again.',
        };
      } finally {
        setConsuming(false);
      }
    },
    [authenticated, getAccessToken],
  );

  const countdownLabel = formatUtcCountdown(status.expiresAt, nowMs);

  return {
    status,
    balls: status.ballsRemaining,
    maxDaily: status.maxDaily,
    utcDate: status.utcDate,
    expiresAt: status.expiresAt,
    countdownLabel,
    canClaim: status.canClaim,
    canPlayRanked: Boolean(authenticated) && status.ballsRemaining >= 1,
    loading,
    claiming,
    consuming,
    error,
    authenticated: Boolean(authenticated),
    refresh,
    claimBall,
    consumeBall,
  };
}
