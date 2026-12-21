import { Router, type IRouter } from "express";
import { desc, eq } from "drizzle-orm";
import {
  AuthConfigError,
  AuthError,
  authenticateRequest,
} from "../lib/privy-auth";
import {
  creditBought,
  getKtkEconomy,
  getOrCreateUser,
} from "../lib/ktk-economy";
import {
  getUserLedgerSummary,
  recordVerifiedDeposit,
  roundUsd,
} from "../lib/balance-ledger";

const router: IRouter = Router();

export interface CashierPackage {
  id: string;
  name: string;
  ktkAmount: number;
  priceUsdCents: number;
  popular?: boolean;
  bonus?: string;
}

export interface UsdDepositPackage {
  id: string;
  name: string;
  amountUsd: number;
  popular?: boolean;
}

export const CASHIER_PACKAGES: CashierPackage[] = [
  {
    id: "starter_500",
    name: "Starter Reserve",
    ktkAmount: 500,
    priceUsdCents: 500, // $5.00
  },
  {
    id: "pro_1200",
    name: "Pro Pack",
    ktkAmount: 1200,
    priceUsdCents: 1000, // $10.00 (20% bonus)
    popular: true,
    bonus: "+20% Free KTK",
  },
  {
    id: "champion_3000",
    name: "Champion Vault",
    ktkAmount: 3000,
    priceUsdCents: 2500, // $25.00 (20% bonus)
    bonus: "+20% Free KTK",
  },
];

export const USD_DEPOSIT_PACKAGES: UsdDepositPackage[] = [
  { id: "usd_5", name: "Quick Start", amountUsd: 5 },
  { id: "usd_10", name: "Most Popular", amountUsd: 10, popular: true },
  { id: "usd_25", name: "High Intent", amountUsd: 25 },
  { id: "usd_50", name: "Pro Bankroll", amountUsd: 50 },
];

// Lazy Stripe initialization as per environment constraints
let stripeClient: any = null;
async function getStripe() {
  if (!stripeClient && process.env.STRIPE_SECRET_KEY) {
    try {
      const stripeModule = await import("stripe").catch(() => null);
      if (stripeModule) {
        const StripeConstructor = stripeModule.default || stripeModule;
        stripeClient = new StripeConstructor(process.env.STRIPE_SECRET_KEY);
      }
    } catch {
      stripeClient = null;
    }
  }
  return stripeClient;
}

function safeOrigin(headerOrigin: string | undefined): string {
  if (headerOrigin) {
    try {
      const url = new URL(headerOrigin);
      if (url.protocol === "http:" || url.protocol === "https:") {
        return url.origin;
      }
    } catch {}
  }
  return "http://localhost:3000";
}

router.get("/cashier/packages", async (_req, res) => {
  const feeMode = process.env.STRIPE_SECRET_KEY ? "stripe" : "ktk_standin";
  return res.json({
    packages: CASHIER_PACKAGES,
    feeMode,
  });
});

// USD Card Cashier packages for unified Deposit Sheet
router.get("/cashier/usd-packages", (_req, res) => {
  const stripeEnabled = Boolean(process.env.STRIPE_SECRET_KEY);
  const telegramStarsEnabled = Boolean(process.env.TELEGRAM_BOT_TOKEN);
  const cardMode = stripeEnabled ? "stripe" : "privy_onramp";
  return res.json({
    packages: USD_DEPOSIT_PACKAGES,
    cardMode,
    stripeEnabled,
    telegramStarsEnabled,
    cryptoEnabled: true,
    minCryptoDepositUsd: 5,
    minCardDepositUsd: 2,
  });
});

