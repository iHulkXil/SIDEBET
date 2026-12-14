import { Loader2, LogOut, Mail, ShieldCheck } from 'lucide-react';
import { useWallets as useEvmWallets } from '@privy-io/react-auth';
import { useWallets as useSolanaWallets } from '@privy-io/react-auth/solana';
import { TestnetWallets } from '@/components/testnet-wallets';
import {
  getUserAccountLabel,
  getUserSecondaryIdentifier,
  useSidebetAuth,
} from '@/lib/auth';

export function TelegramGlyph({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M21.94 4.35a1.25 1.25 0 0 0-1.35-.21L2.9 11.17a1.25 1.25 0 0 0 .1 2.35l4.46 1.45 1.72 5.36a1.1 1.1 0 0 0 1.84.42l2.57-2.61 4.44 3.26a1.25 1.25 0 0 0 1.96-.76l2.54-14.95a1.25 1.25 0 0 0-.59-1.34ZM9.73 14.37l8.51-6.51-6.77 7.89-.44 3.04-1.3-4.42Z" />
    </svg>
  );
}

export function GoogleGlyph({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3c-1.07.72-2.44 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.25v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.25 14.27a7.21 7.21 0 0 1 0-4.54v-3.1H1.25a12 12 0 0 0 0 10.74l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0A12 12 0 0 0 1.25 6.63l4 3.1C6.2 6.88 8.86 4.76 12 4.76Z"
      />
    </svg>
  );
}

type WalletAuthButtonProps = {
  compact?: boolean;
  hideAddress?: boolean;
  variant?: 'inline' | 'stacked';
  size?: 'default' | 'sm';
  showEmailFallback?: boolean;
  mode?: 'signin' | 'signup';
  className?: string;
};

export function WalletAuthButton({
  compact = false,
  hideAddress = false,
  variant = 'inline',
  size = 'default',
  showEmailFallback = false,
  mode = 'signin',
  className = '',
}: WalletAuthButtonProps) {
  const {
    ready,
    authenticated,
    user,
    activeProvider,
    isAutoAuthenticating,
    loginWithTelegram,
    loginWithGoogle,
    loginWithEmail,
    signOut,
  } = useSidebetAuth();

  const verb = mode === 'signup' ? 'Sign up' : 'Continue';
  const isBusy = activeProvider !== null;

  if (!ready) {
    return (
      <div
        className={`inline-flex items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900/60 px-3.5 py-2 text-xs font-medium text-slate-400 opacity-70 whitespace-nowrap shrink-0 ${className}`}
      >
        <Loader2 size={14} className="animate-spin" />
        <span>Loading...</span>
      </div>
    );
  }

  if (authenticated) {
    return (
      <div className={`flex items-center gap-2 ${className}`}>
        {!hideAddress && (
          <span
            className={`inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 font-mono text-xs font-semibold text-emerald-300 max-w-[160px] truncate ${compact ? 'hidden sm:inline-flex' : ''}`}
          >
            <span className="truncate">{getUserAccountLabel(user)}</span>
          </span>
        )}
        <button
          type="button"
          onClick={() => void signOut()}
          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          <LogOut size={13} />
          <span className={compact ? 'hidden sm:inline' : ''}>Sign out</span>
        </button>
      </div>
    );
  }

  if (variant === 'stacked') {
    const isSmall = size === 'sm';
    return (
      <div className={`flex flex-col ${isSmall ? 'gap-2' : 'gap-2.5'} ${className}`}>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => void loginWithTelegram()}
          className={`inline-flex w-full items-center justify-center rounded-xl bg-[#007BB8] hover:bg-[#006AA0] disabled:opacity-60 font-bold text-white shadow-md shadow-[#007BB8]/25 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 ${
            isSmall
              ? 'min-h-[35px] gap-2 px-3 py-1.5 text-[11px]'
              : 'min-h-[44px] gap-2.5 px-4 py-2.5 text-xs'
          }`}
        >
          {activeProvider === 'telegram' ? (
            <Loader2 size={isSmall ? 12 : 15} className="animate-spin shrink-0" />
          ) : (
            <TelegramGlyph className={isSmall ? 'h-3 w-3 shrink-0' : 'h-4 w-4 shrink-0'} />
          )}
          <span>
            {isAutoAuthenticating
              ? 'Signing in via Telegram...'
              : `${verb} with Telegram`}
          </span>
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => void loginWithGoogle()}
          className={`inline-flex w-full items-center justify-center rounded-xl bg-white hover:bg-slate-100 disabled:opacity-60 font-bold text-slate-950 shadow-sm active:scale-[0.98] transition-all whitespace-nowrap shrink-0 ${
            isSmall
              ? 'min-h-[35px] gap-2 px-3 py-1.5 text-[11px]'
              : 'min-h-[44px] gap-2.5 px-4 py-2.5 text-xs'
          }`}
        >
          {activeProvider === 'google' ? (
            <Loader2 size={isSmall ? 12 : 15} className="animate-spin text-slate-900 shrink-0" />
          ) : (
            <GoogleGlyph className={isSmall ? 'h-3 w-3 shrink-0' : 'h-4 w-4 shrink-0'} />
          )}
          <span>{verb} with Google</span>
        </button>

        {showEmailFallback && (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void loginWithEmail()}
            className={`inline-flex w-full items-center justify-center gap-1.5 font-medium text-slate-400 hover:text-white disabled:opacity-50 transition-colors whitespace-nowrap ${
              isSmall ? 'min-h-[28px] text-[10px]' : 'min-h-[36px] text-[11px]'
            }`}
          >
            <Mail size={isSmall ? 10 : 12} className="shrink-0" />
            <span>or continue with Email</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <button
        type="button"
        disabled={isBusy}
        onClick={() => void loginWithTelegram()}
        title="Sign in with Telegram"
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#007BB8] hover:bg-[#006AA0] disabled:opacity-60 font-bold text-white shadow-md shadow-[#007BB8]/25 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 ${
          compact ? 'min-h-[38px] px-3 py-1.5 text-xs' : 'min-h-[40px] px-4 py-2 text-xs'
        }`}
      >
        {activeProvider === 'telegram' ? (
          <Loader2 size={14} className="animate-spin shrink-0" />
        ) : (
          <TelegramGlyph className="h-3.5 w-3.5 shrink-0" />
        )}
        <span>{isAutoAuthenticating ? 'Connecting...' : 'Telegram'}</span>
      </button>

      <button
        type="button"
        disabled={isBusy}
        onClick={() => void loginWithGoogle()}
        title="Sign in with Google"
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-60 font-bold text-slate-950 shadow-sm active:scale-[0.98] transition-all whitespace-nowrap shrink-0 ${
          compact ? 'min-h-[38px] px-3 py-1.5 text-xs' : 'min-h-[40px] px-4 py-2 text-xs'
        }`}
      >
        {activeProvider === 'google' ? (
          <Loader2 size={14} className="animate-spin text-slate-900 shrink-0" />
        ) : (
          <GoogleGlyph className="h-3.5 w-3.5 shrink-0" />
        )}
        <span>Google</span>
      </button>

      {showEmailFallback && (
        <button
          type="button"
          disabled={isBusy}
          onClick={() => void loginWithEmail()}
          className="inline-flex min-h-[36px] items-center justify-center gap-1 px-2 text-[11px] font-medium text-slate-400 hover:text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Mail size={12} className="shrink-0" />
          <span>Email</span>
        </button>
      )}
    </div>
  );
}

