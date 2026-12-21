import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  useAddFunds,
  usePrivy,
  useWallets as useEvmWallets,
} from '@privy-io/react-auth';
import {
  useSignAndSendTransaction,
  useWallets as useSolanaWallets,
} from '@privy-io/react-auth/solana';
import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
} from '@solana/web3.js';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  CreditCard,
  Droplets,
  ExternalLink,
  Gift,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Wallet,
  X,
} from 'lucide-react';
import { useDepositSheet, type DepositSheetMethod } from '@/lib/deposit-sheet';
import {
  FIRST_DEPOSIT_BONUS_MAX_USD,
  FIRST_DEPOSIT_BONUS_RATE,
  MIN_CRYPTO_DEPOSIT_USD,
  SOL_USD_RATE,
  useUserWalletBalance,
  type BoundDepositAddresses,
} from '@/lib/balance';
import { useKyc } from '@/lib/kyc';
import { useSidebetAuth } from '@/lib/auth';
import { useToast } from '@/hooks/use-toast';
import { pushNotification } from '@/lib/notifications';
import {
  EVM_TREASURY_ADDRESS,
  SOLANA_TREASURY_PUBKEY,
  encodeBase58,
  evmMainnets,
  type EvmChain,
} from '@/lib/mainnet-chains';
import { SOLANA_CAIP_CHAIN, SOLANA_CLUSTER_NAME, SOLANA_RPC_URL } from '@/lib/solana-config';
import {
  getTelegramWebApp,
  isTelegramWebApp,
  openStarsInvoice,
  triggerHaptic,
  triggerHapticNotification,
} from '@/lib/telegram';

const API_BASE = import.meta.env.VITE_API_BASE || '';

const STARS_PACKS = [
  { stars: 100, usd: 1 },
  { stars: 250, usd: 2.5 },
  { stars: 500, usd: 5 },
  { stars: 1000, usd: 10 },
  { stars: 2500, usd: 25 },
];

const CARD_AMOUNTS = [5, 10, 25, 50];

function shorten(val?: string) {
  if (!val) return '—';
  return `${val.slice(0, 6)}...${val.slice(-4)}`;
}

function calcFirstDepositBonus(amountUsd: number, eligible: boolean): number {
  if (!eligible || !Number.isFinite(amountUsd) || amountUsd < 1) return 0;
  return Math.min(
    FIRST_DEPOSIT_BONUS_MAX_USD,
    Number((amountUsd * FIRST_DEPOSIT_BONUS_RATE).toFixed(2))
  );
}

