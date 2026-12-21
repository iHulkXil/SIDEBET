import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import {
  AuthConfigError,
  AuthError,
  authenticateRequest,
} from "../lib/privy-auth";
import { allocatedFor, playableOf, syncPlayable } from "../lib/playable";
import {
  bindUserDepositAddresses,
  createWithdrawalRecord,
  ETH_USD_RATE,
  getCryptoUsdRates,
  getUserDepositAddresses,
  getUserLedgerSummary,
  markDepositAddressesScanned,
  MIN_CRYPTO_DEPOSIT_USD,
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

// Official ERC-20 Transfer(address,address,uint256) event topic
const ERC20_TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

// Official USDC / USDT mint addresses on Solana Mainnet
const SOLANA_STABLE_MINTS: Record<string, { symbol: "USDC" | "USDT"; decimals: number }> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { symbol: "USDC", decimals: 6 },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { symbol: "USDT", decimals: 6 },
};

interface EvmTokenConfig {
  address: string;
  symbol: "USDC" | "USDT";
  decimals: number;
}

interface EvmChainConfig {
  id: number;
  name: string;
  rpcUrl: string;
  symbol: "ETH" | "POL";
  usdRateFallback: number;
  tokens: EvmTokenConfig[];
  scanBlockLookback: number;
}

