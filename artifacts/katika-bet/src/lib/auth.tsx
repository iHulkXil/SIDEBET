import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  useLoginWithOAuth,
  useLoginWithTelegram,
  useLogout,
  usePrivy,
  type User,
} from '@privy-io/react-auth';
import { isTelegramWebApp } from '@/lib/telegram';
import { useToast } from '@/hooks/use-toast';

export type AuthProviderKind = 'telegram' | 'google' | 'email';

const TG_AUTO_ATTEMPTED_KEY = 'sidebet_tg_auto_attempted';
const TG_MANUAL_LOGOUT_KEY = 'sidebet_tg_manual_logout';

function safeSessionGet(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSessionSet(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value);
  } catch {}
}

function safeSessionRemove(key: string): void {
  try {
    sessionStorage.removeItem(key);
  } catch {}
}

export function getUserAccountLabel(user: User | null | undefined): string {
  if (!user) return 'Signed in';

  if (user.telegram?.username) {
    return `@${user.telegram.username.replace(/^@/, '')}`;
  }
  const tgName = [user.telegram?.firstName, user.telegram?.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();
  if (tgName) return tgName;

  if (user.google?.name) return user.google.name;
  if (user.google?.email) return user.google.email;
  if (user.email?.address) return user.email.address;

  return 'Signed in';
}

export function getUserSecondaryIdentifier(user: User | null | undefined): string | null {
  if (!user) return null;
  if (user.telegram?.username) {
    return `@${user.telegram.username.replace(/^@/, '')} · Telegram`;
  }
  const tgName = [user.telegram?.firstName, user.telegram?.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();
  if (tgName) return `${tgName} · Telegram`;
  if (user.google?.email) return user.google.email;
  if (user.email?.address) return user.email.address;
  return null;
}

type SidebetAuthContextValue = {
  ready: boolean;
  authenticated: boolean;
  user: User | null;
  activeProvider: AuthProviderKind | null;
  isAutoAuthenticating: boolean;
  inTelegram: boolean;
  loginWithTelegram: () => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: () => Promise<void>;
  openAuthModal: () => void;
  signOut: () => Promise<void>;
};

const SidebetAuthContext = createContext<SidebetAuthContextValue | null>(null);

function isUserCancelledError(err: unknown): boolean {
  const msg = String(err ?? '').toLowerCase();
  return (
    msg.includes('exited') ||
    msg.includes('cancel') ||
    msg.includes('closed') ||
    msg.includes('abort')
  );
}

export function SidebetAuthProvider({ children }: { children: ReactNode }) {
  const { ready, authenticated, user, login } = usePrivy();
  const { logout } = useLogout();
  const { toast } = useToast();

  const [activeProvider, setActiveProvider] = useState<AuthProviderKind | null>(null);
  const [isAutoAuthenticating, setIsAutoAuthenticating] = useState(false);
  const autoStartedRef = useRef(false);
  const inTelegram = isTelegramWebApp();

  const { login: privyTelegramLogin, state: telegramState } = useLoginWithTelegram({
    onComplete: () => {
      safeSessionRemove(TG_MANUAL_LOGOUT_KEY);
      setActiveProvider(null);
      setIsAutoAuthenticating(false);
    },
    onError: () => {
      setActiveProvider(null);
      setIsAutoAuthenticating(false);
    },
  });

  const { initOAuth, loading: oauthLoading } = useLoginWithOAuth({
    onComplete: () => {
      safeSessionRemove(TG_MANUAL_LOGOUT_KEY);
      setActiveProvider(null);
    },
    onError: () => {
      setActiveProvider(null);
    },
  });

  // Clear loading state once authenticated
  useEffect(() => {
    if (authenticated) {
      safeSessionRemove(TG_MANUAL_LOGOUT_KEY);
      setActiveProvider(null);
      setIsAutoAuthenticating(false);
    }
  }, [authenticated]);

  // Seamless auto sign-in when opened inside Telegram Mini App with real initData
  useEffect(() => {
    if (!ready || authenticated || !inTelegram) return;
    if (autoStartedRef.current) return;
    if (safeSessionGet(TG_MANUAL_LOGOUT_KEY) === '1') return;
    if (safeSessionGet(TG_AUTO_ATTEMPTED_KEY) === '1') return;

    autoStartedRef.current = true;
    safeSessionSet(TG_AUTO_ATTEMPTED_KEY, '1');
    setIsAutoAuthenticating(true);
    setActiveProvider('telegram');

    void privyTelegramLogin()
      .catch((err) => {
        console.debug('Telegram Mini App seamless auto-login skipped:', err);
      })
      .finally(() => {
        setIsAutoAuthenticating(false);
        setActiveProvider((prev) => (prev === 'telegram' ? null : prev));
      });
  }, [ready, authenticated, inTelegram, privyTelegramLogin]);

  const loginWithTelegram = useCallback(async () => {
    if (!ready || authenticated) return;
    safeSessionRemove(TG_MANUAL_LOGOUT_KEY);
    setActiveProvider('telegram');

    try {
      await privyTelegramLogin();
    } catch (err) {
      if (isUserCancelledError(err)) {
        setActiveProvider(null);
        return;
      }
      // Fallback to Privy's Telegram-scoped modal (handles web widget / popup edge cases)
      try {
        login({ loginMethods: ['telegram'] });
      } catch {
        toast({
          title: 'Telegram sign-in unavailable',
          description:
            'Ensure popups are allowed or try Google / Email below. (Privy Telegram bot settings must be active.)',
          variant: 'destructive',
        });
      } finally {
        setActiveProvider(null);
      }
    }
  }, [ready, authenticated, privyTelegramLogin, login, toast]);

  const loginWithGoogle = useCallback(async () => {
    if (!ready || authenticated) return;
    safeSessionRemove(TG_MANUAL_LOGOUT_KEY);
    setActiveProvider('google');

    // Inside Telegram's embedded WebView, Privy's scoped modal provides safer OAuth handling
    if (inTelegram) {
      try {
        login({ loginMethods: ['google'] });
      } finally {
        setActiveProvider(null);
      }
      return;
    }

    try {
      await initOAuth({ provider: 'google' });
    } catch (err) {
      if (isUserCancelledError(err)) {
        setActiveProvider(null);
        return;
      }
      try {
        login({ loginMethods: ['google'] });
      } catch {
        toast({
          title: 'Google sign-in failed',
          description: 'Please allow popups or try signing in with Telegram or Email.',
          variant: 'destructive',
        });
      } finally {
        setActiveProvider(null);
      }
    }
  }, [ready, authenticated, inTelegram, initOAuth, login, toast]);

  const loginWithEmail = useCallback(async () => {
    if (!ready || authenticated) return;
    safeSessionRemove(TG_MANUAL_LOGOUT_KEY);
    setActiveProvider('email');
    try {
      login({ loginMethods: ['email'] });
    } finally {
      setActiveProvider(null);
    }
  }, [ready, authenticated, login]);

  const openAuthModal = useCallback(() => {
    if (!ready || authenticated) return;
    safeSessionRemove(TG_MANUAL_LOGOUT_KEY);
    login({ loginMethods: ['telegram', 'google', 'email'] });
  }, [ready, authenticated, login]);

  const signOut = useCallback(async () => {
    // Prevent Telegram Mini App from auto-logging back in after explicit sign-out
    safeSessionSet(TG_MANUAL_LOGOUT_KEY, '1');
    setActiveProvider(null);
    setIsAutoAuthenticating(false);
    await logout();
  }, [logout]);

  const derivedActiveProvider: AuthProviderKind | null =
    activeProvider ??
    (telegramState.status === 'loading'
      ? 'telegram'
      : oauthLoading
      ? 'google'
      : null);

  return (
    <SidebetAuthContext.Provider
      value={{
        ready,
        authenticated,
        user: user ?? null,
        activeProvider: derivedActiveProvider,
        isAutoAuthenticating,
        inTelegram,
        loginWithTelegram,
        loginWithGoogle,
        loginWithEmail,
        openAuthModal,
        signOut,
      }}
    >
      {children}
    </SidebetAuthContext.Provider>
  );
}

export function useSidebetAuth(): SidebetAuthContextValue {
  const ctx = useContext(SidebetAuthContext);
  if (!ctx) {
    throw new Error('useSidebetAuth must be used inside SidebetAuthProvider');
  }
  return ctx;
}