export function ConnectedWalletStatus() {
  const { ready, authenticated, user } = useSidebetAuth();
  const { wallets: evmWallets } = useEvmWallets();
  const { wallets: solWallets } = useSolanaWallets();

  const evmAddress = evmWallets?.[0]?.address ?? user?.wallet?.address;
  const solAddress = solWallets?.[0]?.address;
  const identifier = getUserSecondaryIdentifier(user);

  if (!ready) {
    return <p className="font-mono-custom text-sm text-muted-foreground">Loading account status...</p>;
  }

  if (authenticated) {
    return (
      <div>
        <div className="rounded-2xl border border-[#22c55e]/30 bg-[#0B1711] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs uppercase tracking-[.18em] text-[#4ade80] font-mono font-bold">
              Assigned Multi-Chain Wallets
            </p>
            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-300">
              <ShieldCheck size={13} className="text-[#4ade80]" />
              Auto-Provisioned
            </span>
          </div>
          {identifier ? <p className="text-sm text-white font-semibold">{identifier}</p> : null}

          <div className="grid gap-2 sm:grid-cols-2 pt-1">
            <div className="rounded-xl border border-white/10 bg-[#080C0F] p-3">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">
                Solana (Mainnet)
              </span>
              <p className="mt-1 break-all font-mono text-xs text-[#4ade80]">
                {solAddress ?? 'Provisioning Solana wallet...'}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#080C0F] p-3">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">
                EVM (Base / Ethereum / Arbitrum / Polygon)
              </span>
              <p className="mt-1 break-all font-mono text-xs text-sky-400">
                {evmAddress ?? 'Provisioning EVM wallet...'}
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-400">
            Embedded wallets are automatically created and assigned on signup for Solana and EVM chains.
          </p>
        </div>
        <details className="mt-3">
          <summary className="cursor-pointer text-xs text-[#8FA39A]">Chain tools</summary>
          <TestnetWallets />
        </details>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-dashed border-border bg-background/30 p-4">
      <p className="text-sm text-muted-foreground">
        Sign in with Telegram or Google to automatically receive your Solana &amp; EVM wallets.
      </p>
      <WalletAuthButton variant="stacked" showEmailFallback className="mt-4 max-w-sm" />
    </div>
  );
}