const EVM_CHAINS: Record<number, EvmChainConfig> = {
  8453: {
    id: 8453,
    name: "Base",
    rpcUrl: "https://mainnet.base.org",
    symbol: "ETH",
    usdRateFallback: ETH_USD_RATE,
    scanBlockLookback: 1800,
    tokens: [
      { address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol: "USDC", decimals: 6 },
    ],
  },
  1: {
    id: 1,
    name: "Ethereum",
    rpcUrl: "https://eth.llamarpc.com",
    symbol: "ETH",
    usdRateFallback: ETH_USD_RATE,
    scanBlockLookback: 400,
    tokens: [
      { address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", symbol: "USDC", decimals: 6 },
      { address: "0xdac17f958d2ee523a2206206994597c13d831ec7", symbol: "USDT", decimals: 6 },
    ],
  },
  42161: {
    id: 42161,
    name: "Arbitrum One",
    rpcUrl: "https://arb1.arbitrum.io/rpc",
    symbol: "ETH",
    usdRateFallback: ETH_USD_RATE,
    scanBlockLookback: 4000,
    tokens: [
      { address: "0xaf88d065e77c8cc2239327c5edb3a432268e5831", symbol: "USDC", decimals: 6 },
      { address: "0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9", symbol: "USDT", decimals: 6 },
    ],
  },
  137: {
    id: 137,
    name: "Polygon",
    rpcUrl: "https://polygon-rpc.com",
    symbol: "POL",
    usdRateFallback: POL_USD_RATE,
    scanBlockLookback: 1800,
    tokens: [
      { address: "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359", symbol: "USDC", decimals: 6 },
      { address: "0xc2132d05d31c914a87c6611c10748aeb04b58e8f", symbol: "USDT", decimals: 6 },
    ],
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

function topicForAddress(addr: string): string {
  return "0x000000000000000000000000" + addr.toLowerCase().replace(/^0x/, "");
}

function parseBoundTimestampSec(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 0;
  // 5-minute grace window for transactions broadcast just before binding
  return Math.floor(ms / 1000) - 300;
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

function extractSolanaInflow(
  tx: any,
  recipient: string,
): { symbol: "SOL" | "USDC" | "USDT"; amount: number } | null {
  const keys: string[] = (tx?.transaction?.message?.accountKeys || []).map((k: any) =>
    typeof k === "string" ? k : k?.pubkey || "",
  );
  const recipientIdx = keys.findIndex((k) => k === recipient);
  if (recipientIdx !== -1) {
    const preLamports = Number(tx?.meta?.preBalances?.[recipientIdx] ?? 0);
    const postLamports = Number(tx?.meta?.postBalances?.[recipientIdx] ?? 0);
    const deltaLamports = postLamports - preLamports;
    if (Number.isFinite(deltaLamports) && deltaLamports > 0) {
      return { symbol: "SOL", amount: Number((deltaLamports / 1e9).toFixed(6)) };
    }
  }

  // Also check SPL USDC / USDT token balance inflows owned by recipient
  const postTokens: any[] = tx?.meta?.postTokenBalances || [];
  const preTokens: any[] = tx?.meta?.preTokenBalances || [];
  for (const post of postTokens) {
    const mintMeta = SOLANA_STABLE_MINTS[String(post?.mint || "")];
    if (!mintMeta || post?.owner !== recipient) continue;
    const pre = preTokens.find((p) => p?.accountIndex === post?.accountIndex);
    const postAmt = Number(post?.uiTokenAmount?.uiAmount ?? 0);
    const preAmt = Number(pre?.uiTokenAmount?.uiAmount ?? 0);
    const delta = Number((postAmt - preAmt).toFixed(mintMeta.decimals));
    if (delta > 0) {
      return { symbol: mintMeta.symbol, amount: delta };
    }
  }

  return null;
}

function extractEvmInflow(
  receipt: any,
  txObj: any,
  chainMeta: EvmChainConfig,
  allowedRecipientsLower: Set<string>,
): { symbol: "ETH" | "POL" | "USDC" | "USDT"; amount: number; matchedRecipient: string } | null {
  const toLower = txObj?.to ? String(txObj.to).toLowerCase() : "";
  const valueWei = BigInt(txObj?.value || "0x0");
  if (toLower && allowedRecipientsLower.has(toLower) && valueWei > 0n) {
    const tokenAmount = Number(valueWei) / 1e18;
    return {
      symbol: chainMeta.symbol,
      amount: Number(tokenAmount.toFixed(6)),
      matchedRecipient: toLower,
    };
  }

  // Check official USDC / USDT ERC-20 Transfer logs
  const logs: any[] = Array.isArray(receipt?.logs) ? receipt.logs : [];
  for (const log of logs) {
    const contractAddr = String(log?.address || "").toLowerCase();
    const tokenCfg = chainMeta.tokens.find((t) => t.address.toLowerCase() === contractAddr);
    if (!tokenCfg) continue;
    const topics: string[] = Array.isArray(log?.topics) ? log.topics : [];
    if (topics.length < 3 || String(topics[0]).toLowerCase() !== ERC20_TRANSFER_TOPIC) continue;
    const recipientTopic = String(topics[2]).toLowerCase();
    for (const candidate of allowedRecipientsLower) {
      if (recipientTopic === topicForAddress(candidate)) {
        const rawHex = typeof log?.data === "string" ? log.data : "0x0";
        const amountRaw = BigInt(rawHex === "0x" ? "0x0" : rawHex);
        if (amountRaw > 0n) {
          const amount = Number(amountRaw) / 10 ** tokenCfg.decimals;
          return {
            symbol: tokenCfg.symbol,
            amount: Number(amount.toFixed(tokenCfg.decimals)),
            matchedRecipient: candidate,
          };
        }
      }
    }
  }

  return null;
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

// Get the authenticated user's account-bound crypto deposit addresses & live rates
router.get("/wallet/deposit-addresses", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const record = getUserDepositAddresses(identity.privyUserId);
    const rates = await getCryptoUsdRates();
    return res.json({
      success: true,
      depositAddresses: record,
      minCryptoDepositUsd: MIN_CRYPTO_DEPOSIT_USD,
      rates,
      supportedChains: {
        solana: { name: "Solana", assets: ["SOL", "USDC", "USDT"] },
        evm: Object.values(EVM_CHAINS).map((c) => ({
          id: c.id,
          name: c.name,
          assets: [c.symbol, ...c.tokens.map((t) => t.symbol)],
        })),
      },
    });
  } catch (error) {
    if (error instanceof AuthConfigError) return res.status(503).json({ error: error.message });
    if (error instanceof AuthError) return res.status(401).json({ error: error.message });
    return res.status(500).json({ error: "Failed to load deposit addresses" });
  }
});

// Bind the authenticated user's account-owned Solana & EVM deposit addresses (1:1 unique)
router.post("/wallet/deposit-addresses", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const solanaAddress =
      typeof req.body?.solanaAddress === "string" ? req.body.solanaAddress.trim() : "";
    const evmAddress =
      typeof req.body?.evmAddress === "string" ? req.body.evmAddress.trim() : "";

    if (!solanaAddress && !evmAddress) {
      return res.status(400).json({ error: "Provide at least one deposit address to bind." });
    }
    if (solanaAddress && !isValidSolanaAddress(solanaAddress)) {
      return res.status(400).json({ error: "Invalid Solana address format." });
    }
    if (evmAddress && !ADDRESS.test(evmAddress)) {
      return res.status(400).json({ error: "Invalid EVM 0x address format." });
    }

    const result = bindUserDepositAddresses({
      userId: identity.privyUserId,
      solanaAddress: solanaAddress || undefined,
      evmAddress: evmAddress || undefined,
    });

    if (!result.ok) {
      return res.status(result.conflict ? 409 : 400).json({ error: result.error });
    }

    const rates = await getCryptoUsdRates();
    return res.json({
      success: true,
      depositAddresses: result.record,
      minCryptoDepositUsd: MIN_CRYPTO_DEPOSIT_USD,
      rates,
    });
  } catch (error) {
    if (error instanceof AuthConfigError) return res.status(503).json({ error: error.message });
    if (error instanceof AuthError) return res.status(401).json({ error: error.message });
    return res.status(500).json({ error: "Failed to bind deposit addresses" });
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

// Scan the authenticated user's own bound deposit addresses for incoming confirmed deposits ($5+ min)
router.post("/wallet/scan-deposits", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const bound = getUserDepositAddresses(identity.privyUserId);
    if (!bound || (!bound.solanaAddress && !bound.evmAddress)) {
      return res.json({
        success: true,
        newlyCredited: 0,
        totalCreditedUsd: 0,
        belowMinimum: [],
        minCryptoDepositUsd: MIN_CRYPTO_DEPOSIT_USD,
        ...getUserLedgerSummary(identity.privyUserId),
      });
    }

    const rates = await getCryptoUsdRates();
    let newlyCredited = 0;
    let totalCreditedUsd = 0;
    const belowMinimum: Array<{ chain: string; txHash: string; amountUsd: number; assetSymbol: string }> = [];

    // 1. Scan Solana bound address for incoming SOL & USDC/USDT
    if (bound.solanaAddress) {
      const minBlockTime = parseBoundTimestampSec(bound.solanaBoundAt);
      const sigs = await jsonRpc<Array<{ signature: string; err: unknown; blockTime?: number }>>(
        SOLANA_RPC_URL,
        "getSignaturesForAddress",
        [bound.solanaAddress, { limit: 12 }],
      ).catch(() => []);

      for (const entry of Array.isArray(sigs) ? sigs : []) {
        if (!entry?.signature || entry.err) continue;
        if (entry.blockTime && minBlockTime > 0 && entry.blockTime < minBlockTime) continue;

        const tx = await jsonRpc(SOLANA_RPC_URL, "getTransaction", [
          entry.signature,
          { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" },
        ]).catch(() => null);
        if (!tx || tx.meta?.err) continue;

        const inflow = extractSolanaInflow(tx, bound.solanaAddress);
        if (!inflow) continue;

        const rate = rates[inflow.symbol] ?? SOL_USD_RATE;
        const amountUsd = roundUsd(inflow.amount * rate);
        if (amountUsd < MIN_CRYPTO_DEPOSIT_USD) {
          belowMinimum.push({
            chain: "Solana",
            txHash: entry.signature,
            amountUsd,
            assetSymbol: inflow.symbol,
          });
          continue;
        }

        const recorded = recordVerifiedDeposit({
          userId: identity.privyUserId,
          rail: "solana",
          reference: `solana:${entry.signature}`,
          amountUsd,
          assetSymbol: inflow.symbol,
          assetAmount: inflow.amount,
          chain: "solana",
        });
        if (!recorded.alreadyProcessed) {
          newlyCredited += 1;
          totalCreditedUsd = roundUsd(totalCreditedUsd + recorded.deposit.totalCreditedUsd);
        }
      }
    }

    // 2. Scan EVM bound address for recent incoming USDC / USDT Transfer logs across supported chains
    if (bound.evmAddress) {
      const toTopic = topicForAddress(bound.evmAddress);
      const minBlockTime = parseBoundTimestampSec(bound.evmBoundAt);
      const requestedChainId = Number(req.body?.evmChainId ?? 0);
      const chainsToScan =
        requestedChainId && EVM_CHAINS[requestedChainId]
          ? [EVM_CHAINS[requestedChainId]]
          : [EVM_CHAINS[8453], EVM_CHAINS[137]]; // Fast default scan on Base & Polygon

      for (const chainMeta of chainsToScan) {
        if (chainMeta.tokens.length === 0) continue;
        const latestHex = await jsonRpc<string>(chainMeta.rpcUrl, "eth_blockNumber", []).catch(() => null);
        if (!latestHex) continue;
        const latestBlock = Number(BigInt(latestHex));
        if (!Number.isFinite(latestBlock) || latestBlock <= 0) continue;
        const fromBlock = Math.max(0, latestBlock - chainMeta.scanBlockLookback);
        const fromHex = "0x" + BigInt(fromBlock).toString(16);

        for (const tokenCfg of chainMeta.tokens) {
          const logs = await jsonRpc<any[]>(chainMeta.rpcUrl, "eth_getLogs", [
            {
              address: tokenCfg.address,
              fromBlock: fromHex,
              toBlock: "latest",
              topics: [ERC20_TRANSFER_TOPIC, null, toTopic],
            },
          ]).catch(() => []);

          for (const log of Array.isArray(logs) ? logs : []) {
            const txHash = String(log?.transactionHash || "").toLowerCase();
            if (!isValidEvmTxHash(txHash)) continue;
            const rawHex = typeof log?.data === "string" ? log.data : "0x0";
            const rawVal = BigInt(rawHex === "0x" ? "0x0" : rawHex);
            if (rawVal <= 0n) continue;

            // Optional block timestamp check to prevent claiming pre-bind transfers
            if (minBlockTime > 0 && log?.blockNumber) {
              const blk = await jsonRpc<{ timestamp?: string }>(chainMeta.rpcUrl, "eth_getBlockByNumber", [
                log.blockNumber,
                false,
              ]).catch(() => null);
              if (blk?.timestamp) {
                const blkTime = Number(BigInt(blk.timestamp));
                if (Number.isFinite(blkTime) && blkTime < minBlockTime) continue;
              }
            }

            const tokenAmount = Number(rawVal) / 10 ** tokenCfg.decimals;
            const amountUsd = roundUsd(tokenAmount * (rates[tokenCfg.symbol] ?? 1));
            if (amountUsd < MIN_CRYPTO_DEPOSIT_USD) {
              belowMinimum.push({
                chain: chainMeta.name,
                txHash,
                amountUsd,
                assetSymbol: tokenCfg.symbol,
              });
              continue;
            }

            const recorded = recordVerifiedDeposit({
              userId: identity.privyUserId,
              rail: "evm",
              reference: `evm:${chainMeta.id}:${txHash}`,
              amountUsd,
              assetSymbol: tokenCfg.symbol,
              assetAmount: Number(tokenAmount.toFixed(6)),
              chain: chainMeta.name,
            });
            if (!recorded.alreadyProcessed) {
              newlyCredited += 1;
              totalCreditedUsd = roundUsd(totalCreditedUsd + recorded.deposit.totalCreditedUsd);
            }
          }
        }
      }
    }

    markDepositAddressesScanned(identity.privyUserId);
    const summary = getUserLedgerSummary(identity.privyUserId);
    return res.json({
      success: true,
      newlyCredited,
      totalCreditedUsd,
      belowMinimum,
      minCryptoDepositUsd: MIN_CRYPTO_DEPOSIT_USD,
      rates,
      ...summary,
    });
  } catch (error) {
    if (error instanceof AuthConfigError) return res.status(503).json({ error: error.message });
    if (error instanceof AuthError) return res.status(401).json({ error: error.message });
    return res.status(500).json({ error: "Failed to scan deposit addresses." });
  }
});

// Verify an on-chain Solana or EVM deposit (sent to the user's bound deposit address OR SIDEBET treasury)
router.post("/wallet/verify-deposit", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const chain = req.body?.chain;
    const rawTxHash = typeof req.body?.txHash === "string" ? req.body.txHash.trim() : "";
    const evmChainId = Number(req.body?.evmChainId ?? 8453);

    if (chain !== "solana" && chain !== "evm") {
      return res.status(400).json({ error: "chain must be 'solana' or 'evm'." });
    }

    const bound = getUserDepositAddresses(identity.privyUserId);
    const rates = await getCryptoUsdRates();

    if (chain === "solana") {
      if (!isValidSolanaTxSig(rawTxHash)) {
        return res.status(400).json({ error: "Invalid Solana transaction signature format." });
      }

      let tx: any = null;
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

      const boundInflow = bound?.solanaAddress
        ? extractSolanaInflow(tx, bound.solanaAddress)
        : null;
      const treasuryInflow = extractSolanaInflow(tx, SOLANA_TREASURY_PUBKEY);

      let chosen = boundInflow;
      if (chosen && tx.blockTime && bound?.solanaBoundAt) {
        const minBlockTime = parseBoundTimestampSec(bound.solanaBoundAt);
        if (minBlockTime > 0 && tx.blockTime < minBlockTime) {
          chosen = null;
        }
      }
      if (!chosen) {
        chosen = treasuryInflow;
      }

      if (!chosen) {
        return res.status(400).json({
          error: bound?.solanaAddress
            ? `No incoming SOL/USDC/USDT transfer found to your deposit address (${bound.solanaAddress.slice(0, 6)}...${bound.solanaAddress.slice(-4)}) or SIDEBET treasury.`
            : `Transaction did not send SOL/USDC/USDT to SIDEBET treasury (${SOLANA_TREASURY_PUBKEY.slice(0, 6)}...${SOLANA_TREASURY_PUBKEY.slice(-4)}).`,
        });
      }

      const rate = rates[chosen.symbol] ?? SOL_USD_RATE;
      const amountUsd = roundUsd(chosen.amount * rate);
      if (amountUsd < MIN_CRYPTO_DEPOSIT_USD) {
        return res.status(400).json({
          error: `Minimum crypto deposit is $${MIN_CRYPTO_DEPOSIT_USD.toFixed(2)} USD. This transfer is worth ~$${amountUsd.toFixed(2)}.`,
          code: "BELOW_MINIMUM",
          minCryptoDepositUsd: MIN_CRYPTO_DEPOSIT_USD,
        });
      }

      const recorded = recordVerifiedDeposit({
        userId: identity.privyUserId,
        rail: "solana",
        reference: `solana:${rawTxHash}`,
        amountUsd,
        assetSymbol: chosen.symbol,
        assetAmount: chosen.amount,
        chain: "solana",
      });

      return res.json({
        success: true,
        alreadyProcessed: recorded.alreadyProcessed,
        deposit: recorded.deposit,
        minCryptoDepositUsd: MIN_CRYPTO_DEPOSIT_USD,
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

    const allowedRecipients = new Set<string>([EVM_TREASURY_ADDRESS.toLowerCase()]);
    if (bound?.evmAddress) allowedRecipients.add(bound.evmAddress.toLowerCase());

    const inflow = extractEvmInflow(receipt, txObj, chainMeta, allowedRecipients);
    if (!inflow) {
      return res.status(400).json({
        error: bound?.evmAddress
          ? `Recipient did not match your deposit address (${bound.evmAddress.slice(0, 6)}...${bound.evmAddress.slice(-4)}) or SIDEBET treasury on ${chainMeta.name}.`
          : `Transaction recipient does not match SIDEBET treasury (${EVM_TREASURY_ADDRESS.slice(0, 6)}...${EVM_TREASURY_ADDRESS.slice(-4)}).`,
      });
    }

    // If matched to bound user address, ensure tx occurred after address was bound
    if (
      bound?.evmAddress &&
      inflow.matchedRecipient === bound.evmAddress.toLowerCase() &&
      bound.evmBoundAt &&
      receipt.blockNumber
    ) {
      const blk = await jsonRpc<{ timestamp?: string }>(chainMeta.rpcUrl, "eth_getBlockByNumber", [
        receipt.blockNumber,
        false,
      ]).catch(() => null);
      if (blk?.timestamp) {
        const blkTime = Number(BigInt(blk.timestamp));
        const minBlockTime = parseBoundTimestampSec(bound.evmBoundAt);
        if (Number.isFinite(blkTime) && minBlockTime > 0 && blkTime < minBlockTime) {
          return res.status(400).json({
            error: "This transaction occurred before your deposit address was bound to this account.",
          });
        }
      }
    }

    const rate = rates[inflow.symbol] ?? chainMeta.usdRateFallback;
    const amountUsd = roundUsd(inflow.amount * rate);
    if (amountUsd < MIN_CRYPTO_DEPOSIT_USD) {
      return res.status(400).json({
        error: `Minimum crypto deposit is $${MIN_CRYPTO_DEPOSIT_USD.toFixed(2)} USD. This transfer is worth ~$${amountUsd.toFixed(2)}.`,
        code: "BELOW_MINIMUM",
        minCryptoDepositUsd: MIN_CRYPTO_DEPOSIT_USD,
      });
    }

    const recorded = recordVerifiedDeposit({
      userId: identity.privyUserId,
      rail: "evm",
      reference: `evm:${chainMeta.id}:${rawTxHash.toLowerCase()}`,
      amountUsd,
      assetSymbol: inflow.symbol,
      assetAmount: inflow.amount,
      chain: chainMeta.name,
    });

    return res.json({
      success: true,
      alreadyProcessed: recorded.alreadyProcessed,
      deposit: recorded.deposit,
      minCryptoDepositUsd: MIN_CRYPTO_DEPOSIT_USD,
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
        error: "Make at least one verified deposit to verify a payout method before withdrawing.",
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