// Start a Stripe USD Deposit Checkout session (or tell client to use Privy Onramp if Stripe isn't configured)
router.post("/cashier/usd-checkout", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const { packageId, amountUsd: rawUsd } = req.body ?? {};
    const pkg = USD_DEPOSIT_PACKAGES.find((p) => p.id === packageId);
    const amountUsd = pkg ? pkg.amountUsd : roundUsd(Number(rawUsd));

    if (!Number.isFinite(amountUsd) || amountUsd < 2 || amountUsd > 2500) {
      return res.status(400).json({ error: "Card deposit must be between $2.00 and $2,500.00 USD." });
    }

    const stripe = await getStripe();
    if (!stripe) {
      return res.json({
        mode: "privy_onramp",
        amountUsd,
        message: "Use Privy Card / Wallet Onramp or Crypto / Stars to fund instantly.",
      });
    }

    const origin = safeOrigin(req.headers.origin);
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: {
              name: `SIDEBET Wallet Deposit ($${amountUsd.toFixed(2)})`,
              description: "Instant USD wallet top-up for SIDEBET Prediction Markets & PvP",
            },
            unit_amount: Math.round(amountUsd * 100),
          },
          quantity: 1,
        },
      ],
      mode: "payment",
      success_url: `${origin}/wallet?card_status=success&card_session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/wallet?card_status=cancelled`,
      client_reference_id: identity.privyUserId,
      metadata: {
        type: "usd_deposit",
        userId: identity.privyUserId,
        amountUsd: String(amountUsd),
      },
    });

    return res.json({
      mode: "stripe",
      url: session.url,
      checkoutUrl: session.url,
      sessionId: session.id,
      amountUsd,
    });
  } catch (error) {
    if (error instanceof AuthConfigError) return res.status(503).json({ error: error.message });
    if (error instanceof AuthError) return res.status(401).json({ error: error.message });
    return res.status(500).json({ error: "Card checkout failed" });
  }
});

// Verify a completed Stripe Card deposit session when redirected back to /wallet
router.post("/cashier/usd-confirm", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";
    if (!sessionId) {
      return res.status(400).json({ error: "sessionId is required" });
    }

    const stripe = await getStripe();
    if (!stripe) {
      return res.status(400).json({ error: "Stripe is not configured on this server." });
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (!session || session.payment_status !== "paid") {
      return res.status(400).json({ error: "Card payment has not settled yet." });
    }
    if (session.client_reference_id && session.client_reference_id !== identity.privyUserId) {
      return res.status(403).json({ error: "This payment session belongs to a different account." });
    }

    const amountUsd = roundUsd(
      Number(session.metadata?.amountUsd ?? (session.amount_total ? session.amount_total / 100 : 0)),
    );
    if (amountUsd <= 0) {
      return res.status(400).json({ error: "Invalid settled payment amount." });
    }

    const recorded = recordVerifiedDeposit({
      userId: identity.privyUserId,
      rail: "card",
      reference: `stripe:${session.id}`,
      amountUsd,
      assetSymbol: "USD",
      assetAmount: amountUsd,
      chain: "card",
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
    return res.status(500).json({ error: "Could not confirm card deposit." });
  }
});

router.post("/cashier/checkout", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const packageId = String(req.body?.packageId ?? "");
    const pkg = CASHIER_PACKAGES.find((p) => p.id === packageId);

    if (!pkg) {
      return res.status(400).json({ error: "Invalid package selected" });
    }

    const { db, cashierOrdersTable } = await import("@workspace/db");
    const user = await getOrCreateUser(identity.privyUserId);
    const stripe = await getStripe();

    if (stripe) {
      // Live Stripe Checkout Session
      const origin = safeOrigin(req.headers.origin);
      const session = await stripe.checkout.sessions.create({
        payment_method_types: ["card"],
        line_items: [
          {
            price_data: {
              currency: "usd",
              product_data: {
                name: `SIDEBET - ${pkg.name} (${pkg.ktkAmount} KTK)`,
                description: `Instant digital deposit into your SIDEBET Wallet`,
              },
              unit_amount: pkg.priceUsdCents,
            },
            quantity: 1,
          },
        ],
        mode: "payment",
        success_url: `${origin}/cashier?status=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/cashier?status=cancelled`,
        client_reference_id: identity.privyUserId,
        metadata: {
          packageId: pkg.id,
          ktkAmount: String(pkg.ktkAmount),
          userId: String(user.id),
        },
      });

      const orderId = `order_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      await db.insert(cashierOrdersTable).values({
        id: orderId,
        userId: identity.privyUserId,
        packId: pkg.id,
        usdCents: pkg.priceUsdCents,
        ktk: pkg.ktkAmount,
        status: "pending",
        stripeSession: session.id,
      });

      return res.json({
        mode: "stripe",
        checkoutUrl: session.url,
        sessionId: session.id,
      });
    }

    // Stand-in / Demo Mode: Instant credit to Bought Wallet
    await creditBought(user.id, identity.privyUserId, pkg.ktkAmount);

    const orderId = `order_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const order = await db.insert(cashierOrdersTable).values({
      id: orderId,
      userId: identity.privyUserId,
      packId: pkg.id,
      usdCents: pkg.priceUsdCents,
      ktk: pkg.ktkAmount,
      status: "completed",
      stripeSession: `standin_${Date.now()}`,
    }).returning();

    const economy = await getKtkEconomy(identity.privyUserId);

    return res.json({
      mode: "ktk_standin",
      success: true,
      order: order[0],
      creditedKtk: pkg.ktkAmount,
      message: `Successfully credited ${pkg.ktkAmount} KTK to your bought wallet.`,
      ...economy,
    });
  } catch (error) {
    if (error instanceof AuthConfigError) return res.status(503).json({ error: error.message });
    if (error instanceof AuthError) return res.status(401).json({ error: error.message });
    return res.status(500).json({ error: "Checkout initiation failed" });
  }
});

