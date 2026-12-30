import { type ReactNode, useEffect, lazy, Suspense } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { usePrivy } from '@privy-io/react-auth';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { LayoutShell } from '@/components/layout-shell';
import { KycOnboardingModal } from '@/components/kyc-onboarding-modal';
import { DepositSheet } from '@/components/deposit-sheet';
import { KycProvider } from '@/lib/kyc';
import { DepositSheetProvider } from '@/lib/deposit-sheet';
import { SportsbookProvider } from '@/lib/sportsbook';
import { Link, Route, Switch, Router as WouterRouter, useLocation } from 'wouter';
import { initTelegramWebApp, getStartParam } from '@/lib/telegram';

const MarketsHome = lazy(() =>
  import('@/components/markets-home').then((m) => ({ default: m.MarketsHome }))
);
const DiscoverPage = lazy(() =>
  import('@/components/discover-page').then((m) => ({ default: m.DiscoverPage }))
);
const ProfilePage = lazy(() =>
  import('@/components/profile-page').then((m) => ({ default: m.ProfilePage }))
);
const MyBets = lazy(() =>
  import('@/components/my-bets').then((m) => ({ default: m.MyBets }))
);
const CryptoWalletDashboard = lazy(() =>
  import('@/components/crypto-wallet-dashboard').then((m) => ({ default: m.CryptoWalletDashboard }))
);
const PvPLobby = lazy(() =>
  import('@/components/pvp-lobby').then((m) => ({ default: m.PvPLobby }))
);
const PoolGamePage = lazy(() =>
  import('@/components/pool-game').then((m) => ({ default: m.PoolGamePage }))
);
const PotWheelGamePage = lazy(() =>
  import('@/components/pot-wheel-game').then((m) => ({ default: m.PotWheelGamePage }))
);
const PenaltyShootoutPage = lazy(() =>
  import('@/components/penalty-shootout').then((m) => ({ default: m.PenaltyShootoutPage }))
);
const GlobalChatPage = lazy(() =>
  import('@/components/global-chat').then((m) => ({ default: m.GlobalChatPage }))
);
const SportsbookPage = lazy(() =>
  import('@/components/sportsbook-page').then((m) => ({ default: m.SportsbookPage }))
);
const FantasyFootballPage = lazy(() =>
  import('@/components/fantasy/fantasy-page').then((m) => ({ default: m.FantasyFootballPage }))
);

const PENDING_DEEP_LINK_KEY = 'sidebet_pending_market_open';

const queryClient = new QueryClient();

function Discover() {
  return <DiscoverPage />;
}

function Markets() {
  return <MarketsHome />;
}

function WalletPortfolio() {
  return <CryptoWalletDashboard />;
}

function GlobalChat() {
  return <GlobalChatPage />;
}

function NotFoundPage() {
  return (
    <div className="px-3 pt-16 text-center">
      <p className="text-sm text-slate-400">Page not found</p>
      <Link href="/" className="mt-2 inline-block text-sm text-emerald-400 underline">Return Home</Link>
    </div>
  );
}

function Router() {
  const { ready, authenticated } = usePrivy();
  const [location, setLocation] = useLocation();

  const unlocked = Boolean(authenticated);

  useEffect(() => {
    initTelegramWebApp();

    // Deep link: t.me/bot/app?startapp=market_<id>
    const start = getStartParam();
    if (start && start.startsWith('market_')) {
      const marketId = start.slice('market_'.length);
      if (marketId) {
        try {
          sessionStorage.setItem(PENDING_DEEP_LINK_KEY, marketId);
        } catch {}
        if (unlocked) {
          setLocation(`/markets?open=${encodeURIComponent(marketId)}`);
        }
      }
    }
  }, [setLocation, unlocked]);

  useEffect(() => {
    if (unlocked) {
      try {
        const pendingId = sessionStorage.getItem(PENDING_DEEP_LINK_KEY);
        if (pendingId) {
          sessionStorage.removeItem(PENDING_DEEP_LINK_KEY);
          setLocation(`/markets?open=${encodeURIComponent(pendingId)}`);
        }
      } catch {}
    }
  }, [unlocked, setLocation]);

  useEffect(() => {
    if (ready && !unlocked && location !== '/') {
      setLocation('/');
    }
  }, [ready, unlocked, location, setLocation]);

  // Until signed in, users remain on the Discover page showing Markets + PvP
  if (!unlocked) {
    return (
      <ErrorRouted>
        <Discover />
      </ErrorRouted>
    );
  }

  return (
    <ErrorRouted>
      <Switch>
        <Route path="/" component={Discover} />
        <Route path="/dashboard" component={Discover} />
        <Route path="/markets" component={Markets} />
        <Route path="/sportsbook" component={SportsbookPage} />
        <Route path="/sports" component={SportsbookPage} />
        <Route path="/fantasy" component={FantasyFootballPage} />
        <Route path="/pvp" component={PvPLobby} />
        <Route path="/games/pool" component={PoolGamePage} />
        <Route path="/pvp/pool" component={PoolGamePage} />
        <Route path="/pvp/pool/:id" component={PoolGamePage} />
        <Route path="/games/wheel" component={PotWheelGamePage} />
        <Route path="/pvp/wheel" component={PotWheelGamePage} />
        <Route path="/pvp/wheel/:id" component={PotWheelGamePage} />
        <Route path="/games/penalty" component={PenaltyShootoutPage} />
        <Route path="/pvp/penalty" component={PenaltyShootoutPage} />
        <Route path="/pvp/penalty/:id" component={PenaltyShootoutPage} />
        <Route path="/trending">{() => <MarketsHome defaultCategory="All" />}</Route>
        <Route path="/crypto">{() => <MarketsHome defaultCategory="Crypto" />}</Route>
        <Route path="/politics">{() => <MarketsHome defaultCategory="Politics" />}</Route>
        <Route path="/nigerian-politics">{() => <MarketsHome defaultCategory="Nigerian Politics" />}</Route>
        <Route path="/finance">{() => <MarketsHome defaultCategory="Finance" />}</Route>
        <Route path="/lifestyle">{() => <MarketsHome defaultCategory="Lifestyle" />}</Route>
        <Route path="/my-bets" component={MyBets} />
        <Route path="/portfolio" component={WalletPortfolio} />
        <Route path="/wallet" component={WalletPortfolio} />
        <Route path="/cashier" component={WalletPortfolio} />
        <Route path="/chat" component={GlobalChat} />
        <Route path="/leaderboard" component={GlobalChat} />
        <Route path="/profile" component={ProfilePage} />
        <Route path="/admin">{() => <MarketsHome openAdminOnMount />}</Route>
        <Route component={NotFoundPage} />
      </Switch>
    </ErrorRouted>
  );
}

function ErrorRouted({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function RouteFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center px-4 text-sm text-slate-400">
      Loading…
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <KycProvider>
          <DepositSheetProvider>
            <SportsbookProvider>
              <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
                <LayoutShell>
                  <Suspense fallback={<RouteFallback />}>
                    <Router />
                  </Suspense>
                </LayoutShell>
                <KycOnboardingModal />
                <DepositSheet />
              </WouterRouter>
            </SportsbookProvider>
          </DepositSheetProvider>
          <Toaster />
        </KycProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
