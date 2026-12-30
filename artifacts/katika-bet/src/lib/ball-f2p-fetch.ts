/**
 * Free-to-play intercept: rewrite legacy /api/pvp/stake → /api/ball/consume
 * so pool/wheel/penalty never debit USD even if a stale client path remains.
 */
export function installBallF2PFetchIntercept() {
  if (typeof window === 'undefined') return;
  const w = window as Window & { __sidebetBallF2P?: boolean };
  if (w.__sidebetBallF2P) return;
  w.__sidebetBallF2P = true;

  const original = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    let url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : (input as Request).url;

    const isStake =
      /\/api\/pvp\/stake(?:\?|$)/.test(url) ||
      /\/pvp\/stake(?:\?|$)/.test(url);

    if (!isStake) {
      return original(input as RequestInfo, init);
    }

    const pathname = window.location.pathname || '';
    let game = /\/games\/wheel/.test(pathname)
      ? 'wheel'
      : /\/games\/penalty/.test(pathname)
        ? 'penalty'
        : 'pool';
    let matchKey: string | undefined;
    try {
      const raw = init?.body;
      if (typeof raw === 'string') {
        const parsed = JSON.parse(raw) as { game?: string; matchKey?: string };
        if (parsed.game && ['pool', 'wheel', 'penalty'].includes(parsed.game.toLowerCase())) {
          game = parsed.game.toLowerCase();
        }
        if (parsed.matchKey) matchKey = String(parsed.matchKey);
      }
    } catch {
      /* ignore */
    }

    const newUrl = url
      .replace(/\/api\/pvp\/stake/, '/api/ball/consume')
      .replace(/\/pvp\/stake/, '/ball/consume');

    const headers = new Headers(init?.headers || {});
    headers.set('Content-Type', 'application/json');

    return original(newUrl, {
      ...init,
      method: 'POST',
      headers,
      body: JSON.stringify({ game, matchKey }),
    });
  };
}
