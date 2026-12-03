# MTF Hub v5.6 — Grimes Playbook, Full Execution & 24/7 Sentinel

## What's New in v5.6.1 (Share & PNG Preview Fix)
- **Zero Auto-Download on Share / PNG Export:** Tapping any Share or PNG button (Setup Card, Insights Digest, Single Insight Card, Trade Moment, or Forward-Test Report) now opens a **Liquid Glass PNG Preview & Confirmation Sheet** first—nothing downloads until you explicitly tap **Download PNG**.
- **One-Click Actions Inside Preview:** Inspect the generated `1200×675` card, then choose **Share Now** (native OS share sheet with clean cancel handling), **Download PNG** (confirmed save), **Copy Image** (1-click clipboard push for Telegram/Discord), **Copy Text**, or **Cancel**.

## Included from v5.6
- **24/7 GitHub Actions Cloud Sentinel (`sentinel.mjs` + `.github/workflows/sentinel.yml`):**
  - Scans your watchlist every **15 minutes** (24/7, even when your phone is locked or offline) using the exact Adam Grimes `4H -> 1H -> 15m` playbook (`20 EMA +/- 2.25x ATR` Keltner, Modified MACD `3, 10, 16`, ADX/Free-Bar/Divergence vetoes, and `AB=CD` targets).
  - Fires **Telegram lock-screen alerts** with a 1-tap **Open in MTF Hub** deep-link button (`?sym=BTC&tab=insights`) and built-in cooldown deduplication.
- **UI-Matched Glass Launch Splash & Instant Cached Hydration:**
  - Theme-synced obsidian launch overlay (`#0B0E14`) with smooth fade-out and instant local snapshot hydration (<200 ms).
- **PH Fast-Boot Failover:**
  - Prioritizes **Coinbase Global WS** first in `Auto` mode (`Coinbase -> OKX -> Bybit -> Binance`) to eliminate 20-second ISP timeouts on PLDT/Smart/Globe.

## GitHub Pages & 24/7 Telegram Setup
1. Extract all **10 files** from `mtf-hub-v5.6-final.zip` directly into the root folder of your GitHub repository (preserving `.github/workflows/sentinel.yml`).
2. Commit and push to `main`.
3. In GitHub, go to **Settings -> Secrets and variables -> Actions -> New repository secret** and add:
   - `TELEGRAM_BOT_TOKEN` (from `@BotFather`)
   - `TELEGRAM_CHAT_ID` (numeric ID from `@userinfobot`)
   - `MTF_HUB_URL` (your live GitHub Pages URL, e.g. `https://username.github.io/repo`)
4. Open **Actions -> MTF Hub 24/7 A+ Sentinel -> Run workflow** to verify.
5. Open MTF Hub on your phone and tap **Settings -> Clear Cache** once to activate `mtf-hub-v5.6`.
