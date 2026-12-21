import { Router, type IRouter, type Request, type Response } from "express";
import { AuthConfigError, AuthError, authenticateRequest } from "../lib/privy-auth";
import {
  FIRST_DEPOSIT_BONUS_MAX_USD,
  FIRST_DEPOSIT_BONUS_RATE,
  getUserDepositAddresses,
  getUserDeposits,
  getUserLedgerSummary,
  getUserWithdrawals,
  MIN_CRYPTO_DEPOSIT_USD,
  SOL_USD_RATE,
} from "../lib/balance-ledger";
import { loadKycStore } from "../lib/kyc-store";

const router: IRouter = Router();

// GET /api/balance - Server-side source of truth for authenticated user's USD balance & deposit status
router.get("/balance", async (req: Request, res: Response) => {
  try {
    const identity = await authenticateRequest(req);
    const summary = getUserLedgerSummary(identity.privyUserId);
    const kycRecord = loadKycStore()[identity.privyUserId];
    const isKycComplete = Boolean(kycRecord?.kycCompleted);
    const depositAddresses = getUserDepositAddresses(identity.privyUserId);

    return res.json({
      success: true,
      userId: identity.privyUserId,
      ...summary,
      isKycComplete,
      canWithdraw: summary.hasRealDeposit && isKycComplete,
      firstDepositBonusRate: FIRST_DEPOSIT_BONUS_RATE,
      firstDepositBonusMaxUsd: FIRST_DEPOSIT_BONUS_MAX_USD,
      minCryptoDepositUsd: MIN_CRYPTO_DEPOSIT_USD,
      solUsdRate: SOL_USD_RATE,
      depositAddresses,
      deposits: getUserDeposits(identity.privyUserId).slice(0, 10),
      withdrawals: getUserWithdrawals(identity.privyUserId).slice(0, 10),
    });
  } catch (error) {
    if (error instanceof AuthConfigError) {
      return res.status(503).json({ error: error.message });
    }
    if (error instanceof AuthError) {
      return res.status(401).json({ error: error.message });
    }
    return res.status(500).json({ error: "Failed to fetch balance" });
  }
});

export default router;
