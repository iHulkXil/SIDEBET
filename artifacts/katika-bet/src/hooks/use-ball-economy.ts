import { useCallback, useEffect, useState } from 'react';
import { usePrivy } from '@privy-io/react-auth';

export interface BallStatus {
  emoji: string;
  symbol: string;
  balls: number;
  dayKey: string;
  grantedAt: string;
  expiresAt: string;
  msUntilBurst: number;
  gamesPlayedToday: number;
  ballsPerDay: number;
  costPerGame: number;
  freeToPlay: boolean;
  message: string;
}

const DEFAULT: BallStatus = {
  emoji: '⚽',
  symbol: 'BALL',
  balls: 0,
  dayKey: '',
  grantedAt: '',
  expiresAt: '',
  msUntilBurst: 0,
  gamesPlayedToday: 0,
  ballsPerDay: 1,
  costPerGame: 1,
  freeToPlay: true,
  message: 'Loading ⚽…',
};

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api').replace(/\/$/, '');

export function useBallEconomy() {
  const { authenticated, getAccessToken } = usePrivy();
  const [status, setStatus] = useState<BallStatus>(DEFAULT);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const headers: Record<string, string> = {};
      if (authenticated) {
        const token = await getAccessToken().catch(() => null);
        if (token) headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch(`${API_BASE}/ball/status`, { headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not load ⚽ status');
      setStatus({
        emoji: data.emoji ?? '⚽',
        symbol: data.symbol ?? 'BALL',
        balls: Number(data.balls ?? 0),
        dayKey: String(data.dayKey ?? ''),
        grantedAt: String(data.grantedAt ?? ''),
        expiresAt: String(data.expiresAt ?? ''),
        msUntilBurst: Number(data.msUntilBurst ?? 0),
        gamesPlayedToday: Number(data.gamesPlayedToday ?? 0),
        ballsPerDay: Number(data.ballsPerDay ?? 1),
        costPerGame: Number(data.costPerGame ?? 1),
        freeToPlay: Boolean(data.freeToPlay ?? true),
        message: String(data.message ?? ''),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : '⚽ status failed');
    } finally {
      setLoading(false);
    }
  }, [authenticated, getAccessToken]);

  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => void refresh(), 60_000);
    return () => window.clearInterval(t);
  }, [refresh]);

  const claimDaily = useCallback(async () => {
    const token = authenticated ? await getAccessToken().catch(() => null) : null;
    if (!token) return { ok: false as const, error: 'Sign in to claim daily ⚽' };
    const res = await fetch(`${API_BASE}/ball/claim`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false as const, error: data?.error || 'Claim failed' };
    await refresh();
    return { ok: true as const, balls: Number(data.balls ?? 0) };
  }, [authenticated, getAccessToken, refresh]);

  const consumeBall = useCallback(
    async (game: string) => {
      const token = authenticated ? await getAccessToken().catch(() => null) : null;
      if (!token) return { ok: false as const, error: 'Sign in to play' };
      const res = await fetch(`${API_BASE}/ball/consume`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ game }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false as const, error: data?.error || 'Need 1 ⚽ to play' };
      await refresh();
      return { ok: true as const, balls: Number(data.balls ?? 0) };
    },
    [authenticated, getAccessToken, refresh],
  );

  return {
    status,
    balls: status.balls,
    loading,
    error,
    refresh,
    claimDaily,
    consumeBall,
    hasBall: status.balls >= 1,
  };
}