export function DepositSheet() {
  const { isOpen, options, closeDepositSheet } = useDepositSheet();
  const { authenticated, user, getAccessToken } = usePrivy();
  const { addFunds } = useAddFunds();
  const { openAuthModal } = useSidebetAuth();
  const { wallets: evmWallets } = useEvmWallets();
  const { wallets: solWallets } = useSolanaWallets();
  const { signAndSendTransaction: signSolanaTx } = useSignAndSendTransaction();
  const {
    balance,
    hasRealDeposit,
    bonusEligible,
    isKycComplete: summaryKycComplete,
    canWithdraw,
    applySummary,
    refreshBalance,
  } = useUserWalletBalance();
  const { isKycComplete: kycCtxComplete, setOnboardingOpen } = useKyc();
  const { toast } = useToast();

  const inTelegram = isTelegramWebApp();
  const effectiveKycComplete = kycCtxComplete || summaryKycComplete;
  const payoutUnlocked = hasRealDeposit && effectiveKycComplete;

  const [tab, setTab] = useState<'deposit' | 'withdraw'>('deposit');
  const [method, setMethod] = useState<DepositSheetMethod>(inTelegram ? 'stars' : 'card');

  // Card / Fiat state
  const [cardUsdInput, setCardUsdInput] = useState('10');
  const [cardLoading, setCardLoading] = useState(false);

  // Stars state
  const [starsLoading, setStarsLoading] = useState<number | null>(null);

  // Crypto state
  const [chainType, setChainType] = useState<'solana' | 'evm'>('solana');
  const [selectedEvmChain, setSelectedEvmChain] = useState<EvmChain>(evmMainnets[0]);
  const [cryptoAmountInput, setCryptoAmountInput] = useState('0.05');
  const [manualTxHash, setManualTxHash] = useState('');
  const [showManualVerify, setShowManualVerify] = useState(false);
  const [showDirectSend, setShowDirectSend] = useState(false);
  const [cryptoLoading, setCryptoLoading] = useState(false);
  const [verifyingTx, setVerifyingTx] = useState(false);
  const [scanningDeposits, setScanningDeposits] = useState(false);
  const [boundAddresses, setBoundAddresses] = useState<BoundDepositAddresses | null>(null);
  const [bindingAddresses, setBindingAddresses] = useState(false);
  const [liveRates, setLiveRates] = useState<{ SOL: number; ETH: number; POL: number }>({
    SOL: SOL_USD_RATE,
    ETH: 3233,
    POL: 0.45,
  });
  const [belowMinNote, setBelowMinNote] = useState<string | null>(null);
  const [solBalance, setSolBalance] = useState<string | null>(null);
  const [evmBalance, setEvmBalance] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [airdropping, setAirdropping] = useState(false);

  // Withdraw state
  const [withdrawChain, setWithdrawChain] = useState<'solana' | 'evm'>('solana');
  const [withdrawUsdInput, setWithdrawUsdInput] = useState('10');
  const [withdrawAddress, setWithdrawAddress] = useState('');
  const [withdrawLoading, setWithdrawLoading] = useState(false);

  // Feedback
  const [error, setError] = useState<string | null>(null);
  const [successNote, setSuccessNote] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);

  const activeSolWallet = solWallets?.[0];
  const activeEvmWallet = evmWallets?.[0];

  // Sync initial options whenever sheet opens
  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setSuccessNote(null);
    setTxHash(null);

    const nextTab = options.initialTab ?? 'deposit';
    setTab(nextTab);

    let nextMethod: DepositSheetMethod = options.preferredMethod ?? (inTelegram ? 'stars' : 'card');
    if (nextMethod === 'stars' && !inTelegram) {
      nextMethod = 'card';
    }
    setMethod(nextMethod);

    if (typeof options.suggestedUsd === 'number' && options.suggestedUsd > 0) {
      const clampedUsd = Math.max(MIN_CRYPTO_DEPOSIT_USD, Math.ceil(options.suggestedUsd));
      setCardUsdInput(String(clampedUsd));
      const suggestedSol = Math.max(0.04, Number((clampedUsd / liveRates.SOL).toFixed(3)));
      setCryptoAmountInput(String(suggestedSol));
    } else {
      setCardUsdInput('10');
      setCryptoAmountInput(chainType === 'solana' ? '0.05' : '0.005');
    }

    if (withdrawChain === 'solana' && activeSolWallet?.address) {
      setWithdrawAddress((prev) => prev || activeSolWallet.address);
    } else if (withdrawChain === 'evm' && activeEvmWallet?.address) {
      setWithdrawAddress((prev) => prev || activeEvmWallet.address);
    }
  }, [
    isOpen,
    options.initialTab,
    options.preferredMethod,
    options.suggestedUsd,
    inTelegram,
    chainType,
    withdrawChain,
    activeSolWallet?.address,
    activeEvmWallet?.address,
    liveRates.SOL,
  ]);

  const fetchWalletBalances = useCallback(async () => {
    const solAddr = boundAddresses?.solanaAddress || activeSolWallet?.address;
    const evmAddr = boundAddresses?.evmAddress || activeEvmWallet?.address;
    if (solAddr) {
      try {
        const connection = new Connection(SOLANA_RPC_URL, 'confirmed');
        const lamports = await connection.getBalance(new PublicKey(solAddr));
        setSolBalance((lamports / LAMPORTS_PER_SOL).toFixed(4));
      } catch {
        setSolBalance('—');
      }
    }
    if (evmAddr) {
      try {
        const res = await fetch(selectedEvmChain.rpcUrls.default.http[0], {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'eth_getBalance',
            params: [evmAddr, 'latest'],
          }),
        });
        const json = await res.json();
        if (json?.result) {
          setEvmBalance((Number(BigInt(json.result)) / 1e18).toFixed(4));
        }
      } catch {
        setEvmBalance('—');
      }
    }
  }, [boundAddresses?.solanaAddress, boundAddresses?.evmAddress, activeSolWallet?.address, activeEvmWallet?.address, selectedEvmChain]);

  // Bind the user's embedded Solana & EVM addresses to their server account
  const syncBoundDepositAddresses = useCallback(async () => {
    if (!authenticated) return;
    setBindingAddresses(true);
    try {
      const token = await getAccessToken().catch(() => null);
      if (!token) return;

      const solAddr = activeSolWallet?.address;
      const evmAddr = activeEvmWallet?.address || (user?.wallet?.address?.startsWith('0x') ? user.wallet.address : undefined);

      if (solAddr || evmAddr) {
        const bindRes = await fetch(`${API_BASE}/api/wallet/deposit-addresses`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            ...(solAddr ? { solanaAddress: solAddr } : {}),
            ...(evmAddr ? { evmAddress: evmAddr } : {}),
          }),
        });
        if (bindRes.ok) {
          const data = await bindRes.json();
          if (data?.depositAddresses) setBoundAddresses(data.depositAddresses);
          if (data?.rates?.SOL && data?.rates?.ETH) {
            setLiveRates({ SOL: data.rates.SOL, ETH: data.rates.ETH, POL: data.rates.POL ?? 0.45 });
          }
          return;
        }
      }

      const getRes = await fetch(`${API_BASE}/api/wallet/deposit-addresses`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (getRes.ok) {
        const data = await getRes.json();
        if (data?.depositAddresses) setBoundAddresses(data.depositAddresses);
        if (data?.rates?.SOL && data?.rates?.ETH) {
          setLiveRates({ SOL: data.rates.SOL, ETH: data.rates.ETH, POL: data.rates.POL ?? 0.45 });
        }
      }
    } catch {
      // Keep client embedded wallet addresses displayed while retrying later
    } finally {
      setBindingAddresses(false);
    }
  }, [authenticated, getAccessToken, activeSolWallet?.address, activeEvmWallet?.address, user?.wallet?.address]);

  const handleScanDeposits = useCallback(
    async (silent = false) => {
      if (!authenticated) {
        if (!silent) openAuthModal();
        return;
      }
      if (!silent) {
        setScanningDeposits(true);
        setError(null);
        setBelowMinNote(null);
      }
      try {
        const token = await getAccessToken().catch(() => null);
        if (!token) return;
        const res = await fetch(`${API_BASE}/api/wallet/scan-deposits`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ evmChainId: selectedEvmChain.id }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (!silent) setError(data?.error || 'Could not check deposits right now.');
          return;
        }
        applySummary(data);
        if (data?.rates?.SOL && data?.rates?.ETH) {
          setLiveRates({ SOL: data.rates.SOL, ETH: data.rates.ETH, POL: data.rates.POL ?? 0.45 });
        }

        const newlyCredited = Number(data?.newlyCredited ?? 0);
        const totalCredited = Number(data?.totalCreditedUsd ?? 0);
        const belowMin = Array.isArray(data?.belowMinimum) ? data.belowMinimum : [];

        if (newlyCredited > 0 && totalCredited > 0) {
          const msg = `Detected & credited +$${totalCredited.toFixed(2)} (${newlyCredited} deposit${newlyCredited > 1 ? 's' : ''})!`;
          setSuccessNote(msg);
          setBelowMinNote(null);
          toast({ title: 'Crypto Deposit Confirmed', description: msg });
          pushNotification({
            title: 'Crypto Deposit Credited',
            message: msg,
            type: 'wallet',
            href: '/wallet',
            userId: user?.id,
          });
          triggerHapticNotification('success');
        } else if (belowMin.length > 0 && !silent) {
          const first = belowMin[0];
          setBelowMinNote(
            `Found a ${first.chain} transfer worth ~$${Number(first.amountUsd).toFixed(2)} (${first.assetSymbol}), which is below the $${MIN_CRYPTO_DEPOSIT_USD.toFixed(2)} minimum crypto deposit.`
          );
        } else if (!silent) {
          toast({
            title: 'No new deposits yet',
            description: `On-chain confirmations can take 10–60s. Minimum crypto deposit is $${MIN_CRYPTO_DEPOSIT_USD.toFixed(2)}.`,
          });
        }
        void fetchWalletBalances();
      } catch {
        if (!silent) setError('Could not reach deposit scanner. Try pasting your Tx hash below.');
      } finally {
        if (!silent) setScanningDeposits(false);
      }
    },
    [authenticated, openAuthModal, getAccessToken, selectedEvmChain.id, applySummary, toast, user?.id, fetchWalletBalances]
  );

  useEffect(() => {
    if (isOpen) {
      void fetchWalletBalances();
      void syncBoundDepositAddresses();
    }
  }, [isOpen, fetchWalletBalances, syncBoundDepositAddresses]);

  // Gentle background deposit polling while viewing the Crypto tab
  useEffect(() => {
    if (!isOpen || !authenticated || tab !== 'deposit' || method !== 'crypto') return;
    const timer = window.setInterval(() => {
      void handleScanDeposits(true);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [isOpen, authenticated, tab, method, handleScanDeposits]);

  const activeDepositAddress = useMemo(() => {
    if (chainType === 'solana') {
      return boundAddresses?.solanaAddress || activeSolWallet?.address || '';
    }
    return (
      boundAddresses?.evmAddress ||
      activeEvmWallet?.address ||
      (user?.wallet?.address?.startsWith('0x') ? user.wallet.address : '')
    );
  }, [chainType, boundAddresses?.solanaAddress, boundAddresses?.evmAddress, activeSolWallet?.address, activeEvmWallet?.address, user?.wallet?.address]);

  const cardUsd = useMemo(() => {
    const n = Number(cardUsdInput);
    return Number.isFinite(n) && n > 0 ? Number(n.toFixed(2)) : 0;
  }, [cardUsdInput]);

  const cardBonus = calcFirstDepositBonus(cardUsd, bonusEligible);

  const cryptoAmt = useMemo(() => {
    const n = Number(cryptoAmountInput);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [cryptoAmountInput]);

  const cryptoUsdEstimate = useMemo(() => {
    if (chainType === 'solana') return Number((cryptoAmt * liveRates.SOL).toFixed(2));
    const rate = selectedEvmChain.nativeCurrency.symbol === 'POL' ? liveRates.POL : liveRates.ETH;
    return Number((cryptoAmt * rate).toFixed(2));
  }, [chainType, cryptoAmt, selectedEvmChain.nativeCurrency.symbol, liveRates]);

  const cryptoBonus = calcFirstDepositBonus(cryptoUsdEstimate, bonusEligible);
  const cryptoBelowMinimum = cryptoAmt > 0 && cryptoUsdEstimate < MIN_CRYPTO_DEPOSIT_USD;

  const copyText = (value: string, key: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    triggerHaptic('light');
    toast({
      title: 'Address Copied',
      description: `Minimum crypto deposit: $${MIN_CRYPTO_DEPOSIT_USD.toFixed(2)} USD.`,
    });
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const verifyTxWithServer = useCallback(
    async (chain: 'solana' | 'evm', hash: string, evmChainId?: number) => {
      const token = await getAccessToken().catch(() => null);
      if (!token) {
        throw new Error('Please sign in again to verify your deposit.');
      }
      const res = await fetch(`${API_BASE}/api/wallet/verify-deposit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ chain, txHash: hash.trim(), evmChainId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Could not verify transaction on-chain.');
      }
      applySummary(data);
      const credited = Number(data?.deposit?.totalCreditedUsd ?? data?.deposit?.amountUsd ?? 0);
      const bonus = Number(data?.deposit?.bonusUsd ?? 0);
      const msg =
        bonus > 0
          ? `+$${credited.toFixed(2)} credited (includes +$${bonus.toFixed(2)} first-deposit match!)`
          : `+$${credited.toFixed(2)} verified & credited to your SIDEBET balance.`;
      setSuccessNote(msg);
      toast({
        title: 'Deposit Verified',
        description: msg,
      });
      pushNotification({
        title: 'Deposit Confirmed',
        message: msg,
        type: 'wallet',
        href: '/wallet',
        userId: user?.id,
      });
      return data;
    },
    [applySummary, getAccessToken, toast, user?.id]
  );

  // Telegram Stars 1-tap deposit
  const handleBuyStars = async (amountStars: number) => {
    if (!authenticated) {
      openAuthModal();
      return;
    }
    const tg = getTelegramWebApp();
    if (!tg?.initData) {
      setError('Telegram Stars payments are available inside the Telegram Mini App.');
      return;
    }

    setStarsLoading(amountStars);
    setError(null);
    setSuccessNote(null);
    triggerHaptic('light');

    try {
      const res = await fetch(`${API_BASE}/api/telegram/stars/invoice`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-telegram-init-data': tg.initData,
        },
        body: JSON.stringify({
          amountStars,
          description: `${amountStars} Stars → $${(amountStars / 100).toFixed(2)} SIDEBET balance`,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();

      const status = await openStarsInvoice(data.invoiceUrl);
      if (status === 'paid') {
        let claimedUsd = 0;
        let bonusUsd = 0;
        const token = await getAccessToken().catch(() => null);

        for (let attempt = 0; attempt < 5; attempt++) {
          const headers: Record<string, string> = {
            'x-telegram-init-data': tg.initData,
          };
          if (token) headers.Authorization = `Bearer ${token}`;

          const claimRes = await fetch(`${API_BASE}/api/telegram/stars/claim`, {
            method: 'POST',
            headers,
          });
          if (claimRes.ok) {
            const payload = await claimRes.json();
            claimedUsd = Number(payload?.totalCreditedUsd ?? payload?.creditUsd ?? 0);
            bonusUsd = Number(payload?.bonusUsd ?? 0);
            if (claimedUsd > 0) {
              applySummary(payload);
              break;
            }
          }
          await new Promise((r) => setTimeout(r, 1100));
        }

        if (claimedUsd > 0) {
          const note =
            bonusUsd > 0
              ? `+$${claimedUsd.toFixed(2)} added (including +$${bonusUsd.toFixed(2)} 50% bonus!)`
              : `+$${claimedUsd.toFixed(2)} credited via Telegram Stars.`;
          setSuccessNote(note);
          toast({ title: 'Stars Deposit Added', description: note });
          triggerHapticNotification('success');
        } else {
          await refreshBalance();
          toast({
            title: 'Stars Payment Received',
            description: 'Your credit is syncing—check your balance in a moment.',
          });
        }
      } else if (status === 'cancelled') {
        toast({ title: 'Cancelled', description: 'Stars payment was cancelled.' });
      }
    } catch (err: any) {
      setError(err?.message || 'Stars payment failed.');
    } finally {
      setStarsLoading(null);
    }
  };

  // Card / Fiat deposit (Stripe Checkout or Privy Onramp)
  const handleCardDeposit = async () => {
    if (!authenticated) {
      openAuthModal();
      return;
    }
    if (cardUsd < 1) {
      setError('Minimum card deposit is $1.00 USD.');
      return;
    }
    setCardLoading(true);
    setError(null);
    setSuccessNote(null);

    try {
      const token = await getAccessToken().catch(() => null);
      if (!token) throw new Error('Please sign in again to continue.');

      const res = await fetch(`${API_BASE}/api/cashier/usd-checkout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          amountUsd: cardUsd,
          origin: window.location.origin,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Could not initialize card checkout.');
      }

      const checkoutUrl = typeof data.checkoutUrl === 'string' ? data.checkoutUrl : data.url;
      if (data.mode === 'stripe' && typeof checkoutUrl === 'string' && checkoutUrl.startsWith('https://')) {
        window.location.assign(checkoutUrl);
        return;
      }

      // Launch Privy Onramp to fund user's connected wallet with card
      const targetAddress = activeEvmWallet?.address || activeSolWallet?.address || user?.wallet?.address;
      if (!targetAddress) {
        throw new Error('No connected wallet found. Switch to Crypto tab to send directly to SIDEBET vault.');
      }

      const isSolAddr = !targetAddress.startsWith('0x');
      await addFunds({
        destination: {
          address: targetAddress,
          chain: isSolAddr ? SOLANA_CAIP_CHAIN : 'eip155:8453',
          asset: 'native-currency',
        },
        fiat: {
          source: { assets: ['usd'], defaultAsset: 'usd' },
          defaultAmount: String(cardUsd),
        },
      });

      setSuccessNote(
        'Card onramp completed to your embedded wallet. Confirm the transfer under the Crypto tab to credit your SIDEBET balance (+50% first-deposit match).'
      );
      setMethod('crypto');
      void fetchWalletBalances();
    } catch (err: any) {
      setError(err?.message || 'Card funding could not start. Try Crypto or Stars deposit.');
    } finally {
      setCardLoading(false);
    }
  };

  // On-chain crypto transfer + immediate server verification
  const handleCryptoDeposit = async () => {
    if (!authenticated) {
      openAuthModal();
      return;
    }
    if (cryptoAmt <= 0) {
      setError('Enter a valid deposit amount.');
      return;
    }
    if (cryptoUsdEstimate < MIN_CRYPTO_DEPOSIT_USD) {
      setError(`Minimum crypto deposit is $${MIN_CRYPTO_DEPOSIT_USD.toFixed(2)} USD (currently ~$${cryptoUsdEstimate.toFixed(2)}).`);
      return;
    }
    setCryptoLoading(true);
    setError(null);
    setSuccessNote(null);
    setTxHash(null);

    try {
      if (chainType === 'solana') {
        if (!activeSolWallet || !signSolanaTx) {
          throw new Error('Connect or unlock your Solana wallet first, or paste an external Tx hash below.');
        }
        const connection = new Connection(SOLANA_RPC_URL, 'confirmed');
        const fromPubkey = new PublicKey(activeSolWallet.address);
        const toPubkey = new PublicKey(SOLANA_TREASURY_PUBKEY);
        const lamports = Math.max(1000, Math.floor(cryptoAmt * LAMPORTS_PER_SOL));

        const tx = new Transaction().add(
          SystemProgram.transfer({
            fromPubkey,
            toPubkey,
            lamports,
          })
        );
        tx.feePayer = fromPubkey;
        const { blockhash } = await connection.getLatestBlockhash();
        tx.recentBlockhash = blockhash;

        const serialized = tx.serialize({ requireAllSignatures: false });
        const result = await signSolanaTx({
          transaction: serialized,
          wallet: activeSolWallet,
          chain: SOLANA_CAIP_CHAIN,
        });
        const sig = encodeBase58(result.signature);
        setTxHash(sig);
        await connection.confirmTransaction(sig, 'confirmed').catch(() => null);
        await verifyTxWithServer('solana', sig);
        void fetchWalletBalances();
      } else {
        if (!activeEvmWallet) {
          throw new Error('Connect an EVM wallet first, or paste an external Tx hash below.');
        }
        if (typeof activeEvmWallet.switchChain === 'function') {
          try {
            await activeEvmWallet.switchChain(selectedEvmChain.id);
          } catch {
            // Proceed with current provider
          }
        }
        const provider = await activeEvmWallet.getEthereumProvider();
        const weiAmount = '0x' + BigInt(Math.floor(cryptoAmt * 1e18)).toString(16);
        const hash = await provider.request({
          method: 'eth_sendTransaction',
          params: [
            {
              from: activeEvmWallet.address,
              to: EVM_TREASURY_ADDRESS,
              value: weiAmount,
            },
          ],
        });
        const txStr = String(hash);
        setTxHash(txStr);
        await verifyTxWithServer('evm', txStr, selectedEvmChain.id);
        void fetchWalletBalances();
      }
    } catch (err: any) {
      setError(err?.message || 'On-chain deposit failed or was cancelled.');
    } finally {
      setCryptoLoading(false);
    }
  };

  const handleManualTxVerify = async () => {
    if (!authenticated) {
      openAuthModal();
      return;
    }
    if (!manualTxHash.trim()) {
      setError('Paste a Solana signature or EVM 0x transaction hash.');
      return;
    }
    setVerifyingTx(true);
    setError(null);
    setSuccessNote(null);
    try {
      const data = await verifyTxWithServer(
        chainType,
        manualTxHash.trim(),
        chainType === 'evm' ? selectedEvmChain.id : undefined
      );
      setTxHash(manualTxHash.trim());
      setManualTxHash('');
      if (data?.alreadyProcessed) {
        setSuccessNote('This transaction was already verified and credited to your account.');
      }
    } catch (err: any) {
      setError(err?.message || 'Verification failed.');
    } finally {
      setVerifyingTx(false);
    }
  };

  const handleDevnetAirdrop = async () => {
    if (!activeSolWallet?.address) {
      setError('Connect a Solana wallet first to receive Devnet SOL.');
      return;
    }
    setAirdropping(true);
    setError(null);
    try {
      const connection = new Connection(SOLANA_RPC_URL, 'confirmed');
      const sig = await connection.requestAirdrop(new PublicKey(activeSolWallet.address), LAMPORTS_PER_SOL);
      await connection.confirmTransaction(sig, 'confirmed');
      setTxHash(sig);
      await fetchWalletBalances();
      toast({
        title: 'Devnet SOL Received',
        description: '1.0 Devnet SOL added to your connected wallet.',
      });
    } catch (err: any) {
      setError(err?.message || 'Devnet faucet is temporarily rate-limited.');
    } finally {
      setAirdropping(false);
    }
  };

  const handleWithdrawSubmit = async () => {
    if (!authenticated) {
      openAuthModal();
      return;
    }
    const amtUsd = Number(withdrawUsdInput);
    if (!Number.isFinite(amtUsd) || amtUsd < 1) {
      setError('Minimum withdrawal is $1.00 USD.');
      return;
    }
    const dest = withdrawAddress.trim();
    if (!dest) {
      setError('Enter a valid destination wallet address.');
      return;
    }

    setWithdrawLoading(true);
    setError(null);
    setSuccessNote(null);
    try {
      const token = await getAccessToken().catch(() => null);
      if (!token) throw new Error('Please sign in again.');

      const cryptoAmount =
        withdrawChain === 'solana' ? amtUsd / SOL_USD_RATE : amtUsd / 3233;

      const res = await fetch(`${API_BASE}/api/wallet/withdraw`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          chain: withdrawChain,
          destinationAddress: dest,
          amountUsd: amtUsd,
          cryptoAmount,
          assetSymbol: withdrawChain === 'solana' ? 'SOL' : 'ETH',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data?.code === 'DEPOSIT_REQUIRED') {
          setError(data.error);
          return;
        }
        if (data?.code === 'KYC_REQUIRED') {
          setError(data.error);
          return;
        }
        throw new Error(data?.error || 'Withdrawal request failed.');
      }

      applySummary(data);
      const ref = data?.withdrawal?.txRef || 'queued';
      setSuccessNote(`Withdrawal of $${amtUsd.toFixed(2)} queued (${ref}).`);
      toast({
        title: 'Withdrawal Submitted',
        description: `$${amtUsd.toFixed(2)} queued to ${shorten(dest)}.`,
      });
      pushNotification({
        title: 'Withdrawal Requested',
        message: `$${amtUsd.toFixed(2)} to ${shorten(dest)}`,
        type: 'wallet',
        href: '/wallet',
        userId: user?.id,
      });
    } catch (err: any) {
      setError(err?.message || 'Withdrawal failed.');
    } finally {
      setWithdrawLoading(false);
    }
  };

  if (!isOpen) return null;

  const methodButtons: Array<{ id: DepositSheetMethod; label: string; icon: typeof Star }> = inTelegram
    ? [
        { id: 'stars', label: 'Stars', icon: Star },
        { id: 'card', label: 'Card', icon: CreditCard },
        { id: 'crypto', label: 'Crypto', icon: Wallet },
      ]
    : [
        { id: 'card', label: 'Card', icon: CreditCard },
        { id: 'crypto', label: 'Crypto', icon: Wallet },
        { id: 'stars', label: 'Stars', icon: Star },
      ];

  const cryptoPresets =
    chainType === 'solana'
      ? [0.04, 0.1, 0.25, 0.5]
      : selectedEvmChain.nativeCurrency.symbol === 'POL'
      ? [15, 25, 50, 100]
      : [0.002, 0.005, 0.01, 0.02];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-2 sm:p-4 overflow-y-auto"
      onClick={closeDepositSheet}
    >
      <div
        className="my-auto w-full max-w-lg rounded-3xl border border-white/[0.1] bg-[#0D1217] p-5 text-slate-100 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-3.5">
          <div className="flex items-center gap-1 rounded-2xl border border-white/[0.06] bg-[#080C0F] p-1">
            <button
              type="button"
              onClick={() => {
                setTab('deposit');
                setError(null);
                setSuccessNote(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
                tab === 'deposit'
                  ? 'bg-[#22c55e] text-black shadow-md shadow-[#22c55e]/20'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ArrowDownLeft size={14} />
              <span>Deposit</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('withdraw');
                setError(null);
                setSuccessNote(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
                tab === 'withdraw'
                  ? 'bg-[#22c55e] text-black shadow-md shadow-[#22c55e]/20'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ArrowUpRight size={14} />
              <span>Withdraw</span>
              {!payoutUnlocked && <Lock size={11} />}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold text-[#4ade80] tabular-nums">
              ${balance.toFixed(2)}
            </span>
            <button
              type="button"
              onClick={closeDepositSheet}
              className="grid h-9 w-9 place-items-center rounded-full border border-white/10 text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
              aria-label="Close deposit sheet"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Context Reason Banner (when opened from Order Ticket or PvP shortfall) */}
        {options.reason && (
          <div className="rounded-2xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200 flex items-center justify-between gap-2">
            <span>{options.reason}</span>
            {typeof options.suggestedUsd === 'number' && options.suggestedUsd > 0 && (
              <span className="font-mono font-bold text-amber-300 tabular-nums shrink-0">
                Need +${options.suggestedUsd.toFixed(2)}
              </span>
            )}
          </div>
        )}

        {/* First Deposit +50% Match Incentive Banner */}
        {tab === 'deposit' && bonusEligible && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#22c55e]/30 bg-[#0F1B14] px-3.5 py-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[#22c55e]/20 text-[#4ade80]">
                <Gift size={16} />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  +50% First-Deposit Match (up to $25)
                </p>
                <p className="text-[11px] text-slate-400 truncate">
                  Instant bonus credit + unlocks verified payouts
                </p>
              </div>
            </div>
            <Sparkles size={14} className="text-[#4ade80] shrink-0" />
          </div>
        )}

        {tab === 'deposit' ? (
          <div className="space-y-4">
            {/* Method Switcher */}
            <div className="grid grid-cols-3 gap-2">
              {methodButtons.map((btn) => {
                const Icon = btn.icon;
                const active = method === btn.id;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => {
                      setMethod(btn.id);
                      setError(null);
                      setSuccessNote(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-2xl border py-2.5 text-xs font-bold transition-all min-h-[44px] ${
                      active
                        ? 'border-[#22c55e] bg-[#121F17] text-[#4ade80] shadow-[0_0_14px_rgba(34,197,94,0.15)]'
                        : 'border-white/[0.08] bg-[#080C0F] text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon size={14} className={btn.id === 'stars' ? 'text-amber-400' : undefined} />
                    <span>{btn.label}</span>
                  </button>
                );
              })}
            </div>

            {/* 1. TELEGRAM STARS PANEL */}
            {method === 'stars' && (
              <div className="space-y-3">
                {!inTelegram && (
                  <div className="rounded-2xl border border-amber-400/25 bg-amber-500/10 p-3 text-xs text-amber-200 leading-relaxed">
                    Telegram Stars checkout runs natively inside the SIDEBET Telegram Mini App. On web, use <strong className="text-white">Card</strong> or <strong className="text-white">Crypto</strong> for instant deposit.
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {STARS_PACKS.map((pack) => {
                    const bonus = calcFirstDepositBonus(pack.usd, bonusEligible);
                    const total = pack.usd + bonus;
                    const highlighted =
                      typeof options.suggestedUsd === 'number' &&
                      pack.usd >= options.suggestedUsd &&
                      pack.usd - options.suggestedUsd < 10;
                    const isBusy = starsLoading === pack.stars;

                    return (
                      <button
                        key={pack.stars}
                        type="button"
                        disabled={!inTelegram || starsLoading !== null}
                        onClick={() => void handleBuyStars(pack.stars)}
                        className={`flex flex-col items-start rounded-2xl border p-3 text-left transition-all min-h-[68px] disabled:opacity-50 ${
                          highlighted
                            ? 'border-amber-400 bg-amber-500/15'
                            : 'border-white/[0.08] bg-[#080C0F] hover:border-amber-400/50'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-300 font-mono tabular-nums">
                            <Star size={12} className="fill-amber-400 text-amber-400" />
                            {pack.stars}
                          </span>
                          {isBusy && <Loader2 size={12} className="animate-spin text-amber-300" />}
                        </div>
                        <div className="mt-1 font-mono text-sm font-black text-white tabular-nums">
                          ${pack.usd.toFixed(pack.usd % 1 === 0 ? 0 : 2)}
                        </div>
                        {bonus > 0 && (
                          <div className="text-[10px] font-mono text-[#4ade80] tabular-nums">
                            → ${total.toFixed(2)} w/ bonus
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 2. CARD / FIAT PANEL */}
            {method === 'card' && (
              <div className="space-y-3">
                <div className="grid grid-cols-4 gap-2">
                  {CARD_AMOUNTS.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setCardUsdInput(String(amt))}
                      className={`rounded-2xl border py-2.5 font-mono text-xs font-bold transition-all min-h-[44px] tabular-nums ${
                        Math.abs(cardUsd - amt) < 0.01
                          ? 'border-[#22c55e] bg-[#121F17] text-[#4ade80]'
                          : 'border-white/[0.08] bg-[#080C0F] text-slate-300 hover:border-white/20'
                      }`}
                    >
                      ${amt}
                    </button>
                  ))}
                </div>

                <div className="rounded-2xl border border-white/[0.08] bg-[#080C0F] p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Deposit Amount (USD)</span>
                    <span className="font-mono">Debit / Credit / Apple Pay</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xl font-bold text-slate-400">$</span>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={cardUsdInput}
                      onChange={(e) => setCardUsdInput(e.target.value)}
                      className="w-full bg-transparent font-mono text-2xl font-black text-white focus:outline-none tabular-nums"
                    />
                    {cardBonus > 0 && (
                      <span className="rounded-xl bg-[#22c55e]/15 px-2.5 py-1 font-mono text-[11px] font-bold text-[#4ade80] whitespace-nowrap shrink-0 tabular-nums">
                        +${cardBonus.toFixed(2)} bonus
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between border-t border-white/5 pt-2 text-[11px] font-mono text-slate-400 tabular-nums">
                    <span>Total Play Balance Added</span>
                    <span className="font-bold text-white">
                      ${(cardUsd + cardBonus).toFixed(2)} USD
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={cardLoading || cardUsd < 1}
                  onClick={() => void handleCardDeposit()}
                  className="w-full min-h-[46px] rounded-2xl bg-[#22c55e] hover:bg-[#16a34a] text-xs font-extrabold text-black shadow-lg shadow-[#22c55e]/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {cardLoading ? <Loader2 size={15} className="animate-spin" /> : <CreditCard size={15} />}
                  <span>
                    {cardLoading ? 'Starting Card Checkout...' : `Deposit $${cardUsd.toFixed(2)} with Card`}
                  </span>
                </button>
              </div>
            )}

            {/* 3. CRYPTO (ACCOUNT-BOUND DEPOSIT ADDRESS — SOLANA / EVM) PANEL */}
            {method === 'crypto' && (
              <div className="space-y-3">
                {/* Network Switcher */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setChainType('solana');
                      setCryptoAmountInput('0.05');
                      setBelowMinNote(null);
                    }}
                    className={`flex items-center justify-between rounded-2xl border p-3 text-left transition-all ${
                      chainType === 'solana'
                        ? 'border-[#22c55e]/60 bg-[#121B16]'
                        : 'border-white/[0.08] bg-[#080C0F]'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold text-white">
                        Solana · {SOLANA_CLUSTER_NAME === 'devnet' ? 'Devnet' : 'Mainnet'}
                      </div>
                      <div className="font-mono text-[10px] text-slate-400 mt-0.5 tabular-nums">
                        SOL · USDC · USDT
                      </div>
                    </div>
                    <span className={`h-2.5 w-2.5 rounded-full ${chainType === 'solana' ? 'bg-[#22c55e]' : 'bg-slate-700'}`} />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setChainType('evm');
                      setCryptoAmountInput(selectedEvmChain.nativeCurrency.symbol === 'POL' ? '15' : '0.005');
                      setBelowMinNote(null);
                    }}
                    className={`flex items-center justify-between rounded-2xl border p-3 text-left transition-all ${
                      chainType === 'evm'
                        ? 'border-[#22c55e]/60 bg-[#121B16]'
                        : 'border-white/[0.08] bg-[#080C0F]'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold text-white">EVM · Multi-Chain</div>
                      <div className="font-mono text-[10px] text-slate-400 mt-0.5 tabular-nums">
                        ETH · POL · USDC · USDT
                      </div>
                    </div>
                    <span className={`h-2.5 w-2.5 rounded-full ${chainType === 'evm' ? 'bg-[#22c55e]' : 'bg-slate-700'}`} />
                  </button>
                </div>

                {chainType === 'evm' && (
                  <div className="flex flex-wrap gap-1.5">
                    {evmMainnets.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedEvmChain(c)}
                        className={`rounded-xl px-2.5 py-1 text-[11px] font-semibold border transition ${
                          selectedEvmChain.id === c.id
                            ? 'border-[#22c55e] bg-[#22c55e]/15 text-[#4ade80]'
                            : 'border-white/10 bg-[#080C0F] text-slate-400 hover:text-white'
                        }`}
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                )}

                {/* Account-Bound Personal Deposit Address Card */}
                {!authenticated ? (
                  <div className="rounded-2xl border border-[#22c55e]/30 bg-[#0F1B14] p-4 text-center space-y-2.5">
                    <Wallet size={20} className="mx-auto text-[#4ade80]" />
                    <p className="text-xs font-bold text-white">Sign in to view your personal deposit address</p>
                    <p className="text-[11px] text-slate-400">
                      Every SIDEBET account gets a unique Solana &amp; EVM deposit address bound to your profile. Minimum deposit: ${MIN_CRYPTO_DEPOSIT_USD.toFixed(2)}.
                    </p>
                    <button
                      type="button"
                      onClick={() => openAuthModal()}
                      className="rounded-xl bg-[#22c55e] hover:bg-[#16a34a] px-4 py-2 text-xs font-extrabold text-black"
                    >
                      Sign In
                    </button>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-[#22c55e]/35 bg-[#0A140F] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-extrabold text-white">
                          Your {chainType === 'solana' ? 'Solana' : selectedEvmChain.name} Deposit Address
                        </p>
                        <p className="text-[10px] text-slate-400">
                          Bound to your SIDEBET account · Send crypto directly here
                        </p>
                      </div>
                      <span className="rounded-lg border border-amber-400/35 bg-amber-500/10 px-2 py-1 font-mono text-[10px] font-bold text-amber-300 whitespace-nowrap shrink-0">
                        Min ${MIN_CRYPTO_DEPOSIT_USD.toFixed(2)}
                      </span>
                    </div>

                    {activeDepositAddress ? (
                      <div className="flex flex-col sm:flex-row items-center gap-3.5">
                        <div className="shrink-0 rounded-2xl bg-white p-2.5 shadow-md">
                          <QRCodeSVG
                            value={activeDepositAddress}
                            size={108}
                            level="M"
                            bgColor="#FFFFFF"
                            fgColor="#07110E"
                          />
                        </div>
                        <div className="w-full min-w-0 space-y-2.5">
                          <div className="rounded-xl border border-white/10 bg-[#070B0E] px-3 py-2.5">
                            <p className="font-mono text-[11px] leading-relaxed text-[#E8F2EC] break-all select-all">
                              {activeDepositAddress}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => copyText(activeDepositAddress, 'bound')}
                              className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#22c55e] hover:bg-[#16a34a] px-3.5 py-2 text-xs font-extrabold text-black transition-all whitespace-nowrap"
                            >
                              {copiedKey === 'bound' ? <Check size={14} /> : <Copy size={14} />}
                              <span>{copiedKey === 'bound' ? 'Copied!' : 'Copy Address'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={scanningDeposits}
                              onClick={() => void handleScanDeposits(false)}
                              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#121820] hover:bg-[#18222b] px-3 py-2 text-xs font-semibold text-white transition-all whitespace-nowrap disabled:opacity-50"
                            >
                              <RefreshCw size={13} className={scanningDeposits ? 'animate-spin text-[#4ade80]' : 'text-[#4ade80]'} />
                              <span>{scanningDeposits ? 'Checking...' : 'Check Deposit'}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#070B0E] p-4 text-xs text-slate-400">
                        <Loader2 size={14} className="animate-spin text-[#4ade80]" />
                        <span>{bindingAddresses ? 'Preparing your account deposit address...' : 'Provisioning wallet address...'}</span>
                      </div>
                    )}

                    <div className="flex items-start gap-2 rounded-xl border border-white/[0.06] bg-[#070B0E]/80 px-3 py-2 text-[10px] leading-relaxed text-slate-300">
                      <AlertCircle size={13} className="text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        Only send{' '}
                        <strong className="text-white">
                          {chainType === 'solana'
                            ? 'SOL, USDC, or USDT on Solana'
                            : `${selectedEvmChain.nativeCurrency.symbol}, USDC${selectedEvmChain.id === 8453 ? '' : ', or USDT'} on ${selectedEvmChain.name}`}
                        </strong>
                        . Minimum deposit is <strong className="text-amber-300">${MIN_CRYPTO_DEPOSIT_USD.toFixed(2)} USD</strong> (transfers under ${MIN_CRYPTO_DEPOSIT_USD} are not credited).
                        {bonusEligible && ' Your first verified deposit earns a +50% bonus match up to $25!'}
                      </span>
                    </div>

                    {belowMinNote && (
                      <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                        {belowMinNote}
                      </div>
                    )}

                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 pt-0.5">
                      <span>
                        On-chain balance:{' '}
                        <strong className="text-slate-200 tabular-nums">
                          {chainType === 'solana'
                            ? solBalance !== null ? `${solBalance} SOL` : '—'
                            : evmBalance !== null ? `${evmBalance} ${selectedEvmChain.nativeCurrency.symbol}` : '—'}
                        </strong>
                      </span>
                      <span>Auto-checks every 15s</span>
                    </div>
                  </div>
                )}

                {chainType === 'solana' && SOLANA_CLUSTER_NAME === 'devnet' && (
                  <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#22c55e]/20 bg-[#0D1A14] px-3 py-2 text-xs">
                    <span className="text-[11px] text-slate-300">Need test SOL on Devnet?</span>
                    <button
                      type="button"
                      disabled={airdropping || !activeSolWallet}
                      onClick={() => void handleDevnetAirdrop()}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#22c55e]/40 bg-[#12241B] px-2.5 py-1 text-[11px] font-mono font-bold text-[#4ade80] disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {airdropping ? <Loader2 size={11} className="animate-spin" /> : <Droplets size={11} />}
                      <span>+1 Devnet SOL</span>
                    </button>
                  </div>
                )}

                {/* Secondary: Direct Transfer from Funded Embedded Wallet ($5 min) */}
                <div className="rounded-2xl border border-white/[0.06] bg-[#080C0F] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowDirectSend((v) => !v)}
                    className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-[11px] font-semibold text-slate-300 hover:text-white transition-colors"
                  >
                    <span>Already funded? Pay directly in 1 tap (Min ${MIN_CRYPTO_DEPOSIT_USD})</span>
                    {showDirectSend ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                  {showDirectSend && (
                    <div className="border-t border-white/[0.06] p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span>Amount ({chainType === 'solana' ? 'SOL' : selectedEvmChain.nativeCurrency.symbol})</span>
                        <span className={`font-mono tabular-nums ${cryptoBelowMinimum ? 'text-rose-400' : ''}`}>
                          ≈ ${cryptoUsdEstimate.toFixed(2)}
                          {cryptoBonus > 0 && !cryptoBelowMinimum ? ` (+$${cryptoBonus.toFixed(2)} bonus)` : ''}
                        </span>
                      </div>
                      <input
                        type="number"
                        step="0.001"
                        min="0.001"
                        value={cryptoAmountInput}
                        onChange={(e) => setCryptoAmountInput(e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-[#0D1217] px-3 py-2 font-mono text-lg font-black text-white focus:border-[#22c55e] focus:outline-none tabular-nums"
                      />
                      <div className="grid grid-cols-4 gap-1.5">
                        {cryptoPresets.map((val) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setCryptoAmountInput(String(val))}
                            className="rounded-xl border border-white/10 bg-[#121820] py-1.5 text-[10px] font-mono text-slate-200 hover:border-[#22c55e]/50 tabular-nums"
                          >
                            {val} {chainType === 'solana' ? 'SOL' : selectedEvmChain.nativeCurrency.symbol}
                          </button>
                        ))}
                      </div>
                      {cryptoBelowMinimum && (
                        <p className="text-[11px] text-rose-300">
                          Minimum crypto deposit is ${MIN_CRYPTO_DEPOSIT_USD.toFixed(2)} USD.
                        </p>
                      )}
                      <button
                        type="button"
                        disabled={cryptoLoading || cryptoAmt <= 0 || cryptoBelowMinimum}
                        onClick={() => void handleCryptoDeposit()}
                        className="w-full min-h-[42px] rounded-xl bg-[#22c55e] hover:bg-[#16a34a] text-xs font-extrabold text-black transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                      >
                        {cryptoLoading ? <Loader2 size={14} className="animate-spin" /> : <Wallet size={14} />}
                        <span>
                          {cryptoLoading
                            ? 'Confirming & Verifying...'
                            : `Transfer ${cryptoAmt} ${chainType === 'solana' ? 'SOL' : selectedEvmChain.nativeCurrency.symbol}`}
                        </span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Manual Tx Hash Verification */}
                <div className="rounded-2xl border border-white/[0.06] bg-[#080C0F] px-3.5 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-400">Sent native ETH/POL or want instant credit?</span>
                    <button
                      type="button"
                      onClick={() => setShowManualVerify((v) => !v)}
                      className="rounded-lg border border-white/10 bg-[#121820] px-2.5 py-1 text-[10px] font-semibold text-[#4ade80] hover:bg-[#18222b] whitespace-nowrap shrink-0"
                    >
                      {showManualVerify ? 'Hide' : 'Paste Tx Hash'}
                    </button>
                  </div>

                  {showManualVerify && (
                    <div className="flex gap-2 pt-1.5 border-t border-white/5">
                      <input
                        type="text"
                        value={manualTxHash}
                        onChange={(e) => setManualTxHash(e.target.value)}
                        placeholder={chainType === 'solana' ? 'Paste Solana Tx signature...' : 'Paste 0x transaction hash...'}
                        className="flex-1 rounded-xl border border-white/10 bg-[#0D1217] px-3 py-2 font-mono text-[11px] text-white placeholder:text-slate-500 focus:border-[#22c55e] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={verifyingTx}
                        onClick={() => void handleManualTxVerify()}
                        className="rounded-xl bg-[#22c55e] px-3 py-2 text-[11px] font-bold text-black hover:bg-[#16a34a] disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        {verifyingTx ? 'Verifying...' : 'Verify'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* WITHDRAW TAB (Mandatory Deposit + Level 1 KYC Gate) */
          <div className="space-y-4">
            {/* Subtle Verification Checklist */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#080C0F] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-white flex items-center gap-1.5">
                  <ShieldCheck size={14} className="text-[#4ade80]" />
                  Payout Readiness Check
                </span>
                <span className={`font-mono text-[10px] font-bold ${canWithdraw || payoutUnlocked ? 'text-[#4ade80]' : 'text-amber-300'}`}>
                  {payoutUnlocked ? 'READY' : 'ACTION NEEDED'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-xl border border-white/5 bg-[#0D1217] px-3 py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  {hasRealDeposit ? (
                    <CheckCircle2 size={15} className="text-[#4ade80] shrink-0" />
                  ) : (
                    <Lock size={14} className="text-amber-400 shrink-0" />
                  )}
                  <span className={hasRealDeposit ? 'text-slate-200' : 'text-amber-100'}>
                    1. Verified deposit on file (Crypto min ${MIN_CRYPTO_DEPOSIT_USD})
                  </span>
                </div>
                {!hasRealDeposit && (
                  <button
                    type="button"
                    onClick={() => setTab('deposit')}
                    className="rounded-lg bg-[#22c55e] px-2.5 py-1 text-[11px] font-bold text-black whitespace-nowrap shrink-0"
                  >
                    Deposit Now
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 rounded-xl border border-white/5 bg-[#0D1217] px-3 py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  {effectiveKycComplete ? (
                    <CheckCircle2 size={15} className="text-[#4ade80] shrink-0" />
                  ) : (
                    <Lock size={14} className="text-amber-400 shrink-0" />
                  )}
                  <span className={effectiveKycComplete ? 'text-slate-200' : 'text-amber-100'}>
                    2. Level 1 profile verification
                  </span>
                </div>
                {!effectiveKycComplete && (
                  <button
                    type="button"
                    onClick={() => setOnboardingOpen(true)}
                    className="rounded-lg border border-white/15 bg-[#121820] px-2.5 py-1 text-[11px] font-semibold text-white hover:border-[#22c55e] whitespace-nowrap shrink-0"
                  >
                    Verify (30s)
                  </button>
                )}
              </div>
            </div>

            {payoutUnlocked && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {(['solana', 'evm'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        setWithdrawChain(c);
                        setWithdrawAddress(
                          c === 'solana' ? activeSolWallet?.address || '' : activeEvmWallet?.address || ''
                        );
                      }}
                      className={`rounded-2xl border py-2.5 text-xs font-bold transition-all min-h-[44px] ${
                        withdrawChain === c
                          ? 'border-[#22c55e] bg-[#121F17] text-[#4ade80]'
                          : 'border-white/[0.08] bg-[#080C0F] text-slate-400'
                      }`}
                    >
                      {c === 'solana' ? 'Solana (SOL)' : 'EVM (ETH / Base)'}
                    </button>
                  ))}
                </div>

                <div className="rounded-2xl border border-white/[0.08] bg-[#080C0F] p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Withdraw Amount (USD)</span>
                    <div className="flex items-center gap-1.5 font-mono">
                      {[0.25, 0.5, 1].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() =>
                            setWithdrawUsdInput(Math.max(1, Number((balance * pct).toFixed(2))).toString())
                          }
                          className="rounded-md bg-[#121820] px-2 py-0.5 text-[10px] text-slate-300 hover:text-white"
                        >
                          {pct === 1 ? 'MAX' : `${pct * 100}%`}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xl font-bold text-slate-400">$</span>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={withdrawUsdInput}
                      onChange={(e) => setWithdrawUsdInput(e.target.value)}
                      className="w-full bg-transparent font-mono text-2xl font-black text-white focus:outline-none tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                    Destination {withdrawChain === 'solana' ? 'Solana' : 'EVM (0x...)'} Address
                  </label>
                  <input
                    type="text"
                    value={withdrawAddress}
                    onChange={(e) => setWithdrawAddress(e.target.value)}
                    placeholder={withdrawChain === 'solana' ? 'Solana wallet address...' : '0x...'}
                    className="w-full rounded-2xl border border-white/10 bg-[#080C0F] px-3.5 py-2.5 font-mono text-xs text-white placeholder:text-slate-600 focus:border-[#22c55e] focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  disabled={withdrawLoading || balance < 1}
                  onClick={() => void handleWithdrawSubmit()}
                  className="w-full min-h-[46px] rounded-2xl bg-[#22c55e] hover:bg-[#16a34a] text-xs font-extrabold text-black transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {withdrawLoading ? <Loader2 size={15} className="animate-spin" /> : <ArrowUpRight size={15} />}
                  <span>
                    {withdrawLoading ? 'Processing...' : `Withdraw $${Number(withdrawUsdInput || 0).toFixed(2)}`}
                  </span>
                </button>
              </>
            )}
          </div>
        )}

        {/* Alerts */}
        {error && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}

        {successNote && (
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-200 space-y-1">
            <div className="flex items-center justify-between gap-2 font-semibold">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-[#4ade80] shrink-0" />
                {successNote}
              </span>
              {txHash && chainType === 'solana' && (
                <a
                  href={`https://solscan.io/tx/${txHash}${SOLANA_CLUSTER_NAME === 'devnet' ? '?cluster=devnet' : ''}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[11px] text-[#4ade80] underline shrink-0"
                >
                  Solscan <ExternalLink size={11} />
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
