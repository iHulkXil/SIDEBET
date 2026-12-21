import { createRoot } from 'react-dom/client';
import { PrivyProvider, type PrivyClientConfig } from '@privy-io/react-auth';
import { createSolanaRpc, createSolanaRpcSubscriptions } from '@solana/kit';

import App from './App';
import { ErrorBoundary } from '@/components/error-boundary';
import { ServerSessionSync } from '@/components/server-session';
import { SidebetAuthProvider } from '@/lib/auth';
import { base, mainnet, arbitrum, polygon } from '@/lib/mainnet-chains';
import {
  SOLANA_CAIP_CHAIN,
  SOLANA_CLUSTER_NAME,
  SOLANA_RPC_URL,
  SOLANA_WS_URL,
} from '@/lib/solana-config';

import './game-motion.css';

export { SOLANA_CAIP_CHAIN, SOLANA_CLUSTER_NAME, SOLANA_RPC_URL, SOLANA_WS_URL };

const privyAppId = (import.meta.env.VITE_PRIVY_APP_ID || 'cmske7xuh00750djms91aexl3').trim();

function buildSolanaRpcs(): NonNullable<PrivyClientConfig['solana']>['rpcs'] | undefined {
  try {
    if (SOLANA_CAIP_CHAIN === 'solana:devnet') {
      return {
        'solana:devnet': {
          rpc: createSolanaRpc(SOLANA_RPC_URL),
          rpcSubscriptions: createSolanaRpcSubscriptions(SOLANA_WS_URL),
        },
      } as NonNullable<PrivyClientConfig['solana']>['rpcs'];
    }
    return {
      'solana:mainnet': {
        rpc: createSolanaRpc(SOLANA_RPC_URL),
        rpcSubscriptions: createSolanaRpcSubscriptions(SOLANA_WS_URL),
      },
    } as NonNullable<PrivyClientConfig['solana']>['rpcs'];
  } catch (err) {
    console.warn('Solana RPC client initialization skipped:', err);
    return undefined;
  }
}

function signalReady() {
  try {
    window.dispatchEvent(new Event('sidebet-ready'));
    const hide = (window as unknown as { __SIDEBET_HIDE_SPLASH__?: () => void }).__SIDEBET_HIDE_SPLASH__;
    if (typeof hide === 'function') hide();
  } catch {
    /* ignore */
  }
}

export function mountApp(rootEl: HTMLElement) {
  const solanaRpcs = buildSolanaRpcs();

  createRoot(rootEl).render(
    <ErrorBoundary>
      <PrivyProvider
        appId={privyAppId}
        config={{
          loginMethodsAndOrder: {
            primary: ['telegram', 'google'],
            overflow: ['email'],
          },
          appearance: {
            theme: 'dark',
            accentColor: '#22C55E',
            showWalletLoginFirst: false,
            walletChainType: 'ethereum-and-solana',
          },
          defaultChain: base,
          supportedChains: [base, mainnet, arbitrum, polygon],
          embeddedWallets: {
            ethereum: { createOnLogin: 'all-users' },
            solana: { createOnLogin: 'all-users' },
          },
          ...(solanaRpcs ? { solana: { rpcs: solanaRpcs } } : {}),
        }}
      >
        <SidebetAuthProvider>
          <ServerSessionSync>
            <App />
          </ServerSessionSync>
        </SidebetAuthProvider>
      </PrivyProvider>
    </ErrorBoundary>,
  );

  requestAnimationFrame(() => signalReady());
  window.setTimeout(signalReady, 1500);
}
