import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import {
  AuthConfigError,
  AuthError,
  authenticateRequest,
} from "../lib/privy-auth";
import { allocatedFor, playableOf, syncPlayable } from "../lib/playable";
import {
  createWithdrawalRecord,
  ETH_USD_RATE,
  getUserLedgerSummary,
  POL_USD_RATE,
  recordVerifiedDeposit,
  roundUsd,
  SOL_USD_RATE,
} from "../lib/balance-ledger";
import { loadKycStore } from "../lib/kyc-store";

const router: IRouter = Router();
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

const SOLANA_TREASURY_PUBKEY = "7MYUSRzd7hJEmW1zDVafw4BNuYFt84tKAz5evM8i8fs3";
const EVM_TREASURY_ADDRESS = "0x88B3b0fF297E524b07D024fFE21B7C9592f7e77D";

const SOLANA_RPC_URL =
  process.env.VITE_SOLANA_RPC ||
  (process.env.VITE_SOLANA_CLUSTER === "devnet"
    ? "https://api.devnet.solana.com"
    : "https://api.mainnet-beta.solana.com");

const EVM_CHAINS: Record<number, { name: string; rpcUrl: string; symbol: string; usdRate: number }> = {
  8453: {
    name: "Base",
    rpcUrl: "https://mainnet.base.org",
    symbol: "ETH",
    usdRate: ETH_USD_RATE,
  },
  1: {
    name: "Ethereum",
    rpcUrl: "https://eth.llamarpc.com",
    symbol: "ETH",
    usdRate: ETH_USD_RATE,
  },
  42161: {
    name: "Arbitrum One",
    rpcUrl: "https://arb1.arbitrum.io/rpc",
    symbol: "ETH",
    usdRate: ETH_USD_RATE,
  },
  137: {
    name: "Polygon",
    rpcUrl: "https://polygon-rpc.com",
    symbol: "POL",
    usdRate: POL_USD_RATE,
  },
};

function isValidSolanaTxSig(sig: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{64,96}$/.test(sig);
}

function isValidEvmTxHash(hash: string): boolean {
  return /^0x[a-fA-F0-9]{64}$/.test(hash);
}

function isValidSolanaAddress(addr: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);
}

async function jsonRpc<T = any>(url: string, method: string, params: unknown[]): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`RPC HTTP ${res.status}`);
    }
    const json = (await res.json()) as { result?: T; error?: { message?: string } };
    if (json.error) {
      throw new Error(json.error.message || "RPC error");
    }
    return json.result as T;
  } finally {
    clearTimeout(timer);
  }
}

router.get("/wallet/me", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const { db, usersTable } = await import("@workspace/db");
    const users = await db.select().from(usersTable).where(eq(usersTable.privyUserId, identity.privyUserId)).limit(1);
    const user = users[0];
    const card = await allocatedFor(identity.privyUserId);
    const onChain = user?.onChainKchip ?? 0;
    return res.json({
      walletAddress: user?.walletAddress ?? null,
      onChainKchip: onChain,
      allocatedKchip: card.allocated,
      playableKchip: user?.demoCredits ?? playableOf(onChain, card.allocated),
      profileComplete: card.profileComplete,
      chipContract: process.env.SEPOLIA_CHIP || process.env.VITE_SEPOLIA_CHIP || null,
    });
  } catch (error) {
    if (error instanceof AuthConfigError) return res.status(503).json({ error: error.message });
    if (error instanceof AuthError) return res.status(401).json({ error: error.message });
    return res.status(500).json({ error: "Wallet read failed" });
  }
});

router.post("/wallet/link", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const address = String((req.body as { address?: string })?.address ?? "").trim();
    if (!ADDRESS.test(address)) {
      return res.status(400).json({ error: "Use a Sepolia wallet address." });
    }
    let onChain = 0;
    try {
      const { readKchipBalance } = await import("../lib/kchip");
      onChain = await readKchipBalance(address.toLowerCase());
    } catch {
      onChain = 0;
    }
    const { db, usersTable } = await import("@workspace/db");
    await db.update(usersTable).set({
      walletAddress: address.toLowerCase(),
      updatedAt: new Date(),
    }).where(eq(usersTable.privyUserId, identity.privyUserId));
    const synced = await syncPlayable(identity.privyUserId, onChain);
    return res.json({
      walletAddress: address.toLowerCase(),
      onChainKchip: synced.onChain,
      allocatedKchip: synced.allocated,
      playableKchip: synced.playable,
      profileComplete: synced.profileComplete,
      chipContract: process.env.SEPOLIA_CHIP || process.env.VITE_SEPOLIA_CHIP || null,
    });
  } catch (error) {
    if (error instanceof AuthConfigError) return res.status(503).json({ error: error.message });
    if (error instanceof AuthError) return res.status(401).json({ error: error.message });
    return res.status(500).json({ error: "Wallet link failed. Add wallet_address columns in Neon." });
  }
});

