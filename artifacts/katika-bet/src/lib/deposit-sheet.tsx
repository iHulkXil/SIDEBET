import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

export type DepositSheetTab = 'deposit' | 'withdraw';
export type DepositSheetMethod = 'stars' | 'card' | 'crypto';

export interface DepositSheetOptions {
  initialTab?: DepositSheetTab;
  preferredMethod?: DepositSheetMethod;
  suggestedUsd?: number;
  reason?: string;
}

interface DepositSheetContextValue {
  isOpen: boolean;
  options: DepositSheetOptions;
  openDepositSheet: (opts?: DepositSheetOptions) => void;
  closeDepositSheet: () => void;
}

const DepositSheetContext = createContext<DepositSheetContextValue | null>(null);

export function DepositSheetProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [options, setOptions] = useState<DepositSheetOptions>({});

  const openDepositSheet = useCallback((opts: DepositSheetOptions = {}) => {
    setOptions(opts);
    setIsOpen(true);
  }, []);

  const closeDepositSheet = useCallback(() => {
    setIsOpen(false);
  }, []);

  const value = useMemo<DepositSheetContextValue>(
    () => ({
      isOpen,
      options,
      openDepositSheet,
      closeDepositSheet,
    }),
    [isOpen, options, openDepositSheet, closeDepositSheet],
  );

  return <DepositSheetContext.Provider value={value}>{children}</DepositSheetContext.Provider>;
}

export function useDepositSheet(): DepositSheetContextValue {
  const ctx = useContext(DepositSheetContext);
  if (!ctx) {
    throw new Error('useDepositSheet must be used within a DepositSheetProvider');
  }
  return ctx;
}
