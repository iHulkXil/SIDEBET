# SIDEBET — BUILD NOTES (F2P Daily Ball Handoff)

## Overview

All three PvP skill games (**8-Ball Pool**, **Wheel of Fortune**, and **Penalty Shootout**) are now hard-wired at the source to the free-to-play **daily 1-ball economy** (`00:00–23:59:59 UTC`). Fantasy Football remains free entry (`$0`) with admin-gated gameweek simulation. Prediction Markets, Sportsbook, Telegram Stars, and real-money Cashier/Wallet flows remain untouched and isolated from PvP.

## Files Changed

### Backend (`artifacts/api-server/src/`)
- `routes/ball.ts` — Authoritative daily 1-ball economy persisted to `.data/sidebet_balls.json` (`GET /api/ball/status`, `POST /api/ball/claim`, `POST /api/ball/consume`).
- `routes/index.ts` — Mounted `ballRouter` once (removed duplicate mount).
- `lib/fantasy-entry.ts` — Defines free entry (`fee: 0`, `currency: "FREE"`, `label: "Free Entry"`).
- `routes/fantasy.ts` — Attaches `entryFee: 0` / `entry` metadata to overview & simulate responses; gates `POST /api/fantasy/simulate-gw` behind `verifyAdminRequest(req)` (`x-admin-passcode` or `x-admin-token`).

### Frontend (`artifacts/katika-bet/src/`)
- `hooks/use-ball-economy.ts` — Syncs `/api/ball/status`, `/api/ball/claim`, and `/api/ball/consume` with Privy Bearer auth; broadcasts `sidebet:ball-updated` across HUD/lobby/games; ticks live UTC burst countdown (`HH:MM:SS`) and refreshes on UTC rollover.
- `components/ball-gate-modal.tsx` — Daily ball depletion modal showing the `00:00–23:59:59 UTC` cycle, live burst countdown, and a **Play Practice (Free)** action.
- `components/ball-status-pill.tsx` — `BallStatusHud` (`compact` header indicator + lobby card) showing live ball count, burst countdown, and sign-in/claim state.
- `components/layout-shell.tsx` — Mounted `<BallStatusHud compact />` in the header alongside the real USD wallet pill.
- `components/pvp-lobby.tsx` — Updated copy and cards for `1 ⚽` ranked / `0 ⚽` practice and free Fantasy entry, with `<BallStatusHud />`.
- `components/pool-game.tsx` — Hard-wired ranked entry to `consumeBall('pool', matchKey)`; removed USD/crypto stake pickers, `/api/pvp/stake`, `/api/pvp/auto-settle`, and local wallet mutations; practice remains free.
- `components/pot-wheel-game.tsx` — Equal 1-ball slice per player (`1 / players.length`) with bragging-rights win banner; hard-wired ranked entry to `consumeBall('wheel', entryKey)`; removed USD/crypto stakes and wallet mutations; practice remains free.
- `components/penalty-shootout.tsx` — Preserved the 3D engine untouched; hard-wired ranked entry to `consumeBall('penalty', matchKey)`; removed USD/crypto stakes, `lockServerPvpStake`, and wallet mutations; `vs AI` practice remains free.
- `lib/fantasy-api.ts` — Added `entryFee`/`entry` types and admin passcode/token header support on `simulateGameweek`.
- `components/fantasy/fantasy-page.tsx` — Replaced public `Simulate GW` button with `Free Entry ($0)` badge and an **Admin Sim** modal requiring `ADMIN_PASSCODE`.
- `lib/balance.ts` — **Removed `isPvpGamePath()` and the temporary `100_000` balance unlock hack** so wallet balances are honest on every route.
- `lib/deposit-sheet.tsx` — Retains guard diverting legacy PvP stake prompts to `sidebet:need-ball` while preserving real Stars/crypto deposits outside PvP.
- `lib/ball-f2p-fetch.ts` — Retained as a secondary safety net; updated fallback game inference (`pool` | `wheel` | `penalty`) from route path so legacy `/api/pvp/stake` calls cannot fail validation with `'pvp'`.

## How the Daily Ball Cycle Works