// Verify an on-chain Solana or EVM treasury transfer and credit the user's server USD balance idempotently
router.post("/wallet/verify-deposit", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const chain = req.body?.chain;
    const rawTxHash = typeof req.body?.txHash === "string" ? req.body.txHash.trim() : "";
    const evmChainId = Number(req.body?.evmChainId ?? 8453);

    if (chain !== "solana" && chain !== "evm") {
      return res.status(400).json({ error: "chain must be 'solana' or 'evm'." });
    }

    if (chain === "solana") {
      if (!isValidSolanaTxSig(rawTxHash)) {
        return res.status(400).json({ error: "Invalid Solana transaction signature format." });
      }

      let tx: any = null;
      // Brief retry if transaction just broadcast moments ago
      for (let attempt = 0; attempt < 3; attempt++) {
        tx = await jsonRpc(SOLANA_RPC_URL, "getTransaction", [
          rawTxHash,
          { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" },
        ]).catch(() => null);
        if (tx) break;
        if (attempt < 2) await new Promise((r) => setTimeout(r, 1400));
      }

      if (!tx) {
        return res.status(404).json({
          error: "Transaction not yet confirmed on Solana RPC. Wait a few seconds and retry verification.",
        });
      }
      if (tx.meta?.err) {
        return res.status(400).json({ error: "Solana transaction failed on-chain." });
      }

      const keys: string[] = (tx.transaction?.message?.accountKeys || []).map((k: any) =>
        typeof k === "string" ? k : k?.pubkey || "",
      );
      const treasuryIdx = keys.findIndex((k) => k === SOLANA_TREASURY_PUBKEY);
      if (treasuryIdx === -1) {
        return res.status(400).json({
          error: `Transaction did not send SOL to SIDEBET treasury vault (${SOLANA_TREASURY_PUBKEY.slice(0, 6)}...${SOLANA_TREASURY_PUBKEY.slice(-4)}).`,
        });
      }

      const preLamports = Number(tx.meta?.preBalances?.[treasuryIdx] ?? 0);
      const postLamports = Number(tx.meta?.postBalances?.[treasuryIdx] ?? 0);
      const deltaLamports = postLamports - preLamports;
      if (!Number.isFinite(deltaLamports) || deltaLamports <= 0) {
        return res.status(400).json({ error: "No positive SOL transfer to SIDEBET treasury found in this transaction." });
      }

      const solAmount = Number((deltaLamports / 1e9).toFixed(6));
      const amountUsd = roundUsd(solAmount * SOL_USD_RATE);
      if (amountUsd < 0.1) {
        return res.status(400).json({ error: "Deposit value must be at least $0.10 USD." });
      }

      const recorded = recordVerifiedDeposit({
        userId: identity.privyUserId,
        rail: "solana",
        reference: `solana:${rawTxHash}`,
        amountUsd,
        assetSymbol: "SOL",
        assetAmount: solAmount,
        chain: "solana",
      });

      return res.json({
        success: true,
        alreadyProcessed: recorded.alreadyProcessed,
        deposit: recorded.deposit,
        ...recorded.summary,
      });
    }

    // EVM verification
    if (!isValidEvmTxHash(rawTxHash)) {
      return res.status(400).json({ error: "Invalid EVM transaction hash format (0x...)." });
    }
    const chainMeta = EVM_CHAINS[evmChainId] ?? EVM_CHAINS[8453];

    let receipt: any = null;
    let txObj: any = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      [receipt, txObj] = await Promise.all([
        jsonRpc(chainMeta.rpcUrl, "eth_getTransactionReceipt", [rawTxHash]).catch(() => null),
        jsonRpc(chainMeta.rpcUrl, "eth_getTransactionByHash", [rawTxHash]).catch(() => null),
      ]);
      if (receipt && txObj) break;
      if (attempt < 2) await new Promise((r) => setTimeout(r, 1500));
    }

    if (!receipt || !txObj) {
      return res.status(404).json({
        error: `Transaction not yet confirmed on ${chainMeta.name}. Wait a few seconds and click Verify again.`,
      });
    }
    if (receipt.status !== "0x1") {
      return res.status(400).json({ error: `${chainMeta.name} transaction reverted on-chain.` });
    }
    if (!txObj.to || String(txObj.to).toLowerCase() !== EVM_TREASURY_ADDRESS.toLowerCase()) {
      return res.status(400).json({
        error: `Transaction recipient does not match SIDEBET treasury (${EVM_TREASURY_ADDRESS.slice(0, 6)}...${EVM_TREASURY_ADDRESS.slice(-4)}).`,
      });
    }

    const valueWei = BigInt(txObj.value || "0x0");
    if (valueWei <= 0n) {
      return res.status(400).json({ error: "Transaction transferred 0 native value." });
    }

    const tokenAmount = Number(valueWei) / 1e18;
    const amountUsd = roundUsd(tokenAmount * chainMeta.usdRate);
    if (amountUsd < 0.1) {
      return res.status(400).json({ error: "Deposit value must be at least $0.10 USD." });
    }

    const recorded = recordVerifiedDeposit({
      userId: identity.privyUserId,
      rail: "evm",
      reference: `evm:${evmChainId}:${rawTxHash.toLowerCase()}`,
      amountUsd,
      assetSymbol: chainMeta.symbol,
      assetAmount: Number(tokenAmount.toFixed(6)),
      chain: chainMeta.name,
    });

    return res.json({
      success: true,
      alreadyProcessed: recorded.alreadyProcessed,
      deposit: recorded.deposit,
      ...recorded.summary,
    });
  } catch (error) {
    if (error instanceof AuthConfigError) return res.status(503).json({ error: error.message });
    if (error instanceof AuthError) return res.status(401).json({ error: error.message });
    return res.status(500).json({ error: "Failed to verify on-chain deposit." });
  }
});