router.post("/cashier/webhook", async (req, res) => {
  const stripe = await getStripe();
  if (!stripe) {
    return res.status(400).json({ error: "Stripe not configured" });
  }

  const sig = req.headers["stripe-signature"];
  let event: any;

  try {
    if (!process.env.STRIPE_WEBHOOK_SECRET) {
      return res.status(503).send("Webhook Error: STRIPE_WEBHOOK_SECRET not configured.");
    }
    if (!sig) {
      return res.status(400).send("Webhook Error: Missing stripe-signature header.");
    }
    event = stripe.webhooks.constructEvent(
      req.body,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET,
    );
  } catch (err: any) {
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object;
    const privyUserId = session.client_reference_id;

    if (privyUserId && session.metadata?.type === "usd_deposit") {
      const amountUsd = roundUsd(
        Number(session.metadata?.amountUsd ?? (session.amount_total ? session.amount_total / 100 : 0)),
      );
      if (amountUsd > 0) {
        recordVerifiedDeposit({
          userId: privyUserId,
          rail: "card",
          reference: `stripe:${session.id}`,
          amountUsd,
          assetSymbol: "USD",
          assetAmount: amountUsd,
          chain: "card",
        });
      }
      return res.json({ received: true, summary: privyUserId ? getUserLedgerSummary(privyUserId) : undefined });
    }

    const ktkAmount = Number(session.metadata?.ktkAmount ?? 0);

    if (privyUserId && ktkAmount > 0) {
      const { db, cashierOrdersTable } = await import("@workspace/db");
      const user = await getOrCreateUser(privyUserId);

      // Credit purchased KTK directly to bought wallet
      await creditBought(user.id, privyUserId, ktkAmount);

      // Mark order completed
      if (session.id) {
        await db.update(cashierOrdersTable).set({
          status: "completed",
        }).where(eq(cashierOrdersTable.stripeSession, session.id));
      }
    }
  }

  return res.json({ received: true });
});

router.get("/cashier/orders", async (req, res) => {
  try {
    const identity = await authenticateRequest(req);
    const { db, cashierOrdersTable } = await import("@workspace/db");
    const rows = await db.select().from(cashierOrdersTable).where(
      eq(cashierOrdersTable.userId, identity.privyUserId),
    ).orderBy(desc(cashierOrdersTable.createdAt)).limit(20);

    const orders = rows.map((r: any) => ({
      id: r.id,
      packageId: r.packId,
      amountKtk: r.ktk,
      fiatAmountCents: r.usdCents,
      status: r.status,
      createdAt: r.createdAt,
    }));

    return res.json({ orders });
  } catch (error) {
    if (error instanceof AuthConfigError) return res.status(503).json({ error: error.message });
    if (error instanceof AuthError) return res.status(401).json({ error: error.message });
    return res.status(500).json({ error: "Failed to fetch cashier orders" });
  }
});

export default router;