1. **Allowance**: Every authenticated Privy user receives **exactly 1 ⚽ per UTC calendar day**, valid from `00:00:00.000Z` to `23:59:59.999Z`.
2. **Burst & Rollover**: Unused balls expire at `23:59:59 UTC`. When a user calls `GET /api/ball/status`, `POST /api/ball/claim`, or `POST /api/ball/consume` on a new UTC date, `syncRecordForToday()` resets their record to `ballsRemaining: 1` for the new day.
3. **Status (`GET /api/ball/status`)**: Auth optional. Signed-out visitors receive `authenticated: false, balls: 0, maxDaily: 1` plus the live UTC window and `secondsUntilBurst`. Signed-in users receive their authoritative `0 | 1` balance.
4. **Claim (`POST /api/ball/claim`)**: Requires verified Privy Bearer token. Idempotent for the current UTC date.
5. **Consume (`POST /api/ball/consume`)**: Requires verified Privy Bearer token and `{ game: "pool" | "wheel" | "penalty", matchKey?: string }`.
   - Deduplicates retries using `matchKey` (up to 32 recent keys per user).
   - Decrements `ballsRemaining` to `0` on first valid entry and persists `.data/sidebet_balls.json`.
   - Returns HTTP **`402`** with `code: "BALL_DEPLETED"` when `ballsRemaining < 1`, triggering `BallGateModal`.
6. **Practice Modes**: Completely free (`0 ⚽`) across Pool, Wheel, and Penalty; no ball API call is made.

## Deploy Steps (Vercel + Render)

### 1. Render (API Server — `@workspace/api-server`)
- Set required environment variables:
  - `PRIVY_APP_ID`, `PRIVY_APP_SECRET` (or verification key used by `privy-auth.ts`)
  - `ADMIN_PASSCODE` (protects both Market settlement and Fantasy GW simulation)
  - `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`
- Deploy `main` and verify:
  - `GET https://<render-host>/api/health` → `200 {"status":"ok"}`
  - `GET https://<render-host>/api/ball/status` → `200` with UTC window
  - `POST https://<render-host>/api/ball/consume` (no token) → `401`
  - `POST https://<render-host>/api/fantasy/simulate-gw` (no admin header) → `401 ADMIN_REQUIRED`

### 2. Vercel (Frontend — `@workspace/sidebet` / `artifacts/katika-bet`)
- Set `VITE_API_BASE` (or `VITE_API_BASE_URL` matching project env) to the live Render API origin.
- Set Privy client env vars (`VITE_PRIVY_APP_ID`, etc.).
- Deploy `main` and confirm `/` loads cleanly on both desktop web and Telegram WebView.

### 3. Telegram Mini App & Webhook
- In **@BotFather**, set the Menu Button Web App URL to the production Vercel origin.
- Point the webhook to `https://<render-host>/api/telegram/stars/webhook` with `secret_token` matching `TELEGRAM_WEBHOOK_SECRET` (see `TELEGRAM_MINIAPP.md`).
- Smoke-test deep links: `https://t.me/<bot>/app?startapp=market_<marketId>`.

### 4. Post-Deploy Smoke Test
1. Sign in with Privy → verify header & `/games` lobby show `1 ⚽` and a ticking UTC burst countdown.
2. Enter one ranked Pool, Wheel, or Penalty match → verify HUD drops to `0 ⚽`.
3. Try entering a second ranked match the same UTC day → verify `402` blocks entry and opens the Daily Ball modal.
4. Launch Practice mode → verify it plays with `0 ⚽`.
5. Open `/fantasy` → verify `Free Entry ($0)` with no wallet debit, and confirm **Admin Sim** requires `ADMIN_PASSCODE`.
6. Open `/wallet` and a game route → verify USD balance displays the real ledger amount (no `$100k` inflation).

## Known Residual Risks

- **Ephemeral `.data/` storage on Render**: `sidebet_balls.json`, `sidebet_balances.json`, `sidebet_fantasy.json`, and market ledgers live under `.data/`. Render free-tier deploys or restarts wipe `.data/`.
  - *Fantasy* automatically re-seeds from `fantasy-data.ts` (`24` players, `12` fixtures in the current live seed) on cold start.
  - *Daily balls* reset on wipe (acceptable for F2P MVP, though a user could regain 1 ball after a server redeploy).
  - *Real-money balances* **must** move to a persistent disk or managed database before scaling Stars/crypto deposits.
- **Render free-tier cold starts**: First request after idle sleep can take several seconds; add an external uptime ping to `/api/health` if needed.
- **Legacy intercept safety net**: `ball-f2p-fetch.ts` is still installed in `main.tsx` as a belt-and-suspenders safeguard even though all three PvP games now call `/api/ball/consume` directly. Remove it once production logs confirm zero legacy `/api/pvp/stake` calls.
- **No automated `.git` commits inside sandbox**: Changes are ready in the workspace for review and small semantic commits (`feat(f2p): ...`, `fix(pvp): ...`) when syncing to GitHub.