// Check subtle withdrawal readiness (mandatory deposit + Level 1 KYC)
router.get("/wallet/withdraw-eligibility", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const summary = getUserLedgerSummary(identity.privyUserId);
    const kycRecord = loadKycStore()[identity.privyUserId];
    const isKycComplete = Boolean(kycRecord?.kycCompleted);
    return res.json({
      success: true,
      canWithdraw: summary.hasRealDeposit && isKycComplete,
      isKycComplete,
      ...summary,
    });
  } catch (error) {
    if (error instanceof AuthConfigError) return res.status(503).json({ error: error.message });
    if (error instanceof AuthError) return res.status(401).json({ error: error.message });
    return res.status(500).json({ error: "Failed to check withdrawal eligibility" });
  }
});

// Server-enforced withdrawal: requires (1) at least one verified deposit, (2) Level 1 KYC, and (3) sufficient balance
router.post("/wallet/withdraw", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const { chain, destinationAddress, amountUsd: rawUsd, cryptoAmount, assetSymbol } = req.body ?? {};

    if (chain !== "solana" && chain !== "evm") {
      return res.status(400).json({ error: "chain must be 'solana' or 'evm'." });
    }

    const dest = typeof destinationAddress === "string" ? destinationAddress.trim() : "";
    if (chain === "solana" && !isValidSolanaAddress(dest)) {
      return res.status(400).json({ error: "Please enter a valid Solana destination address." });
    }
    if (chain === "evm" && !ADDRESS.test(dest)) {
      return res.status(400).json({ error: "Please enter a valid 0x EVM destination address." });
    }

    const summary = getUserLedgerSummary(identity.privyUserId);
    if (!summary.hasRealDeposit) {
      return res.status(403).json({
        error: "Make at least one verified deposit ($1+) to verify a payout method before withdrawing.",
        code: "DEPOSIT_REQUIRED",
        canWithdraw: false,
        ...summary,
      });
    }

    const kycRecord = loadKycStore()[identity.privyUserId];
    if (!kycRecord?.kycCompleted) {
      return res.status(403).json({
        error: "Complete Level 1 profile verification (name, DOB, country & address) before withdrawing.",
        code: "KYC_REQUIRED",
        canWithdraw: false,
        ...summary,
      });
    }

    const amountUsd = roundUsd(Number(rawUsd));
    if (!Number.isFinite(amountUsd) || amountUsd < 1) {
      return res.status(400).json({ error: "Minimum withdrawal is $1.00 USD." });
    }

    const created = createWithdrawalRecord({
      userId: identity.privyUserId,
      chain,
      assetSymbol:
        typeof assetSymbol === "string" && assetSymbol.trim()
          ? assetSymbol.trim().slice(0, 12)
          : chain === "solana"
          ? "SOL"
          : "ETH",
      destinationAddress: dest,
      amountUsd,
      cryptoAmount: Math.max(0, Number(cryptoAmount) || amountUsd / SOL_USD_RATE),
    });

    if (!created.ok) {
      return res.status(400).json({ error: created.error || "Withdrawal failed", ...created.summary });
    }

    return res.status(201).json({
      success: true,
      withdrawal: created.withdrawal,
      ...created.summary,
    });
  } catch (error) {
    if (error instanceof AuthConfigError) return res.status(503).json({ error: error.message });
    if (error instanceof AuthError) return res.status(401).json({ error: error.message });
    return res.status(500).json({ error: "Withdrawal request failed" });
  }
});

export default router;
