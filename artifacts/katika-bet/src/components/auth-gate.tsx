import { useState } from 'react';
import { KatikaLogo } from '@/components/katika-logo';
import { WalletAuthButton } from '@/components/wallet-auth';
import { useSidebetAuth } from '@/lib/auth';

export function AuthGate({ children }: { children: React.ReactNode }) {
  const { ready, authenticated } = useSidebetAuth();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');

  if (!ready) {
    return <p className="px-3 pt-10 text-center text-sm text-slate-400">Loading...</p>;
  }

  if (authenticated) return <>{children}</>;

  return (
    <div className="mx-auto max-w-sm px-6 pt-16 text-center">
      <div className="mx-auto mb-6 flex justify-center">
        <KatikaLogo className="h-12 w-12" />
      </div>
      <p className="font-mono-custom text-[11px] tracking-[0.2em] text-[#4ade80]">SIDEBET</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white">
        {mode === 'signin' ? 'Welcome back' : 'Create account'}
      </h1>
      <p className="mt-2 text-sm text-slate-400">
        {mode === 'signin'
          ? 'Sign in with Telegram or Google to start trading markets and PvP.'
          : 'Create your SIDEBET account with Telegram or Google — Solana & EVM wallets included.'}
      </p>

      <WalletAuthButton
        variant="stacked"
        mode={mode}
        showEmailFallback
        className="mt-8"
      />

      <button
        type="button"
        onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}
        className="mt-5 w-full text-center text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors"
      >
        {mode === 'signin' ? 'No account? Create one' : 'Already have an account? Sign in'}
      </button>
    </div>
  );
}
